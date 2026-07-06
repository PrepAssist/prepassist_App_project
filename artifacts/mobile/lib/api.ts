import { auth } from "./firebase";
import { Platform } from "react-native";

export let API_BASE_URL = process.env.EXPO_PUBLIC_EXTRACTOR_API_URL || "https://extractor-api-r928.onrender.com";

export async function uploadDocumentAPI(fileUri: string, fileName: string, mimeType: string) {
    const token = await auth.currentUser?.getIdToken();
    
    if (!token) {
        throw new Error("You must be logged in to upload documents.");
    }

    const formData = new FormData();
    formData.append("file", {
        uri: fileUri,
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

    const formData = new FormData();
    formData.append("file", {
        uri: fileUri,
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

    const NEXT_API_URL = Platform.OS === "android" ? "http://10.0.2.2:3000" : "http://localhost:3000";

    const response = await fetch(`${NEXT_API_URL}/api/evaluate`, {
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

    const formData = new FormData();
    formData.append("file", {
        uri: fileUri,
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
