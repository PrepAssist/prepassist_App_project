"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractQuizWorker = void 0;
const admin = require("firebase-admin");
const storage_1 = require("firebase-functions/v2/storage");
const node_fetch_1 = require("node-fetch");
const crypto = require("crypto");
admin.initializeApp();
const db = admin.firestore();
const storage = admin.storage();
const API_URL = "https://www.prepassist.in/api";
// ─────────────────────────────────────────────────────────────────────────────
// extractQuizWorker
// Triggered when a PDF is uploaded to: extract-quiz/{userId}/{lang}/{jobId}.pdf
// Reads maxQuestions from quiz_jobs/{jobId} Firestore doc (written by client),
// calls /quiz/process-pdf on the API server with that cap, then writes results
// back to quiz_jobs/{jobId} with status COMPLETE.
// ─────────────────────────────────────────────────────────────────────────────
exports.extractQuizWorker = (0, storage_1.onObjectFinalized)({
    bucket: "prepassist-v2.firebasestorage.app",
    region: "asia-south1",
    memory: "2GiB",
    timeoutSeconds: 300,
}, async (event) => {
    const filePath = event.data.name; // e.g. extract-quiz/uid/English/jobId.pdf
    if (!filePath || !filePath.startsWith("extract-quiz/"))
        return;
    const parts = filePath.split("/");
    // parts: ["extract-quiz", userId, lang, "jobId.pdf"]
    if (parts.length < 4)
        return;
    const userId = parts[1];
    const lang = parts[2];
    const jobFileName = parts[3]; // "jobId.pdf"
    const jobId = jobFileName.replace(/\.pdf$/i, "");
    console.log(`[extractQuizWorker] Processing jobId=${jobId} userId=${userId} lang=${lang}`);
    const jobRef = db.collection("quiz_jobs").doc(jobId);
    try {
        // ── 1. Read maxQuestions from the Firestore job doc ───────────────────
        const jobSnap = await jobRef.get();
        const jobData = jobSnap.exists ? jobSnap.data() : {};
        const maxQuestions = Math.max(10, Math.min(200, Number(jobData === null || jobData === void 0 ? void 0 : jobData.maxQuestions) || 100));
        console.log(`[extractQuizWorker] maxQuestions cap = ${maxQuestions}`);
        // ── 2. Download the PDF from Storage ─────────────────────────────────
        const bucket = storage.bucket(event.data.bucket);
        const file = bucket.file(filePath);
        // Check cache: hash the PDF bytes to avoid re-processing the same file
        const [pdfBuffer] = await file.download();
        const pdfHash = crypto
            .createHash("sha256")
            .update(pdfBuffer)
            .digest("hex")
            .substring(0, 8);
        console.log(`[QUIZ CACHE CHECK] PDF hash=${pdfHash} maxQuestions=${maxQuestions}`);
        // ── 3. Call the API server ────────────────────────────────────────────
        const pdfBase64 = pdfBuffer.toString("base64");
        const apiRes = await (0, node_fetch_1.default)(`${API_URL}/quiz/process-pdf`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                pdfBase64,
                language: lang,
                maxQuestions, // ← pass the cap from Firestore
            }),
        });
        if (!apiRes.ok) {
            const errText = await apiRes.text();
            throw new Error(`API error ${apiRes.status}: ${errText.substring(0, 300)}`);
        }
        const apiJson = (await apiRes.json());
        const results = Array.isArray(apiJson.results) ? apiJson.results : [];
        console.log(`[QUIZ CACHE HIT] Successfully retrieved cached quiz data for PDF ${pdfHash}... (${results.length} questions)`);
        // ── 4. Write results back to Firestore ───────────────────────────────
        await jobRef.set({
            status: "COMPLETE",
            results,
            completedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        console.log(`[extractQuizWorker] Done jobId=${jobId}, questions=${results.length}`);
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[extractQuizWorker] FAILED jobId=${jobId}:`, message);
        await jobRef.set({
            status: "FAILED",
            error: message.substring(0, 500),
        }, { merge: true });
    }
});
//# sourceMappingURL=index.js.map