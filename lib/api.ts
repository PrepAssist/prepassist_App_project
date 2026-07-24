import { auth } from "./firebase";
import { Platform } from "react-native";
import * as FileSystem from 'react-native-fs';

export let API_BASE_URL = "https://prepassist-extractor-848376794933.europe-west1.run.app";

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
        
        let sourcePath = "";
        if (await FileSystem.exists(decodedPath)) {
            sourcePath = decodedPath;
        } else if (await FileSystem.exists(rawPath)) {
            sourcePath = rawPath;
        } else if (fileUri.startsWith("content://")) {
            sourcePath = fileUri;
        } else {
            console.warn("prepareFileForUpload: source file does not exist on disk:", rawPath);
            return fileUri.startsWith("file://") || fileUri.startsWith("content://") ? fileUri : `file://${fileUri}`;
        }
        
        if (await FileSystem.exists(safePath)) {
            await FileSystem.unlink(safePath).catch(() => {});
        }
        
        await FileSystem.copyFile(sourcePath, safePath);
        return `file://${safePath}`;
    } catch (e) {
        console.warn("prepareFileForUpload fallback warning:", e);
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
    if (!response.ok) {
        let errMsg = "Quiz extraction failed";
        try {
            const errorJson = JSON.parse(resText);
            errMsg = errorJson.detail || errMsg;
        } catch (e) {
            errMsg = `${errMsg}: ${resText.slice(0, 150)}`;
        }
        throw new Error(errMsg);
    }

    try {
        return JSON.parse(resText);
    } catch (e) {
        throw new Error(`JSON Parse error: ${resText.slice(0, 150)}`);
    }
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
