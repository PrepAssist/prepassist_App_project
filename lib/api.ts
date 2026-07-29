import { auth } from "./firebase";
import { Platform } from "react-native";
import * as FileSystem from 'react-native-fs';

export let API_BASE_URL = "https://prepassist-extractor-848376794933.europe-west1.run.app".replace(/\/+$/, '');

export async function prepareFileForUpload(fileUri: string): Promise<string> {
    if (!fileUri) return fileUri;
    try {
        const cleanFileName = `safe_upload_${Date.now()}_${Math.random().toString(36).substring(7)}.pdf`;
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
        const b64 = await FileSystem.readFile(fileUri, 'base64');
        if (b64) {
            await FileSystem.unlink(safePath).catch(() => {});
            await FileSystem.writeFile(safePath, b64, 'base64');
            return `file://${safePath}`;
        }
        
        return fileUri;
    } catch (e) {
        console.warn("prepareFileForUpload fallback warning:", e);
        try {
            const cleanFileName = `safe_fallback_${Date.now()}.pdf`;
            const safePath = `${FileSystem.CachesDirectoryPath}/${cleanFileName}`;
            const b64 = await FileSystem.readFile(fileUri, 'base64');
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

    const safeUri = await prepareFileForUpload(fileUri);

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
    const token = await auth.currentUser?.getIdToken();
    
    if (!token) {
        throw new Error("You must be logged in to use X-Ray.");
    }

    const safeUri = await prepareFileForUpload(fileUri);

    const formData = new FormData();
    formData.append("file", {
        uri: safeUri,
        name: fileName,
        type: mimeType
    } as any);

    if (subject) {
        formData.append("subject", subject);
    }

    const response = await fetch(`${API_BASE_URL}/xray/process-file`, {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${token}`
        },
        body: formData
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || "Python X-Ray Engine Failure");
    }

    return response.json();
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

    const safeUri = await prepareFileForUpload(fileUri);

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
            pdfBase64 = await FileSystem.readFile(cleanPath, "base64");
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
    const response = await fetch(`${API_BASE_URL}/api/extract/url`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ url, jobId, noteId })
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || "FastAPI URL Extraction Failed");
    }
    return response.json();
}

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
