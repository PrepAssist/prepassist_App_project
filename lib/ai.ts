
import { Platform } from "react-native";
import * as LegacyFileSystem from 'react-native-fs';
import { auth } from "./firebase";
import { getFunctions, httpsCallable } from "firebase/functions";
import { getMarkdownContent } from "./normalize-content";
import { evaluateMainsAPI, extractQuizAPI_RN, extractQuizJSON_RN, notesExtractUrlAPI, processNewspaperAPI, API_BASE_URL, prepareFileForUpload, WEBSITE_BASE_URL, notesGenerateAPI } from "./api";

import type { QuizQuestion } from "@/contexts/AppContext";

const DOMAIN = "";
const API_BASE = API_BASE_URL;

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

async function callApi<T>(path: string, body: unknown): Promise<T> {
  const user = auth.currentUser;
  const token = user ? await user.getIdToken() : "";

  const res = await fetch(`${API_BASE}${path}`, {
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
    } catch { }
    throw new Error("We encountered a server error. Please try again later.");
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
  const functions = getFunctions();
  const ragCall = httpsCallable(functions, 'ragAnswer');
  try {
    const result = await ragCall(params) as any;
    return result.data.answer || "I couldn't generate a response. Please try again.";
  } catch (e: any) {
    throw new Error("We couldn't process your request at the moment. Please try again.");
  }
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
  onChunk: (chunk: string) => void
): Promise<void> {
  // STREAMING is not supported natively via Firebase Callable Functions.
  // We will call the standard ragAnswer function and return the full text block.
  try {
    const answer = await ragAnswer(params);
    onChunk(answer);
  } catch (err: any) {
    throw new Error("We couldn't reach the AI service. Please try again.");
  }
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
  const result = await evaluateMainsAPI({
    imageBase64: params.imageBase64 ? `data:${params.mimeType || 'image/jpeg'};base64,${params.imageBase64}` : undefined,
    answerText: params.answerText,
    questionContext: params.question,
    wordLimit: params.paper === "Essay" ? 1000 : 250,
    includeNotes: true,
    includeCurrentAffairs: true
  });

  const evaluation = result;

  const scores: MainsScores = {
    structure: evaluation.rubricScores?.structure || 0,
    content: evaluation.rubricScores?.content || 0,
    relevance: evaluation.rubricScores?.relevance || 0,
    presentation: evaluation.rubricScores?.presentation || 0,
    valueAddition: evaluation.rubricScores?.valueAddition || 0,
  };

  let apiTotal = 0;
  if (typeof evaluation.score === 'number') {
    apiTotal = evaluation.score;
  } else if (typeof evaluation.score === 'string') {
    const match = evaluation.score.match(/(\d+(\.\d+)?)/);
    if (match) apiTotal = Number(match[1]);
  } else if (!evaluation.score && evaluation.totalScore) {
    apiTotal = Number(evaluation.totalScore) || 0;
  }
  
  if (Number.isNaN(apiTotal)) apiTotal = 0;
  const maxScore = 100;
  const total = apiTotal;

  const feedback: string[] = [];
  if (evaluation.examinerRemark) feedback.push(`Examiner remark: ${evaluation.examinerRemark}`);
  if (evaluation.detailedFeedback) {
    Object.entries(evaluation.detailedFeedback).forEach(([k, v]) => {
      feedback.push(`${k}: ${v}`);
    });
  }
  if (Array.isArray(evaluation.strengths))
    for (const s of evaluation.strengths) feedback.push(`Strength: ${s}`);
  if (Array.isArray(evaluation.improvementPlan))
    for (const s of evaluation.improvementPlan) feedback.push(`Improve: ${s}`);

  const modelAnswerHint = [evaluation.rewrittenIntro, evaluation.rewrittenConclusion]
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

export async function generateQuiz(params: {
  topic?: string;
  count?: number;
  difficulty?: string;
  language?: string;
  documentTitle?: string;
  documentPassages?: string[];
}): Promise<QuizQuestion[]> {
  try {
    const token = await auth.currentUser?.getIdToken();
    const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(7)}`;

    let topicText = params.topic || "General Studies";
    if (params.documentPassages && params.documentPassages.length > 0) {
      topicText = `Specifically analyze and generate questions from the following text passages:\n\n${params.documentPassages.slice(0, 10).join("\n\n")}`;
    }

    const response = await fetch(`${API_BASE_URL}/quiz/generate-ai`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {})
      },
      body: JSON.stringify({
        topic: topicText,
        difficulty: params.difficulty || "Medium",
        numQuestions: params.count || 5,
        language: params.language || "English",
        job_id: jobId
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error("We encountered an issue communicating with the server. Please check your connection and try again.");
    }

    const data = await response.json();
    const results = data.results || [];

    return results.map((q: any) => {
      const correctIndex = Array.isArray(q.options)
        ? q.options.findIndex((o: any) => o.id && q.correctOptionId && String(o.id).toLowerCase() === String(q.correctOptionId).toLowerCase())
        : -1;
      const finalCorrectIndex = correctIndex !== -1 ? correctIndex : 0;

      const optionTexts = Array.isArray(q.options)
        ? q.options.map((o: any) => typeof o === "object" ? o.text : String(o))
        : [];

      return {
        id: uid(),
        prompt: q?.questionText || q?.question || "",
        options: optionTexts,
        correctIndex: finalCorrectIndex,
        explanation: q?.explanation || "",
        subtopic: q?.subject || "General",
      };
    });
  } catch (err: any) {
    console.warn("generateQuiz Error:", err.message || err);
    throw new Error("We couldn't generate the quiz. Please try again.");
  }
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
      const response = await extractQuizAPI_RN(fileInfo.uri, fileInfo.name || "upload.pdf", "English");
      results = response.results;
    } else {
      // React Native web environment: upload file via FormData
      const response = await extractQuizAPI_RN(fileInfo.uri, fileInfo.name || "upload.pdf", "English");
      results = response.results;
    }
  } else {
    // Fallback: send base64
    const response = await extractQuizJSON_RN(fileInfo.base64 || "", "English");
    results = response.results;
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
  const token = await auth.currentUser?.getIdToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  try {
    const res = await fetch(`${WEBSITE_BASE_URL}/api/notes/extract-ocr`, {
      method: "POST",
      headers,
      body: JSON.stringify({ base64Image })
    });
    if (!res.ok) throw new Error();
    const result = await res.json();
    const rawText = result.text || result.extractedText || result.markdownContext || result.ocrText || "";
    return getMarkdownContent(rawText);
  } catch (err: any) {
    throw new Error("We couldn't read the text from this image. Please try a clearer image.");
  }
}

export async function notesExtractDocument(fileInfo: { uri: string; name?: string; base64?: string; jobId?: string; noteId?: string; mimeType?: string }): Promise<{ text: string; pages?: number }> {
  if (fileInfo.uri && !fileInfo.uri.startsWith("data:")) {
    const user = auth.currentUser;
    if (!user) throw new Error("Authentication required to process large files.");

    try {
      const isDocx = fileInfo.name?.toLowerCase().endsWith(".docx") || fileInfo.name?.toLowerCase().endsWith(".doc") || fileInfo.mimeType?.includes("wordprocessingml");
      const fileKey = isDocx ? "document" : "pdf";
      const endpoint = isDocx ? "/api/extract/advanced/docx" : "/api/extract/advanced/pdf";

      const safeUri = await prepareFileForUpload(fileInfo.uri);

      const formData = new FormData();
      formData.append(fileKey, {
        uri: safeUri,
        name: fileInfo.name || (isDocx ? "document.docx" : "document.pdf"),
        type: fileInfo.mimeType || (isDocx ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf")
      } as any);

      if (fileInfo.jobId) {
        formData.append("job_id", fileInfo.jobId);
      }
      if (fileInfo.noteId) {
        formData.append("note_id", fileInfo.noteId);
      }

      let apiUrl = `${API_BASE_URL}${endpoint}`;

      const res = await fetch(apiUrl, {
        method: "POST",
        body: formData,
        // Let the browser/React Native automatically set the multipart boundary headers
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error("We encountered a server error while uploading. Please try again later.");
      }

      const result = await res.json();
      let extractedText = getMarkdownContent(result.text || "");

      if (extractedText && extractedText.length > 400_000) {
        extractedText = extractedText.substring(0, 400_000);
      }
      return { text: extractedText, pages: 1 };

    } catch (err: any) {
      throw new Error("We couldn't extract data from this file. Please ensure it is a valid document.");
    }
  } else {
    // Fallback if no valid URI is found, use base64 JSON
    if (!fileInfo.base64) throw new Error("No data could be extracted.");
    try {
      const res = await callApi<{ text: string; pages: number }>("/notes/extract-pdf", {
        pdfBase64: fileInfo.base64,
      });
      let extractedText = getMarkdownContent(res.text || "");
      if (extractedText && extractedText.length > 400_000) {
        extractedText = extractedText.substring(0, 400_000);
      }
      return { text: extractedText, pages: res.pages };
    } catch (err: any) {
      throw new Error("We couldn't extract data from this file. Please ensure it is a valid document.");
    }
  }
}

export async function notesExtractUrl(url: string, jobId?: string, noteId?: string): Promise<{ text: string; title?: string }> {
  try {
    const result = await notesExtractUrlAPI(url, jobId, noteId);
    return { text: getMarkdownContent(result.text || ""), title: result.pageTitle };
  } catch (err: any) {
    let msg = err.message || "We couldn't read the content from this URL. Please verify the link.";
    if (msg.length > 250) msg = msg.substring(0, 250) + "...";
    throw new Error(msg);
  }
}

export async function processNewspaper(fileUrl: string, provider: string): Promise<{ results: Array<{ title: string; tags: string[]; content: string }> }> {
  const data = await processNewspaperAPI(fileUrl, provider);
  if (data && Array.isArray(data.results)) {
    return {
      ...data,
      results: data.results.map((item: any) => ({
        ...item,
        content: getMarkdownContent(item.content || "")
      }))
    };
  }
  return data;
}

export async function notesGenerate(topic: string, subject?: string): Promise<{ text: string; title: string }> {
  try {
    const result = await notesGenerateAPI(topic, subject);
    return { text: getMarkdownContent(result.markdownContext || result.resultText || result.text || ""), title: result.title || topic };
  } catch (err: any) {
    let msg = err.message || "We couldn't generate notes from this document. Please try again.";
    if (msg.length > 250) msg = msg.substring(0, 250) + "...";
    throw new Error(msg);
  }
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
