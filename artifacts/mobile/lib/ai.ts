import { fetch as expoFetch } from "expo/fetch";
import { Platform } from "react-native";
import * as LegacyFileSystem from "expo-file-system/legacy";
import { auth } from "./firebase";

import type { QuizQuestion } from "@/contexts/AppContext";

const DOMAIN = process.env.EXPO_PUBLIC_DOMAIN ?? "";
const API_BASE = process.env.EXPO_PUBLIC_API_URL || (DOMAIN ? `https://${DOMAIN}/api` : "http://localhost:5001/api");

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

async function callApi<T>(path: string, body: unknown): Promise<T> {
  const user = auth.currentUser;
  const token = user ? await user.getIdToken() : "";

  const res = await expoFetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json", 
      Accept: "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = "";
    try {
      detail = await res.text();
    } catch {}
    throw new Error(`API ${path} failed (${res.status}) ${detail.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

export type RagHistoryItem = { role: "user" | "assistant"; content: string };

export type RagParams = {
  question: string;
  documentTitle: string;
  documentNotes?: string;
  retrievedChunks?: string[];
  documentText?: string;
  history?: RagHistoryItem[];
};

export async function ragAnswer(params: RagParams): Promise<string> {
  const { answer } = await callApi<{ answer: string }>("/rag", params);
  return answer || "I couldn't generate a response. Please try again.";
}

export async function extractPdfChunks(pdfBase64: string): Promise<{
  pages: number;
  chunks: string[];
  truncated: boolean;
  chunkCount: number;
}> {
  const { pages, chunks, truncated, chunkCount } = await callApi<{
    pages: number;
    chunks: string[];
    truncated: boolean;
    chunkCount: number;
  }>("/ai/extract-pdf", { pdfBase64 });
  return {
    pages,
    chunks: Array.isArray(chunks) ? chunks : [],
    truncated,
    chunkCount: chunkCount ?? 0,
  };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

export function bm25Retrieve(
  chunks: string[],
  query: string,
  k = 5,
): string[] {
  if (!chunks.length) return [];

  const K1 = 1.5;
  const B = 0.75;

  const tokenizedChunks = chunks.map(tokenize);
  const avgdl =
    tokenizedChunks.reduce((s, t) => s + t.length, 0) / tokenizedChunks.length;
  const N = chunks.length;

  const queryTerms = [...new Set(tokenize(query))];

  const idf: Record<string, number> = {};
  for (const term of queryTerms) {
    const df = tokenizedChunks.filter((c) => c.includes(term)).length;
    idf[term] = Math.log((N - df + 0.5) / (df + 0.5) + 1);
  }

  const scored = chunks.map((chunk, i) => {
    const tokens = tokenizedChunks[i]!;
    const dl = tokens.length;
    const tf: Record<string, number> = {};
    for (const t of tokens) tf[t] = (tf[t] ?? 0) + 1;

    let score = 0;
    for (const term of queryTerms) {
      const f = tf[term] ?? 0;
      if (f === 0) continue;
      score +=
        (idf[term] ?? 0) *
        ((f * (K1 + 1)) / (f + K1 * (1 - B + B * (dl / avgdl))));
    }
    return { chunk, score };
  });

  const validScored = scored.filter(s => s.score > 0);
  validScored.sort((a, b) => b.score - a.score);
  return validScored.slice(0, k).map((s) => s.chunk);
}

export async function ragAnswerStream(
  params: RagParams,
  onToken: (delta: string, full: string) => void,
): Promise<string> {
  const res = await expoFetch(`${API_BASE}/ai/rag/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify(params),
  });
  if (!res.ok || !res.body) {
    throw new Error(`rag stream failed (${res.status})`);
  }

  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIdx: number;
      while ((sepIdx = buffer.indexOf("\n\n")) !== -1) {
        const rawEvent = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);

        for (const line of rawEvent.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          try {
            const parsed = JSON.parse(payload) as {
              content?: string;
              done?: boolean;
              error?: string;
            };
            if (parsed.error) throw new Error(parsed.error);
            if (parsed.content) {
              full += parsed.content;
              onToken(parsed.content, full);
            }
          } catch (e) {
            if (e instanceof Error && e.message) throw e;
          }
        }
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }

  return full || "I couldn't generate a response. Please try again.";
}

export type MainsScores = {
  structure: number;
  content: number;
  relevance: number;
  presentation: number;
  valueAddition: number;
};

export type MainsResult = {
  scores: MainsScores;
  totalScore: number;
  maxScore: number;
  feedback: string[];
  modelAnswerHint: string;
};

const RUBRIC_TO_KEY: Record<string, keyof MainsScores> = {
  Structure: "structure",
  Content: "content",
  Relevance: "relevance",
  Presentation: "presentation",
  "Value Addition": "valueAddition",
};

export async function evaluateMains(params: {
  question: string;
  paper: string;
  imageBase64?: string;
  mimeType?: string;
  answerText?: string;
}): Promise<MainsResult> {
  const { evaluation } = await callApi<{
    evaluation: {
      totalScore?: number;
      band?: string;
      rubric?: { name: string; score: number; comment: string }[];
      strengths?: string[];
      improvements?: string[];
      rankerInsight?: string;
      modelIntro?: string;
    };
  }>("/ai/evaluate", params);

  const scores: MainsScores = {
    structure: 0,
    content: 0,
    relevance: 0,
    presentation: 0,
    valueAddition: 0,
  };
  const comments: Record<keyof MainsScores, string> = {
    structure: "",
    content: "",
    relevance: "",
    presentation: "",
    valueAddition: "",
  };

  if (Array.isArray(evaluation.rubric)) {
    for (const r of evaluation.rubric) {
      const key = RUBRIC_TO_KEY[r.name];
      if (key) {
        scores[key] = Math.max(0, Math.min(10, Number(r.score) || 0));
        comments[key] = r.comment || "";
      }
    }
  }

  const isEssay = params.paper === "Essay";
  const maxScore = isEssay ? 125 : 15;
  const sumOf10 =
    scores.structure +
    scores.content +
    scores.relevance +
    scores.presentation +
    scores.valueAddition;
  const apiTotal = Number(evaluation.totalScore);
  const total = Number.isFinite(apiTotal)
    ? Math.round((apiTotal / 50) * maxScore * 10) / 10
    : Math.round((sumOf10 / 50) * maxScore * 10) / 10;

  const feedback: string[] = [];
  if (evaluation.band) feedback.push(`Examiner band: ${evaluation.band}.`);
  for (const k of Object.keys(comments) as (keyof MainsScores)[]) {
    if (comments[k]) feedback.push(`${labelOf(k)} — ${comments[k]}`);
  }
  if (Array.isArray(evaluation.strengths))
    for (const s of evaluation.strengths) feedback.push(`Strength: ${s}`);
  if (Array.isArray(evaluation.improvements))
    for (const s of evaluation.improvements) feedback.push(`Improve: ${s}`);

  const modelAnswerHint = [evaluation.rankerInsight, evaluation.modelIntro]
    .filter(Boolean)
    .join("\n\n");

  return {
    scores,
    totalScore: total,
    maxScore,
    feedback: feedback.length
      ? feedback
      : ["The model returned no detailed feedback. Try a clearer photo of the answer."],
    modelAnswerHint:
      modelAnswerHint || "Open with a vignette, weave 3 dimensions, close with a forward path.",
  };
}

function labelOf(k: keyof MainsScores): string {
  switch (k) {
    case "structure":
      return "Structure";
    case "content":
      return "Content";
    case "relevance":
      return "Relevance";
    case "presentation":
      return "Presentation";
    case "valueAddition":
      return "Value Addition";
  }
}

export function sampleChunksForQuiz(
  chunks: string[],
  maxChars = 7_000,
): string[] {
  if (!chunks.length) return [];
  const N = chunks.length;
  const k = Math.min(10, N);
  const sampled: string[] = [];
  for (let i = 0; i < k; i++) {
    const idx = Math.round((i / Math.max(k - 1, 1)) * (N - 1));
    const chunk = chunks[Math.min(idx, N - 1)];
    if (chunk && !sampled.includes(chunk)) sampled.push(chunk);
  }
  const result: string[] = [];
  let used = 0;
  for (const chunk of sampled) {
    if (used + chunk.length > maxChars) break;
    result.push(chunk);
    used += chunk.length;
  }
  return result;
}

export async function generateQuiz(
  topic: string,
  count: number,
  opts?: { documentTitle?: string; documentChunks?: string[] },
): Promise<QuizQuestion[]> {
  const body: Record<string, unknown> = { topic, difficulty: "Medium", numQuestions: count };
  
  if (opts?.documentTitle && opts.documentChunks?.length) {
    body.documentTitle = opts.documentTitle;
    body.documentPassages = sampleChunksForQuiz(opts.documentChunks);
  }
  
  const { results } = await callApi<{
    results: {
      questionText: string;
      options: { id: string; text: string }[];
      correctOptionId: string;
      explanation: string;
    }[];
  }>("/quiz/generate-ai", body);

  return (results ?? [])
    .filter(q => typeof q.questionText === "string" && Array.isArray(q.options) && q.options.length >= 4)
    .map(q => {
      const correctIndex = Math.max(0, q.options.findIndex(o => o.id && q.correctOptionId && String(o.id).toLowerCase() === String(q.correctOptionId).toLowerCase()));
      
      return {
        id: uid(),
        prompt: q.questionText,
        options: q.options.map(o => o.text),
        correctIndex: correctIndex,
        explanation: q.explanation || "",
        subtopic: topic,
      };
    });
}

export async function extractQuizFromPdf(
  fileInfo: { uri: string; name: string; base64?: string },
  maxQuestions: number = 100,
): Promise<QuizQuestion[]> {
  let results;
  
  if (fileInfo.uri && !fileInfo.uri.startsWith("data:")) {
    const user = auth.currentUser;
    const token = user ? await user.getIdToken() : "";

    if (Platform.OS !== "web") {
      const res = await LegacyFileSystem.uploadAsync(`${API_BASE}/quiz/process-pdf`, fileInfo.uri, {
        httpMethod: 'POST',
        uploadType: 1, // FileSystem.FileSystemUploadType.MULTIPART
        fieldName: 'pdf',
        mimeType: 'application/pdf',
        headers: { Authorization: `Bearer ${token}` },
        parameters: { language: "English" }
      });

      if (res.status >= 400) {
        const err = res.body || "";
        throw new Error(`API failed (${res.status}): ${err.slice(0, 200)}`);
      }
      results = JSON.parse(res.body).results;
    } else {
      // React Native web environment: upload file via FormData
      const formData = new FormData();
      formData.append("pdf", {
        uri: fileInfo.uri,
        name: fileInfo.name || "upload.pdf",
        type: "application/pdf",
      } as any);
      formData.append("language", "English");

      const res = await fetch(`${API_BASE}/quiz/process-pdf`, {
        method: "POST",
        body: formData,
        headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        const err = await res.text().catch(() => "");
        throw new Error(`API failed (${res.status}): ${err.slice(0, 200)}`);
      }
      results = (await res.json()).results;
    }
  } else {
    // Fallback: send base64
    const res = await callApi<{ results: any[] }>("/quiz/process-pdf", { pdfBase64: fileInfo.base64, language: "English" });
    results = res.results;
  }

  return (results ?? [])
    .filter((q: any) => typeof q.questionText === "string" && Array.isArray(q.options) && q.options.length >= 4)
    .slice(0, maxQuestions)
    .map((q: any) => {
      const correctIndex = Math.max(0, q.options.findIndex((o: any) => o.id && q.correctOptionId && String(o.id).toLowerCase() === String(q.correctOptionId).toLowerCase()));
      return {
        id: uid(),
        prompt: q.questionText,
        options: q.options.map((o: any) => o.text),
        correctIndex: correctIndex,
        explanation: q.explanation || "",
        subtopic: undefined,
      };
    });
}

// ── Notes extraction helpers ─────────────────────────────────────────────────

import { uploadNoteStorage } from "./cloud_notes";

export async function notesExtractOcr(base64Image: string): Promise<string> {
  const { text } = await callApi<{ text: string }>("/notes/extract-ocr", {
    base64Image,
  });
  return text ?? "";
}

export async function notesExtractPdf(fileInfo: { uri: string; name?: string; base64?: string }): Promise<{ text: string; pages?: number }> {
  if (fileInfo.uri && !fileInfo.uri.startsWith("data:")) {
    const user = auth.currentUser;
    if (!user) throw new Error("Authentication required to process large PDF files.");

    try {
      // 1. Upload to Firebase Bucket to bypass 4.5MB Vercel Limit
      const publicUrl = await uploadNoteStorage(
        fileInfo.uri, 
        user.uid, 
        fileInfo.name || "document.pdf"
      );
      
      // 2. Append dummy .pdf so prepassist-web-v2's url.toLowerCase().endsWith('.pdf') check passes
      const finalUrl = publicUrl.includes("?") ? `${publicUrl}&ext=.pdf` : `${publicUrl}?ext=.pdf`;

      // 3. Call the extract-url endpoint instead of extract-pdf
      const { text } = await callApi<{ text: string }>("/notes/extract-url", {
        url: finalUrl
      });

      let extractedText = text;
      if (extractedText && extractedText.length > 400_000) {
        extractedText = extractedText.substring(0, 400_000);
      }
      return { text: extractedText, pages: 1 };

    } catch (err: any) {
      throw new Error(`Extraction failed: ${err.message}`);
    }
  } else {
    // Fallback if no valid URI is found, use base64 JSON
    if (!fileInfo.base64) throw new Error("No PDF data could be extracted.");
    try {
      const res = await callApi<{ text: string; pages: number }>("/notes/extract-pdf", {
        pdfBase64: fileInfo.base64,
      });
      let extractedText = res.text;
      if (extractedText && extractedText.length > 400_000) {
        extractedText = extractedText.substring(0, 400_000);
      }
      return { text: extractedText, pages: res.pages };
    } catch (err: any) {
      throw new Error(`Extraction failed: ${err.message}`);
    }
  }
}

export async function notesExtractUrl(url: string): Promise<{ text: string; title?: string }> {
  return callApi<{ text: string; title?: string }>("/notes/extract-url", { url });
}

export async function notesGenerate(topic: string): Promise<{ text: string; title: string }> {
  return callApi<{ text: string; title: string }>("/notes/generate", { topic });
}

export function pickRandomTopic() {
  const topics = [
    "Polity — Fundamental Rights",
    "History — Modern India",
    "Geography — Climatology",
    "Economy — Monetary Policy",
    "Environment — Climate Change",
  ];
  return topics[Math.floor(Math.random() * topics.length)]!;
}

export function randomFactCount() {
  return Math.floor(Math.random() * 180) + 40;
}
