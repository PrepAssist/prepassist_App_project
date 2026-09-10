import { auth, storage, db } from "./firebase";
import { ref, uploadBytesResumable } from "firebase/storage";
import { doc, onSnapshot } from "firebase/firestore";
import { Platform } from "react-native";
import * as FileSystem from 'react-native-fs';


export async function safeReadFileBase64(uri: string): Promise<string> {
    const rawPath = decodeURIComponent(uri.replace(/^file:\/\//, ''));
    try {
        // 1. Direct native RNFS read (works on both local paths and content:// URIs in React Native)
        return await FileSystem.readFile(rawPath, 'base64');
    } catch (rnfsErr) {
        // 2. Fallback to XHR blob reader
        try {
            const blob = await new Promise<Blob>((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.onload = () => resolve(xhr.response);
                xhr.onerror = () => reject(new Error('XHR failed to read file: ' + uri));
                xhr.responseType = 'blob';
                xhr.open('GET', uri, true);
                xhr.send();
            });
            return await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => {
                    const res = reader.result as string;
                    resolve(res.includes(',') ? res.split(',')[1] : res);
                };
                reader.onerror = reject;
                reader.readAsDataURL(blob);
            });
        } catch (xhrErr) {
            throw new Error(`Failed to read file: ${uri}`);
        }
    }
}

const LOCAL_HOST = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
export let API_BASE_URL = (process.env.EXPO_PUBLIC_EXTRACTOR_API_URL || "https://prepassist-extractor-848376794933.asia-south1.run.app").replace(/\/+$/, '');

export async function prepareFileForUpload(fileUri: string, fileName?: string): Promise<string> {
    if (!fileUri) return fileUri;
    try {
        let extension = "pdf";
        if (fileName && fileName.includes(".")) {
            extension = fileName.split(".").pop()?.toLowerCase() || "pdf";
        }
        const cleanFileName = `safe_upload_${Date.now()}_${Math.random().toString(36).substring(7)}.${extension}`;
        const safePath = `${FileSystem.CachesDirectoryPath}/${cleanFileName}`;
        
        let rawPath = fileUri;
        if (rawPath.startsWith("file://")) {
            rawPath = rawPath.substring(7);
        }
        const decodedPath = decodeURIComponent(rawPath);
        
        // 1. Direct file path on disk: copy directly
        if (await FileSystem.exists(decodedPath)) {
            await FileSystem.unlink(safePath).catch(() => {});
            await FileSystem.copyFile(decodedPath, safePath);
            return `file://${safePath}`;
        }
        if (await FileSystem.exists(rawPath)) {
            await FileSystem.unlink(safePath).catch(() => {});
            await FileSystem.copyFile(rawPath, safePath);
            return `file://${safePath}`;
        }

        // 2. Physical Android content:// URI handling via ContentResolver -> Base64 -> Real Disk File
        const b64 = await safeReadFileBase64(fileUri);
        if (b64) {
            await FileSystem.unlink(safePath).catch(() => {});
            await FileSystem.writeFile(safePath, b64, 'base64');
            return `file://${safePath}`;
        }
        
        return fileUri;
    } catch (e) {
        console.warn("prepareFileForUpload fallback warning:", e);
        try {
            let extension = "pdf";
            if (fileName && fileName.includes(".")) {
                extension = fileName.split(".").pop()?.toLowerCase() || "pdf";
            }
            const cleanFileName = `safe_fallback_${Date.now()}.${extension}`;
            const safePath = `${FileSystem.CachesDirectoryPath}/${cleanFileName}`;
            const b64 = await safeReadFileBase64(fileUri);
            if (b64) {
                await FileSystem.unlink(safePath).catch(() => {});
                await FileSystem.writeFile(safePath, b64, 'base64');
                return `file://${safePath}`;
            }
        } catch (err2) {
            console.warn("prepareFileForUpload base64 fallback failed:", err2);
        }
        return fileUri.startsWith("file://") || fileUri.startsWith("content://") ? fileUri : `file://${fileUri}`;
    }
}

export interface JobStatusResponse {
    jobId: string;
    type: string;
    status: 'queued' | 'running' | 'completed' | 'failed';
    retryCount: number;
    createdAt?: string | null;
    updatedAt?: string | null;
    error?: string | null;
    diagnostic?: any | null;
}

export interface DocumentStatusResponse {
    documentId: string;
    status: 'uploading' | 'processing' | 'indexing' | 'ready' | 'failed';
    stage: string;
    chunks: number;
    pages: number;
    error?: string | null;
}

export interface UploadDocumentResponse {
    success: boolean;
    documentId: string;
    jobId: string;
}

export async function uploadDocumentAPI(
    fileUri: string, 
    fileName: string, 
    mimeType: string,
    tokenOverride?: string
): Promise<UploadDocumentResponse> {
    const token = tokenOverride || await auth.currentUser?.getIdToken();
    
    if (!token) {
        throw new Error("You must be logged in to upload documents.");
    }

    const safeUri = await prepareFileForUpload(fileUri, fileName);

    const formData = new FormData();
    formData.append("file", {
        uri: safeUri,
        name: fileName,
        type: mimeType
    } as any);

    const response = await fetch(`${API_BASE_URL}/api/upload/`, {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${token}`
        },
        body: formData
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || `Upload failed (HTTP ${response.status})`);
    }

    return response.json();
}

export async function getJobStatusAPI(
    jobId: string, 
    tokenOverride?: string
): Promise<JobStatusResponse> {
    const token = tokenOverride || await auth.currentUser?.getIdToken();
    if (!token) {
        throw new Error("You must be logged in to check job status.");
    }

    const response = await fetch(`${API_BASE_URL}/api/jobs/${jobId}`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${token}`
        }
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || `Failed to fetch job status (HTTP ${response.status})`);
    }

    return response.json();
}

export async function getDocumentStatusAPI(
    documentId: string, 
    tokenOverride?: string
): Promise<DocumentStatusResponse> {
    const token = tokenOverride || await auth.currentUser?.getIdToken();
    if (!token) {
        throw new Error("You must be logged in to check document status.");
    }

    const response = await fetch(`${API_BASE_URL}/api/documents/${documentId}/status`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${token}`
        }
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || `Failed to fetch document status (HTTP ${response.status})`);
    }

    return response.json();
}


export async function xrayProcessFileAPI(fileUri: string, fileName: string, mimeType: string, subject?: string) {
    const user = auth.currentUser;
    if (!user) {
        throw new Error("You must be logged in to use X-Ray.");
    }
    
    const safeSubject = subject || 'general';
    const displaySubject = safeSubject.charAt(0).toUpperCase() + safeSubject.slice(1);
    const safeUri = await prepareFileForUpload(fileUri, fileName);
    const token = await user.getIdToken();

    // 1. Primary: Direct FastAPI /xray/process-file (matching Website Dashboard)
    try {
        const formData = new FormData();
        formData.append("file", {
            uri: safeUri,
            name: fileName,
            type: mimeType || (fileName.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg")
        } as any);
        if (subject) {
            formData.append("subject", subject.toLowerCase());
        }

        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const directRes = await fetch(`${API_BASE_URL}/xray/process-file`, {
            method: "POST",
            headers,
            body: formData
        });

        if (directRes.ok) {
            const data = await directRes.json();
            if (data && (data.sentences || data.extracted_text)) {
                return data;
            }
        } else {
            console.warn("FastAPI /xray/process-file returned status:", directRes.status);
        }
    } catch (directErr) {
        console.warn("Direct FastAPI /xray/process-file attempt failed, trying fallback:", directErr);
    }

    // 2. Fallback: Firebase Storage and Cloud Function workflow
    const userId = user.uid;
    const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const fileExt = fileName.split('.').pop() || 'jpg';

    const blob = await new Promise<Blob>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.onload = () => resolve(xhr.response);
        xhr.onerror = () => reject(new Error('XHR failed to read file: ' + safeUri));
        xhr.responseType = 'blob';
        xhr.open('GET', safeUri, true);
        xhr.send();
    });

    const storageRef = ref(storage, `xray-uploads/${userId}/${displaySubject}/${jobId}.${fileExt}`);
    const uploadTask = uploadBytesResumable(storageRef, blob, { contentType: mimeType });
    await new Promise<void>((resolve, reject) => {
        uploadTask.on('state_changed', null, error => reject(error), () => resolve());
    });

    const data = await new Promise<any>((resolve, reject) => {
        let unsubscribe: () => void;
        const timeout = setTimeout(() => {
            unsubscribe?.();
            reject(new Error('X-Ray analysis timed out (4 min). Try with a single page photo instead of a full book PDF.'));
        }, 240000);

        unsubscribe = onSnapshot(doc(db, 'xray_jobs', jobId), (docSnap) => {
            if (docSnap.exists()) {
                const jobData = docSnap.data();
                if (jobData.status === 'COMPLETE') {
                    clearTimeout(timeout);
                    unsubscribe();
                    resolve(jobData.results);
                } else if (jobData.status === 'FAILED') {
                    clearTimeout(timeout);
                    unsubscribe();
                    reject(new Error(jobData.error || 'Agent Engine failed in Cloud Function'));
                }
            }
        });
    });

    if (data && data.sentenceExtracted && !data.deep_dive) {
        try {
            const sanitizedSentence = (data.sentenceExtracted || "").replace(/\s+/g, " ").replace(/[^\w\s.,?!-]/g, "").trim();
            
            const targetText = sanitizedSentence.length > 150 
                ? sanitizedSentence.substring(0, 150) + "..." 
                : sanitizedSentence;

            const queryResponse = await fetch(`${API_BASE_URL}/xray/query`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({ 
                    sentence: targetText 
                })
            });

            if (queryResponse.ok) {
                const queryData = await queryResponse.json();
                return {
                    ...data,
                    ...queryData,
                    sentenceExtracted: data.sentenceExtracted
                };
            }
        } catch (fallbackErr: any) {
            console.warn("Fallback to FastAPI /xray/query failed:", fallbackErr);
        }
    }

    return data;
}

export async function evaluateMainsAPI(payload: {
    imageBase64?: string;
    answerText?: string;
    questionContext: string;
    wordLimit: number;
    includeNotes: boolean;
    includeCurrentAffairs: boolean;
}) {
    const token = await auth.currentUser?.getIdToken();
    
    if (!token) {
        throw new Error("You must be logged in to evaluate answers.");
    }

    const response = await fetch(`${API_BASE_URL}/api/evaluate`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        let errorMsg = "Evaluation failed";
        try {
            const error = await response.json();
            errorMsg = error.detail || error.error || errorMsg;
        } catch (e) {}
        throw new Error(errorMsg);
    }

    return response.json();
}

export async function extractQuizAPI_RN(fileUri: string, fileName: string, language: string = "English", jobId?: string) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("You must be logged in to extract a quiz.");

    const safeUri = await prepareFileForUpload(fileUri, fileName);

    // 1. First Attempt: Standard FormData multipart upload
    try {
        const formData = new FormData();
        formData.append("file", {
            uri: safeUri,
            name: fileName,
            type: "application/pdf"
        } as any);
        formData.append("language", language);
        if (jobId) {
            formData.append("job_id", jobId);
        }

        const response = await fetch(`${API_BASE_URL}/quiz/process-pdf`, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${token}`
            },
            body: formData
        });

        const resText = await response.text();
        if (response.ok) {
            const parsed = JSON.parse(resText);
            if (Array.isArray(parsed.results) && parsed.results.length > 0) {
                return parsed;
            }
        }
    } catch (formDataError) {
        console.warn("extractQuizAPI_RN: FormData upload attempt failed/errored, falling back to Base64 JSON payload:", formDataError);
    }

    // 2. Second Attempt (Fallback for Physical Android Devices): Read PDF as Base64 and send via JSON payload
    try {
        let cleanPath = safeUri;
        if (cleanPath.startsWith("file://")) {
            cleanPath = cleanPath.substring(7);
        }
        cleanPath = decodeURIComponent(cleanPath);

        let pdfBase64 = "";
        if (await FileSystem.exists(cleanPath)) {
            pdfBase64 = await safeReadFileBase64(`file://${cleanPath}`);
        } else if (fileUri.startsWith("content://") || fileUri.startsWith("file://")) {
            const rawClean = fileUri.replace("file://", "");
            pdfBase64 = await FileSystem.readFile(rawClean, "base64");
        }

        if (pdfBase64) {
            return await extractQuizJSON_RN(pdfBase64, language);
        }
    } catch (b64Error) {
        console.warn("extractQuizAPI_RN: Base64 fallback attempt failed:", b64Error);
    }

    throw new Error("Failed to extract questions from the PDF. Please try another PDF file.");
}

export async function extractQuizJSON_RN(pdfBase64: string, language: string = "English") {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("You must be logged in to extract a quiz.");

    const response = await fetch(`${API_BASE_URL}/quiz/process-pdf-json`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ pdfBase64, language })
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Quiz extraction failed");
    }

    return response.json();
}

export async function extractQuizChunkedAPI_RN(
    fileUri: string,
    fileName: string,
    language: string = "English",
    jobId?: string,
    onProgress?: (percent: number, message: string) => void
) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("You must be logged in to extract a quiz.");

    const actualJobId = jobId || `job_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    onProgress?.(10, "Analyzing document...");

    const safeUri = await prepareFileForUpload(fileUri, fileName);

    // PHASE 1: Init Extract & Check Server Cache (L1 Disk & L2 Firestore across all users)
    let initData: any = null;
    try {
        const formData = new FormData();
        formData.append("file", {
            uri: safeUri,
            name: fileName,
            type: "application/pdf"
        } as any);
        formData.append("language", language);
        formData.append("job_id", actualJobId);

        const initRes = await fetch(`${API_BASE_URL}/quiz/init-extract`, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${token}`
            },
            body: formData
        });

        if (initRes.ok) {
            initData = await initRes.json();
        } else {
            console.warn(`[extractQuizChunkedAPI_RN] init-extract multipart failed: ${initRes.status}`);
        }
    } catch (formErr) {
        console.warn("[extractQuizChunkedAPI_RN] init-extract multipart error:", formErr);
    }

    // Android/Physical Device Fallback: Base64 to /quiz/init-extract
    if (!initData) {
        try {
            let cleanPath = safeUri.replace("file://", "");
            cleanPath = decodeURIComponent(cleanPath);
            let pdfBase64 = "";
            if (await FileSystem.exists(cleanPath)) {
                pdfBase64 = await safeReadFileBase64(`file://${cleanPath}`);
            } else {
                const rawClean = fileUri.replace("file://", "");
                pdfBase64 = await FileSystem.readFile(rawClean, "base64");
            }

            if (pdfBase64) {
                const b64FormData = new FormData();
                b64FormData.append("pdfBase64", pdfBase64);
                b64FormData.append("language", language);
                b64FormData.append("job_id", actualJobId);

                const b64Res = await fetch(`${API_BASE_URL}/quiz/init-extract`, {
                    method: "POST",
                    headers: {
                        "Authorization": `Bearer ${token}`
                    },
                    body: b64FormData
                });
                if (b64Res.ok) {
                    initData = await b64Res.json();
                }
            }
        } catch (b64Err) {
            console.warn("[extractQuizChunkedAPI_RN] init-extract base64 fallback failed:", b64Err);
        }
    }

    // If init-extract completely failed, fallback to standard pipeline
    if (!initData) {
        console.warn("[extractQuizChunkedAPI_RN] Falling back to standard extractQuizAPI_RN");
        return await extractQuizAPI_RN(fileUri, fileName, language, actualJobId);
    }

    // Instant Global Cache Hit across users!
    if (initData?.cached && Array.isArray(initData?.results) && initData.results.length >= 100) {
        console.log(`[extractQuizChunkedAPI_RN] Instant server cache hit: ${initData.results.length} questions loaded.`);
        onProgress?.(100, "Exam ready!");
        return { results: initData.results.slice(0, 100), cached: true };
    }

    const totalSections = Math.max(1, initData?.totalSections || 5);
    const resolvedJobId = initData?.jobId || actualJobId;
    let collectedQuestions: any[] = [];

    onProgress?.(18, "Synthesizing UPSC questions & analytical solutions...");

    // PHASE 2: Heavy Parallel Processing (Dispatch all sections concurrently)
    let completedSectionsCount = 0;
    const sectionSlots: any[][] = new Array(totalSections).fill(null).map(() => []);
    const sectionTasks = [];

    for (let i = 0; i < totalSections; i++) {
        const sectionIndex = i;
        const task = (async () => {
            try {
                const secRes = await fetch(`${API_BASE_URL}/quiz/process-section`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        job_id: resolvedJobId,
                        section_index: sectionIndex,
                        language: language
                    })
                });

                if (secRes.ok) {
                    const secData = await secRes.json();
                    const qs = Array.isArray(secData.questions) ? secData.questions : [];
                    sectionSlots[sectionIndex] = qs;
                } else {
                    console.warn(`[extractQuizChunkedAPI_RN] Section ${sectionIndex + 1} returned status ${secRes.status}`);
                }
            } catch (secErr) {
                console.warn(`[extractQuizChunkedAPI_RN] Section ${sectionIndex + 1} network error:`, secErr);
            } finally {
                completedSectionsCount++;
                const progressStep = Math.min(88, 18 + Math.round((completedSectionsCount / totalSections) * 70));
                onProgress?.(progressStep, "Synthesizing UPSC questions & analytical solutions...");
            }
        })();
        sectionTasks.push(task);
    }

    await Promise.all(sectionTasks);

    // Assemble strictly in chronological section order
    for (let i = 0; i < totalSections; i++) {
        if (Array.isArray(sectionSlots[i]) && sectionSlots[i].length > 0) {
            collectedQuestions.push(...sectionSlots[i]);
        }
    }

    // PHASE 3: Finalize & Compile Exactly 100 Questions
    onProgress?.(90, "Verifying syllabus coverage & calibrating answer keys...");

    try {
        const finRes = await fetch(`${API_BASE_URL}/quiz/finalize-job`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({
                job_id: resolvedJobId,
                language: language,
                client_questions: collectedQuestions
            })
        });

        if (finRes.ok) {
            const finData = await finRes.json();
            onProgress?.(100, "Exam ready!");
            return finData;
        } else {
            console.error(`[extractQuizChunkedAPI_RN] Finalize returned HTTP ${finRes.status}`);
        }
    } catch (finErr) {
        console.error("[extractQuizChunkedAPI_RN] Finalize network error:", finErr);
    }

    // Fallback: If finalize failed but we collected questions, return available (sliced to 100)
    if (collectedQuestions.length >= 50) {
        onProgress?.(100, "Exam ready!");
        return { results: collectedQuestions.slice(0, 100) };
    }

    // Final safety fallback: standard monolithic extraction
    onProgress?.(50, "Running deep compilation fallback...");
    return await extractQuizAPI_RN(fileUri, fileName, language, actualJobId);
}

export async function notesExtractUrlAPI(url: string, jobId?: string, noteId?: string) {
    const token = await auth.currentUser?.getIdToken();
    let formattedUrl = url.trim();
    if (!formattedUrl.startsWith("http://") && !formattedUrl.startsWith("https://")) {
        formattedUrl = `https://${formattedUrl}`;
    }

    const response = await fetch(`${API_BASE_URL}/api/extract/url`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ url: formattedUrl, jobId, noteId })
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        let detail = typeof error.detail === 'string' ? error.detail : JSON.stringify(error.detail || {});
        if (detail.length > 250) detail = detail.substring(0, 250) + "...";
        throw new Error(detail || "FastAPI URL Extraction Failed");
    }
    return response.json();
}

export const WEBSITE_BASE_URL = (process.env.EXPO_PUBLIC_WEBSITE_URL || "https://prepassist.in").replace(/\/+$/, '');

export async function aiMergeNotesAPI(existingContent: string, updates: any[]) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("You must be logged in to merge notes.");

    const response = await fetch(`${API_BASE_URL}/api/notes/merge-updates`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ existingContent, updates })
    });

    if (!response.ok) {
        let errorMsg = "Merge failed";
        try {
            const error = await response.json();
            errorMsg = error.detail || error.error || errorMsg;
        } catch (e) {}
        throw new Error(errorMsg);
    }

    return response.json();
}

export async function notesGenerateAPI(topic: string, subject?: string, top_k: number = 5) {
    const token = await auth.currentUser?.getIdToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const response = await fetch(`${API_BASE_URL}/api/notes/generate`, {
        method: "POST",
        headers,
        body: JSON.stringify({ topic, subject, top_k })
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        let detail = typeof error.detail === 'string' ? error.detail : (error.error || "RAG Generation Failed");
        if (detail.length > 250) detail = detail.substring(0, 250) + "...";
        throw new Error(detail);
    }
    return response.json();
}

export async function notesSeedAPI(content: string, source: string = "Manual User Input Natively") {
    const token = await auth.currentUser?.getIdToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const response = await fetch(`${API_BASE_URL}/api/notes/seed`, {
        method: "POST",
        headers,
        body: JSON.stringify({ content, source })
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        let detail = typeof error.detail === 'string' ? error.detail : (error.error || "Vector Seeding Failed");
        if (detail.length > 250) detail = detail.substring(0, 250) + "...";
        throw new Error(detail);
    }
    return response.json();
}

export async function processNewspaperAPI(fileUrl: string, provider: string) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("You must be logged in to process newspapers.");

    const response = await fetch(`${API_BASE_URL}/api/extract/advanced/newspaper`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ fileUrl, provider })
    });

    if (!response.ok) {
        let errorMsg = "Newspaper extraction failed";
        try {
            const error = await response.json();
            errorMsg = typeof error.detail === "string" ? error.detail : (error.detail ? JSON.stringify(error.detail) : error.error || errorMsg);
        } catch (e) {}
        throw new Error(errorMsg);
    }

    return response.json();
}

export async function langchainRAGAPI(query: string, subject?: string, topK: number = 5) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("You must be logged in to execute RAG queries.");

    const response = await fetch(`${API_BASE_URL}/api/rag/query`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ query, subject, top_k: topK })
    });

    if (!response.ok) {
        let errorMsg = "RAG query failed";
        try {
            const error = await response.json();
            errorMsg = error.detail || error.error || errorMsg;
        } catch (e) {}
        throw new Error(errorMsg);
    }

    return response.json();
}
