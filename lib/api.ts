import { auth, storage, db } from "./firebase";
import { ref, uploadBytesResumable } from "firebase/storage";
import { doc, onSnapshot } from "firebase/firestore";
import { Platform } from "react-native";
import * as FileSystem from 'react-native-fs';


export async function safeReadFileBase64(uri: string): Promise<string> {
    try {
        const blob = await new Promise<Blob>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.onload = () => resolve(xhr.response);
            xhr.onerror = () => reject(new Error('XHR failed to read file'));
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
    } catch (e) {
        console.warn("safeReadFileBase64 XHR failed, fallback to RNFS:", e);
        const FileSystem = require('react-native-fs');
        return await FileSystem.readFile(uri.replace('file://', ''), 'base64');
    }
}

const LOCAL_HOST = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
// Force production URL so testing on physical devices doesn't fail trying to hit localhost
export let API_BASE_URL = "https://prepassist-extractor-848376794933.europe-west1.run.app";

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

export async function uploadDocumentAPI(fileUri: string, fileName: string, mimeType: string) {
    const token = await auth.currentUser?.getIdToken();
    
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

    const response = await fetch(`${API_BASE_URL}/api/upload`, {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${token}`
        },
        body: formData
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Upload failed");
    }

    return response.json();
}

export async function xrayProcessFileAPI(fileUri: string, fileName: string, mimeType: string, subject?: string) {
    const user = auth.currentUser;
    if (!user) {
        throw new Error("You must be logged in to use X-Ray.");
    }
    
    const userId = user.uid;
    const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    
    // Exact dashboard capitalization logic:
    const safeSubject = subject || 'general';
    const displaySubject = safeSubject.charAt(0).toUpperCase() + safeSubject.slice(1);
    
    const fileExt = fileName.split('.').pop() || 'jpg';
    
    // FIX: Use RNFS to get a safe local file:// URI, then read as blob via XHR.
    // XHR natively handles file:// URIs in release APK — unlike fetch().blob() which needs Metro.
    // Uses the web Firebase SDK so auth state is shared correctly.
    const safeUri = await prepareFileForUpload(fileUri, fileName);
    const blob = await new Promise<Blob>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.onload = () => resolve(xhr.response);
        xhr.onerror = () => reject(new Error('XHR failed to read file: ' + safeUri));
        xhr.responseType = 'blob';
        xhr.open('GET', safeUri, true);
        xhr.send();
    });

    // Upload to Firebase Storage using web SDK (shares auth with the rest of the app)
    const storageRef = ref(storage, `xray-uploads/${userId}/${displaySubject}/${jobId}.${fileExt}`);
    const uploadTask = uploadBytesResumable(storageRef, blob, { contentType: mimeType });
    await new Promise<void>((resolve, reject) => {
        uploadTask.on('state_changed', null, error => reject(error), () => resolve());
    });

    // Wait for the Firebase Cloud Function to process and return results via Firestore
    // FIX: Added 90-second timeout — without it the Promise hangs forever if Cloud Function fails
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

    // If Firebase successfully extracted text but failed to generate the deep dive (empty analysis),
    // fallback to querying the Python FastAPI engine directly using the extracted text.
    // We aggressively sanitize the sentence (strip newlines, quotes, special OCR symbols) and truncate to 150 chars
    // so it perfectly matches the clean single-line format expected by the backend workflow.
    if (data && data.sentenceExtracted && !data.deep_dive) {
        try {
            const token = await auth.currentUser?.getIdToken();
            const sanitizedSentence = data.sentenceExtracted
                .replace(/[\r\n]+/g, ' ')
                .replace(/[^\w\s.,?!-]/g, '')
                .replace(/\s+/g, ' ')
                .trim();
            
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
            } else {
                const errText = await queryResponse.text();
                return {
                    ...data,
                    deep_dive: `FastAPI Fallback Error (${queryResponse.status}): ${errText}`
                };
            }
        } catch (fallbackErr: any) {
            console.warn("Fallback to FastAPI /xray/query failed:", fallbackErr);
            return {
                ...data,
                deep_dive: `FastAPI Network Error: ${fallbackErr.message}`
            };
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
