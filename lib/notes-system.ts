import { db } from '@/lib/firebase';
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  updateDoc,
  increment,
} from 'firebase/firestore';

export interface TocItem {
  id: string;
  title: string;
  level: number;
}

export interface AdminNoteItem {
  id: string;
  title: string;
  subject: string;
  category?: string;
  badge?: string;
  description?: string;
  content?: string; // Rich blog markdown content
  readTimeMinutes?: number;
  keyTakeaways?: string[];
  tableOfContents?: TocItem[];
  pdfUrl: string;
  fileName: string;
  fileSizeBytes: number;
  storagePath?: string;
  status: 'published' | 'draft';
  viewCount?: number;
  createdAt: string;
  updatedAt: string;
  uploadedBy?: string;
}

export const NOTE_SUBJECTS = [
  'All Subjects',
  'Polity & Governance',
  'History & Culture',
  'Geography & Environment',
  'Economy & Development',
  'Science & Technology',
  'Current Affairs & Compendiums',
  'Ethics & Integrity',
  'General Studies',
] as const;

export type NoteSubject = typeof NOTE_SUBJECTS[number];

export const NOTE_BADGES = [
  'UPSC Prelims 2025',
  'Mains High-Yield',
  'Must Read Core',
  'Quick Revision Synopsis',
  'Monthly Compendium',
  'Standard Reference',
] as const;

/**
 * Cleans heading text by stripping HTML tags, decoding all common HTML entities (&nbsp;, &amp;, etc.),
 * removing leading markdown hashes (#), and trimming markdown formatting for clean, human-readable display.
 */
export function cleanHeadingTitle(text: string): string {
  if (!text) {return '';}
  return text
    // 1. Strip HTML tags
    .replace(/<[^>]+>/g, ' ')
    // 2. Decode numeric HTML character entities (decimal & hex)
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    // 3. Decode common named HTML entities
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&lsquo;|&rsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&ndash;/gi, '-')
    .replace(/&mdash;/gi, '—')
    .replace(/&hellip;/gi, '...')
    // 4. Strip leading markdown hashes (#, ##, ###)
    .replace(/^#+\s*/g, '')
    .replace(/#{1,6}\s*/g, '')
    // 5. Strip markdown formatting chars (*, _, ~, `)
    .replace(/[*_~`]/g, '')
    // 6. Normalize multiple whitespaces into a single space
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Generates a clean, URL-safe slug from a heading text or HTML fragment.
 * Strips HTML tags, decodes/normalizes HTML entities (&amp;, &nbsp;, etc.), and formats to lowercase hyphenated string.
 */
export function slugifyHeading(text: string): string {
  if (!text) {return '';}
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, ' ')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/#{1,6}\s*/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/**
 * Fetch notes from Firestore notes_system collection.
 * If publishedOnly is true, only returns notes with status === 'published'.
 */
export async function fetchNotes(publishedOnly = false): Promise<AdminNoteItem[]> {
  try {
    const notesRef = collection(db, 'notes_system');
    const q = publishedOnly
      ? query(notesRef, where('status', '==', 'published'))
      : notesRef;

    const snap = await getDocs(q);
    const items: AdminNoteItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      items.push({ ...data, id: d.id } as AdminNoteItem);
    });

    // In-memory sort by createdAt descending (requires zero Firestore composite indexes)
    return items.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return timeB - timeA;
    });
  } catch (err: any) {
    console.warn('Failed to fetch notes_system:', err);
    return [];
  }
}

/**
 * Increment view count when a student opens a note
 */
export async function incrementNoteView(noteId: string): Promise<void> {
  try {
    const noteRef = doc(db, 'notes_system', noteId);
    await updateDoc(noteRef, {
      viewCount: increment(1),
    });
  } catch (e) {
    // Non-fatal
  }
}

/**
 * Helper to format bytes to human readable string (KB, MB)
 */
export function formatBytes(bytes: number, decimals = 1): string {
  if (!bytes || bytes === 0) {return '0 B';}
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * Normalizes rich HTML or mixed Markdown content from Firestore/rich-text editors into pristine,
 * clean Markdown ready for react-native-markdown-display.
 *
 * Converts HTML headings, lists, bold/italics, quotes, paragraphs, and links into standard Markdown,
 * decodes all HTML entities, and strips residual wrapper tags (like <span style="..."> or <div>).
 */
export function normalizeNoteContent(content?: string): string {
  if (!content || typeof content !== 'string') {return '';}
  let res = content;

  // 1. Decode numeric & common named HTML entities
  res = res
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&lsquo;|&rsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&hellip;/gi, '...')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&nbsp;|&#160;/gi, ' ');

  // 2. Convert HTML Headings (stripping any nested formatting tags inside heading titles)
  res = res.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, c) => '\n# ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');
  res = res.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, c) => '\n## ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');
  res = res.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, c) => '\n### ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');
  res = res.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, (_, c) => '\n#### ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');
  res = res.replace(/<h5[^>]*>([\s\S]*?)<\/h5>/gi, (_, c) => '\n##### ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');
  res = res.replace(/<h6[^>]*>([\s\S]*?)<\/h6>/gi, (_, c) => '\n###### ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');

  // 3. Convert Blockquotes
  res = res.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, c) => {
    const cleanLines = c.replace(/<p[^>]*>/gi, '').replace(/<\/p>/gi, '\n').trim().split('\n');
    return '\n' + cleanLines.map((l: string) => '> ' + l.trim()).join('\n') + '\n\n';
  });
  res = res.replace(/<hr\s*\/?>/gi, '\n\n---\n\n');

  // 4. Convert Links and Images
  res = res.replace(/<a\s+[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => `[${text.replace(/<[^>]+>/g, '').trim()}](${href.trim()})`);
  res = res.replace(/<img\s+[^>]*src=["']([^"']*)["'][^>]*\/?>/gi, (_, src) => `![](${src.trim()})`);

  // 5. Convert Lists (ordered and unordered)
  res = res.replace(/<li[^>]*>\s*<(?:b|strong)>([\s\S]*?)<\/(?:b|strong)>\s*:?\s*([\s\S]*?)<\/li>/gi, (_, title, body) => '\n* **' + title.trim() + '**: ' + body.trim());
  res = res.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, item) => '\n* ' + item.trim());
  res = res.replace(/<\/?(?:ul|ol)[^>]*>/gi, '\n');

  // 6. Convert Inline Formatting
  res = res.replace(/<(?:b|strong)>([\s\S]*?)<\/(?:b|strong)>/gi, (_, text) => '**' + text + '**');
  res = res.replace(/<(?:i|em)>([\s\S]*?)<\/(?:i|em)>/gi, (_, text) => '*' + text + '*');
  res = res.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, text) => '`' + text + '`');
  res = res.replace(/<\/?mark[^>]*>/gi, '');

  // 7. Strip inline spans WITHOUT introducing rogue newlines
  res = res.replace(/<\/?span[^>]*>/gi, '');

  // 8. Convert Paragraphs & Line Breaks
  res = res.replace(/<\/p>/gi, '\n\n');
  res = res.replace(/<p[^>]*>/gi, '\n\n');
  res = res.replace(/<br\s*\/?>/gi, '\n');

  // 9. Remove Structural Container Tags
  res = res.replace(/<\/?(?:div|section|article|header|footer|nav|aside|main|figure|figcaption|table|thead|tbody|tr|td|th)[^>]*>/gi, '\n');

  // 10. Strip any remaining rogue HTML tags
  res = res.replace(/<[^>]+>/g, '');

  // 11. Normalize blockquote lines (ensure space after >)
  res = res.replace(/^>[ \t]*([^\s>])/gm, '> $1');

  // 12. Normalize whitespace & blank lines
  res = res.replace(/[ \t]+/g, ' ');
  res = res.replace(/\n[ \t]+/g, '\n');
  res = res.replace(/\n{3,}/g, '\n\n');

  return res.trim();
}

export const normalizeHtmlToMarkdown = normalizeNoteContent;

/**
 * Calculates estimated read time in minutes based on word count.
 */
export function calculateReadTime(text?: string): number {
  if (!text) {return 1;}
  const clean = normalizeNoteContent(text).replace(/<[^>]+>/g, ' ').replace(/[#*_~`]/g, '').trim();
  const wordCount = clean ? clean.split(/\s+/).length : 0;
  return Math.max(1, Math.ceil(wordCount / 200));
}

/**
 * Extracts headings from markdown or rich HTML to generate an interactive Table of Contents.
 */
export function extractTableOfContents(content?: string): TocItem[] {
  if (!content) {return [];}
  const normalized = normalizeNoteContent(content);
  const toc: TocItem[] = [];
  const seenIds = new Set<string>();
  let fallbackIndex = 1;

  const lines = normalized.split('\n');
  for (const line of lines) {
    const match = line.match(/^(#{1,3})\s+(.+)$/);
    if (match) {
      const level = match[1].length;
      const rawTitle = match[2];
      const cleanedTitle = cleanHeadingTitle(rawTitle);
      if (!cleanedTitle) {continue;}
      let baseId = slugifyHeading(cleanedTitle);
      if (!baseId) {baseId = `section-${fallbackIndex++}`;}
      let id = baseId;
      let count = 1;
      while (seenIds.has(id)) {
        id = `${baseId}-${count++}`;
      }
      seenIds.add(id);

      toc.push({ id, title: cleanedTitle, level });
    }
  }
  return toc;
}
