import { db } from './firebase';
import {
  collection,
  addDoc,
  getDocs,
  doc,
  getDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';

export interface QuizOption {
  id: string; // 'A' | 'B' | 'C' | 'D'
  text: string;
}

export interface TestSeriesItem {
  id: string;
  userId: string;
  title: string;
  fileName: string;
  fileSize: number;
  fileHash?: string;
  language: 'English' | 'Hindi';
  totalQuestions: number;
  questions: any[];
  attemptsCount: number;
  bestScore?: number;
  bestAccuracy?: number;
  lastScore?: number;
  lastAccuracy?: number;
  lastAttemptedAt: any;
  createdAt: any;
}

export interface QuizResultPayload {
  userId: string;
  source?: string;
  topic?: string;
  testSeriesId?: string;
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  accuracy: number;
  subjectAnalytics?: Record<string, { attempted: number; correct: number; wrong: number }>;
  questions?: any[];
  answers?: any[];
  score?: number;
}

export function stripQuestionPrefix(text: string): string {
  if (!text) return '';
  return text
    .trim()
    .replace(/^(?:Question\s*(?:#|\d+|no\.?)*[:.\s-]*|Q\.?\s*\d+[:.\s-]*|\d+[:.)-]\s*)+/i, '')
    .trim();
}

export function normalizeCorrectOptionId(rawCorrect: any, options?: any[]): string {
  if (!rawCorrect && rawCorrect !== 0) return 'A';
  const str = String(rawCorrect).trim();

  // Direct single letter match
  if (/^[A-Za-z]$/.test(str)) {
    return str.toUpperCase();
  }

  // Match prefix or letter in parenthesis: e.g. "(A)", "Option A", "A.", "Ans: A", "[B]"
  const letterMatch = str.match(/(?:^|\b|\(|\[|Option\s*|Ans(?:\.|wer)?[:\s]*)([A-Da-d])(?:\)|\.|\b|\]|$)/i);
  if (letterMatch && letterMatch[1]) {
    return letterMatch[1].toUpperCase();
  }

  // If options array is provided, match against option id or text
  if (options && options.length > 0) {
    const trimmedLower = str.toLowerCase();
    const matchedOpt = options.find((o) =>
      (typeof o === 'object' && o !== null && (
        (o.id && String(o.id).trim().toLowerCase() === trimmedLower) ||
        (o.text && String(o.text).trim().toLowerCase() === trimmedLower)
      )) || (typeof o === 'string' && o.trim().toLowerCase() === trimmedLower)
    );
    if (matchedOpt && typeof matchedOpt === 'object' && matchedOpt.id) {
      return String(matchedOpt.id).toUpperCase().trim();
    }
  }

  const cleaned = str.replace(/[^A-Za-z]/g, '').toUpperCase();
  if (cleaned.length > 0 && ['A', 'B', 'C', 'D'].includes(cleaned[0])) {
    return cleaned[0];
  }

  return (str || 'A').toUpperCase().trim();
}

export function formatTestSeriesDate(timestamp: any): string {
  if (!timestamp) return 'Recently';
  const date = timestamp?.toDate
    ? timestamp.toDate()
    : timestamp?.seconds
    ? new Date(timestamp.seconds * 1000)
    : typeof timestamp === 'number'
    ? new Date(timestamp)
    : new Date(timestamp);
  if (isNaN(date.getTime())) return 'Recently';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Normalizes questions stored in either Web or Mobile format into standard Mobile QuizQuestion format
 */
export function convertSeriesQuestionsToQuizQuestions(rawQuestions: any[]): any[] {
  return (rawQuestions || []).slice(0, 100).map((q: any) => {
    let prompt = q.prompt || q.questionText || q.question || 'UPSC Question';
    prompt = stripQuestionPrefix(prompt);

    let mappedOptions: string[] = [];
    let correctIndex = 0;

    if (Array.isArray(q.options)) {
      if (q.options.length > 0 && typeof q.options[0] === 'object' && q.options[0] !== null) {
        // Web schema: [{ id: 'a', text: '...' }, ...]
        const sorted = [...q.options].sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')));
        mappedOptions = sorted.map((o: any) => o.text || String(o.id || ''));

        const targetId = normalizeCorrectOptionId(q.correctOptionId || q.correctAnswer || 'A', sorted);
        const foundIdx = sorted.findIndex((o: any) => String(o.id || '').toUpperCase().trim() === targetId);
        correctIndex = foundIdx !== -1 ? foundIdx : 0;
      } else {
        // Array of strings
        mappedOptions = q.options.map((o: any) => String(o));
        if (typeof q.correctIndex === 'number') {
          correctIndex = q.correctIndex;
        } else if (q.correctOptionId) {
          const char = String(q.correctOptionId).toUpperCase().trim()[0];
          if (char >= 'A' && char <= 'D') {
            correctIndex = char.charCodeAt(0) - 65;
          }
        }
      }
    }

    if (mappedOptions.length < 4) {
      while (mappedOptions.length < 4) {
        mappedOptions.push(`Option ${String.fromCharCode(65 + mappedOptions.length)}`);
      }
    }
    mappedOptions = mappedOptions.slice(0, 4);

    return {
      id: q.id || Math.random().toString(36).substring(7),
      prompt,
      options: mappedOptions,
      correctIndex: Math.max(0, Math.min(3, correctIndex)),
      explanation: q.explanation || 'Detailed UPSC syllabus analysis.',
      subject: q.subject || 'General Studies',
      topic: q.topic || 'UPSC Prelims',
    };
  });
}

/**
 * Saves or updates a test series PDF record in the user's private library.
 */
export const saveUserTestSeries = async (
  userId: string,
  seriesData: {
    title?: string;
    fileName: string;
    fileSize: number;
    fileHash?: string;
    language: 'English' | 'Hindi';
    totalQuestions: number;
    questions: any[];
  }
): Promise<string> => {
  try {
    const userSeriesCol = collection(db, 'users', userId, 'test_series');

    // Check if duplicate exists by fileHash
    let existingDocId: string | null = null;
    if (seriesData.fileHash) {
      const q = query(userSeriesCol, where('fileHash', '==', seriesData.fileHash));
      const snap = await getDocs(q);
      if (!snap.empty) {
        existingDocId = snap.docs[0].id;
      }
    }

    if (existingDocId) {
      const ref = doc(db, 'users', userId, 'test_series', existingDocId);
      await updateDoc(ref, {
        questions: seriesData.questions,
        totalQuestions: seriesData.totalQuestions,
        language: seriesData.language,
        lastAttemptedAt: serverTimestamp(),
      });
      return existingDocId;
    } else {
      const docRef = await addDoc(userSeriesCol, {
        userId,
        title: seriesData.title || seriesData.fileName.replace(/\.pdf$/i, '').replace(/[-_]/g, ' '),
        fileName: seriesData.fileName,
        fileSize: seriesData.fileSize,
        fileHash: seriesData.fileHash || '',
        language: seriesData.language,
        totalQuestions: seriesData.totalQuestions,
        questions: seriesData.questions,
        attemptsCount: 1,
        bestScore: 0,
        bestAccuracy: 0,
        lastScore: 0,
        lastAccuracy: 0,
        createdAt: serverTimestamp(),
        lastAttemptedAt: serverTimestamp(),
      });
      return docRef.id;
    }
  } catch (error) {
    console.error('Error saving user test series:', error);
    throw error;
  }
};

/**
 * Fetches all test series uploaded by the user, sorted by lastAttemptedAt descending.
 */
export const fetchUserTestSeries = async (userId: string): Promise<TestSeriesItem[]> => {
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'test_series'));
    const list: TestSeriesItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      list.push({
        id: d.id,
        userId: data.userId || userId,
        title: data.title || data.fileName || 'UPSC Test Series',
        fileName: data.fileName || 'Exam_Paper.pdf',
        fileSize: data.fileSize || 0,
        fileHash: data.fileHash || '',
        language: data.language || 'English',
        totalQuestions: data.totalQuestions || (data.questions?.length || 0),
        questions: data.questions || [],
        attemptsCount: data.attemptsCount || 1,
        bestScore: data.bestScore || 0,
        bestAccuracy: data.bestAccuracy || 0,
        lastScore: data.lastScore || 0,
        lastAccuracy: data.lastAccuracy || 0,
        lastAttemptedAt: data.lastAttemptedAt || data.createdAt,
        createdAt: data.createdAt,
      });
    });

    const getTimestampMs = (ts: any): number => {
      if (!ts) return 0;
      if (typeof ts === 'number') return ts > 1e11 ? ts : ts * 1000;
      if (typeof ts?.toDate === 'function') return ts.toDate().getTime();
      if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
      const parsed = new Date(ts).getTime();
      return isNaN(parsed) ? 0 : parsed;
    };

    // In-memory sort by lastAttemptedAt (descending)
    return list.sort((a, b) => {
      return getTimestampMs(b.lastAttemptedAt) - getTimestampMs(a.lastAttemptedAt);
    });
  } catch (error) {
    console.error('Error fetching user test series library:', error);
    return [];
  }
};

/**
 * Updates a test series after an attempt (increments attemptsCount, updates accuracy/score).
 */
export const updateTestSeriesStats = async (
  userId: string,
  seriesId: string,
  score: number,
  accuracy: number
) => {
  try {
    const ref = doc(db, 'users', userId, 'test_series', seriesId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;

    const data = snap.data();
    const currentAttempts = data.attemptsCount || 0;
    const currentBestAcc = data.bestAccuracy || 0;
    const currentBestScore = data.bestScore || 0;

    const newBestAcc = Math.max(currentBestAcc, accuracy);
    const newBestScore = Math.max(currentBestScore, score);

    await updateDoc(ref, {
      attemptsCount: currentAttempts + 1,
      lastScore: score,
      lastAccuracy: accuracy,
      bestScore: newBestScore,
      bestAccuracy: newBestAcc,
      lastAttemptedAt: serverTimestamp(),
    });
  } catch (error) {
    console.error('Error updating test series stats:', error);
  }
};

/**
 * Deletes a test series from the user's library.
 */
export const deleteUserTestSeries = async (userId: string, seriesId: string) => {
  try {
    await deleteDoc(doc(db, 'users', userId, 'test_series', seriesId));
  } catch (error) {
    console.error('Error deleting test series:', error);
    throw error;
  }
};
