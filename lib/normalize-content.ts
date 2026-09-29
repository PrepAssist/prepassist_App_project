/**
 * normalize-content.ts — Universal Mobile Markdown Normalization Engine
 *
 * Provides cross-platform (iOS and Android) sanitization and transformation
 * for PDF extraction, Cloud Vault notes, Current Affairs, X-Ray reading, and RAG notes.
 *
 * Eliminates rogue HTML tags (<li>, <b>, <div>, <p>), parses Python stringified dicts,
 * strips book front-matter (preface, index, etc.), repairs OCR hyphenations and stuttering,
 * and formats content into pristine Markdown ready for react-native-markdown-display.
 */

// Keys identifying book front-matter that must NEVER appear in study notes.
const FRONT_MATTER_KEYS = [
  'about the author', 'about author', 'preface', 'foreword', 'introduction to the book',
  'table of contents', 'contents', 'new chapters', 'new appendices',
  'changes in this edition', 'year-wise break-up', 'year wise break up',
  'year-wise breakup', 'acknowledgements', 'acknowledgment',
  'bibliography', 'index', 'appendix', 'appendices', 'new appendices and chapters',
  'publisher', 'copyright', 'isbn', 'edition', 'printed by', 'dedication',
  'preface to the', 'note to the', 'prologue', 'epilogue',
  'year-wise break', 'upsc marks', 'upsc questions', 'year-wise',
];

export function isFrontMatterKey(key: string): boolean {
  const k = key.toLowerCase().trim();
  return FRONT_MATTER_KEYS.some(fm => k.includes(fm));
}

export function parseObjectToMarkdown(val: any, depth = 1): string {
  if (!val) {return '';}
  if (typeof val === 'string') {return val;}

  if (Array.isArray(val)) {
    return val.map(item => {
      // Skip year/marks data rows (e.g. {Year: 1993, Marks: 89})
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const keys = Object.keys(item).map(k => k.toLowerCase());
        if (keys.every(k => ['year', 'marks', 'questions', 'no', 'number'].includes(k))) {
          return '';
        }
      }
      if (typeof item === 'string') {
        const cleanItem = item.replace(/^[-\*\u2022]\s*/, '').trim();
        return `- ${cleanItem}`;
      }
      return parseObjectToMarkdown(item, depth);
    }).filter(Boolean).join('\n');
  }

  if (typeof val === 'object') {
    const lines: string[] = [];
    // Smart heuristic for object with "title/heading" and "content/body"
    const keys = Object.keys(val).map(k => k.toLowerCase());
    if (
      keys.length <= 4 &&
      (keys.includes('title') || keys.includes('heading')) &&
      (keys.includes('content') || keys.includes('body') || keys.includes('description'))
    ) {
      const titleKey = Object.keys(val).find(k => k.toLowerCase() === 'title' || k.toLowerCase() === 'heading');
      const contentKey = Object.keys(val).find(k => k.toLowerCase() === 'content' || k.toLowerCase() === 'body' || k.toLowerCase() === 'description');
      if (titleKey && contentKey) {
        const title = val[titleKey];
        const content = parseObjectToMarkdown(val[contentKey], depth + 1);
        if (typeof title === 'string') {
          return `### ${title}\n\n${content}`;
        }
      }
    }

    for (const [key, value] of Object.entries(val)) {
      // HARD FILTER: skip any front-matter keys at any nesting level
      if (isFrontMatterKey(key)) {continue;}

      // Transparent pass-through for 'notes' / 'description' / 'markdown' / 'values' wrapper keys
      if (
        (key.toLowerCase() === 'notes' || key.toLowerCase() === 'description' || key.toLowerCase() === 'markdown' || key.toLowerCase() === 'values') &&
        (Array.isArray(value) || typeof value === 'string')
      ) {
        const rendered = parseObjectToMarkdown(value, depth);
        if (rendered.trim()) {lines.push(rendered);}
        continue;
      }

      if (key.includes('ALLOWED SUBJECTS')) {continue;}

      if (depth === 1) {
        // Top-level section: use ## heading
        const rendered = parseObjectToMarkdown(value, depth + 1);
        if (rendered.trim()) {lines.push(`## ${key}\n\n${rendered}`);}
      } else {
        // Nested keys: use inline bold bullet to prevent heading overcrowding
        if (typeof value === 'string' && value.trim()) {
          lines.push(`- **${key}:** ${value.trim()}`);
        } else if (Array.isArray(value)) {
          const rendered = parseObjectToMarkdown(value, depth + 1);
          if (rendered.trim()) {lines.push(`**${key}:**\n${rendered}`);}
        } else if (typeof value === 'object' && value !== null) {
          const rendered = parseObjectToMarkdown(value, depth + 1);
          if (rendered.trim()) {lines.push(`**${key}:**\n${rendered}`);}
        } else if (value !== null && value !== undefined) {
          lines.push(`- **${key}:** ${String(value)}`);
        }
      }
    }
    return lines.join('\n\n');
  }

  return String(val);
}

export function parsePythonDictFallback(raw: string): string {
  let clean = raw;
  clean = clean.replace(/\{'([^']+)'\s*:\s*/g, '### $1\n\n');
  clean = clean.replace(/,\s*'([^']+)'\s*:\s*/g, '\n\n### $1\n\n');
  clean = clean.replace(/["']\s*,\s*["']/g, '\n- ');
  clean = clean.replace(/[\{\}\[\]']/g, '');
  return clean.trim();
}

export function parsePythonLiteralToMarkdown(raw: string): string {
  if (!raw || typeof raw !== 'string') {return '';}
  let text = raw.trim();

  // Pattern 1: Plain python stringified list: ['- item 1', '- item 2']
  if (text.startsWith('[') && text.endsWith(']')) {
    const items: string[] = [];
    const strRegex = /(?:'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)")/g;
    let match;
    if (text.includes('{') && text.includes('}')) {
      return parsePythonDictFallback(text);
    }
    while ((match = strRegex.exec(text)) !== null) {
      const val = (match[1] !== undefined ? match[1] : match[2]).replace(/\\'/g, "'").replace(/\\"/g, '"');
      const cleanVal = val.replace(/^[-\*\u2022]\s*/, '').trim();
      if (cleanVal) {items.push(`- ${cleanVal}`);}
    }
    if (items.length > 0) {return items.join('\n');}
  }

  // Pattern 2: Python dictionary string: {'Header': 'Content' or ['Item'], ...}
  if (text.startsWith('{') && text.endsWith('}')) {
    const blocks: string[] = [];
    const pairRegex = /(?:'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)")\s*:\s*(?:'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)"|(\[[^\]]*\]|\{[^\}]*\}))/g;
    let match;
    while ((match = pairRegex.exec(text)) !== null) {
      const key = (match[1] !== undefined ? match[1] : match[2]).replace(/\\'/g, "'");
      const valStr = match[3] !== undefined ? match[3] : (match[4] !== undefined ? match[4] : match[5]);

      if (!valStr) {continue;}

      if (key.toLowerCase() !== 'notes' && key.toLowerCase() !== 'description') {
        blocks.push(`### ${key}\n`);
      }

      if (valStr.startsWith('[') && valStr.endsWith(']')) {
        const listItems: string[] = [];
        const itemRegex = /(?:'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)")/g;
        let itemMatch;
        while ((itemMatch = itemRegex.exec(valStr)) !== null) {
          const itemVal = (itemMatch[1] !== undefined ? itemMatch[1] : itemMatch[2]).replace(/\\'/g, "'");
          const cleanItem = itemVal.replace(/^[-\*\u2022]\s*/, '').trim();
          if (cleanItem) {listItems.push(`- ${cleanItem}`);}
        }
        blocks.push(listItems.join('\n'));
      } else if (valStr.startsWith('{') && valStr.endsWith('}')) {
        blocks.push(parsePythonLiteralToMarkdown(valStr));
      } else {
        const cleanVal = valStr.replace(/\\'/g, "'").replace(/\\"/g, '"').trim();
        blocks.push(cleanVal);
      }
    }

    if (blocks.length > 0) {return blocks.join('\n\n');}
  }

  return parsePythonDictFallback(text);
}

export function cleanPythonDictOrJsonToMarkdown(raw: string): string {
  if (!raw || typeof raw !== 'string') {return '';}
  let trimmed = raw.trim();

  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      let jsonParsable = trimmed;
      if (trimmed.includes("'")) {
        jsonParsable = trimmed
          .replace(/'/g, '"')
          .replace(/True/g, 'true')
          .replace(/False/g, 'false')
          .replace(/None/g, 'null');
      }
      const parsed = JSON.parse(jsonParsable);
      return parseObjectToMarkdown(parsed);
    } catch (e) {
      return parsePythonLiteralToMarkdown(trimmed);
    }
  }

  return raw;
}

export function cleanHtmlTagsToMarkdown(text: string): string {
  if (!text || typeof text !== 'string') {return '';}

  let res = text;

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

  // 2. Convert HTML Headings (stripping nested tags inside heading titles)
  res = res.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, c) => '\n# ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');
  res = res.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, c) => '\n## ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');
  res = res.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, c) => '\n### ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');
  res = res.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, (_, c) => '\n#### ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');
  res = res.replace(/<h5[^>]*>([\s\S]*?)<\/h5>/gi, (_, c) => '\n##### ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');
  res = res.replace(/<h6[^>]*>([\s\S]*?)<\/h6>/gi, (_, c) => '\n###### ' + c.replace(/<[^>]+>/g, '').trim() + '\n\n');

  // 3. Convert Blockquotes & Horizontal Rules
  res = res.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, c) => {
    const cleanLines = c.replace(/<p[^>]*>/gi, '').replace(/<\/p>/gi, '\n').trim().split('\n');
    return '\n' + cleanLines.map((l: string) => '> ' + l.trim()).join('\n') + '\n\n';
  });
  res = res.replace(/<hr\s*\/?>/gi, '\n\n---\n\n');

  // 4. Convert Links and Images
  res = res.replace(/<a\s+[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, t) => `[${t.replace(/<[^>]+>/g, '').trim()}](${href.trim()})`);
  res = res.replace(/<img\s+[^>]*src=["']([^"']*)["'][^>]*\/?>/gi, (_, src) => `![](${src.trim()})`);

  // 5. Convert Lists
  res = res.replace(/<li[^>]*>\s*<(?:b|strong)>([\s\S]*?)<\/(?:b|strong)>\s*:?\s*([\s\S]*?)<\/li>/gi, (_, title, body) => '\n* **' + title.trim() + '**: ' + body.trim());
  res = res.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, item) => '\n* ' + item.trim());
  res = res.replace(/<\/?(?:ul|ol)[^>]*>/gi, '\n');

  // 6. Convert Inline Formatting
  res = res.replace(/<(?:b|strong)>([\s\S]*?)<\/(?:b|strong)>/gi, (_, t) => '**' + t + '**');
  res = res.replace(/<(?:i|em)>([\s\S]*?)<\/(?:i|em)>/gi, (_, t) => '*' + t + '*');
  res = res.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, t) => '`' + t + '`');
  res = res.replace(/<\/?mark[^>]*>/gi, '');

  // 7. Strip inline spans WITHOUT inserting rogue newlines
  res = res.replace(/<\/?span[^>]*>/gi, '');

  // 8. Convert Paragraphs & Line Breaks
  res = res.replace(/<\/p>/gi, '\n\n');
  res = res.replace(/<p[^>]*>/gi, '\n\n');
  res = res.replace(/<br\s*\/?>/gi, '\n');

  // 9. Remove Structural Block Container Tags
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

/**
 * sanitizeXrayMarkdown — Engine standard cleaner
 * Cleans OCR hyphenations, converts rogue HTML tags to Markdown, prevents accidental code blocks from leading indentation,
 * cleans OCR stuttering, and ensures continuous reading flow.
 */
export function sanitizeXrayMarkdown(content: string): string {
  if (!content || typeof content !== 'string') {return '';}

  let md = content;

  // 1. Unescape literal \n, \t, \r sequences from double-escaped JSON/storage
  md = md.replace(/\\n/g, '\n').replace(/\\t/g, '  ').replace(/\\r/g, '');

  // 1b. Clean HTML tags (<li>, <b>, <ul>, <div>, etc.) into clean Markdown
  md = cleanHtmlTagsToMarkdown(md);

  // 2. Fix hyphenated line breaks from OCR/column layouts (e.g. "offi-\ncer" -> "officer")
  md = md.replace(/([a-zA-Z])-\s*\n\s*([a-zA-Z])/g, '$1$2');

  // 3. Strip LLM conversational preambles (e.g. "Here are the cleaned-up study notes...")
  md = md.replace(/^(?:(?:Here (?:is|are|have been)|Below (?:is|are)|Sure!?|Certainly!?)[^\n]*\n+)+/i, '');
  md = md.replace(/^---+\s*\n+/i, '');

  // 3b. Strip redundant top-level module/chapter duplicate banner if present
  md = md.replace(/^#\s*(?:MODULE|CHAPTER|PART)\s+\d+[^:\n]*[:\-]?\s*[^\n]*\n+/i, '');

  // 4. Strip accidental code blocks from leading 4+ spaces on non-list paragraphs, while preserving list indentation
  md = md.replace(/^[ \t]{4,}(?![-*•]|\d+[.)])/gm, '');

  // 5. Strip any rogue HTML <mark> tags or hallucinated headline markers
  md = md.replace(/<\/?mark[^>]*>/gi, '');
  md = md.replace(/^--#\s*/gm, '');

  // 6. Demote numbered micro-headings (e.g. ## 1.1 Title -> ### 1.1 Title) so they don't overpower body text
  md = md.replace(/^(#{1,2})\s+(\d+\.\d+\s+.*)/gm, (m, p1, p2) => `### ${p2}`);

  // 6b. Demote deep headers (####, #####) to clean ### subheadings
  md = md.replace(/^(#{4,})\s+/gm, '### ');

  // 7. Fix broken numbered list items (e.g. "1.\nText" -> "1. Text")
  md = md.replace(/^(\d+\.)\s*\n\s*/gm, '$1 ');

  // 8. Remove single word stuttering from OCR (e.g. "the the" -> "the")
  md = md.replace(/\b(\w+)\s+\1\b/gi, '$1');

  // 9. Paragraph continuity: preserve real paragraphs (\n\n) but merge single line-breaks
  // that don't belong to list items, headers, blockquotes, tables, or code fences into spaces
  const lines = md.split('\n');
  const normalizedLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const curr = lines[i];
    const trimmed = curr.trim();

    // Check if this line is a header, bullet list, numbered list, blockquote, table row, or code fence
    const isSpecial = /^#{1,6}\s|^[-*•]\s|^\d+[.)]\s|^>\s|^---|^\s*\||^\s*```/.test(trimmed);

    if (i > 0) {
      const prev = lines[i - 1];
      const prevTrimmed = prev.trim();
      const prevIsSpecial = /^#{1,6}\s|^[-*•]\s|^\d+[.)]\s|^>\s|^---|^\s*\||^\s*```/.test(prevTrimmed);

      // If neither previous nor current is empty, and neither is special, merge with space
      if (prevTrimmed && trimmed && !prevIsSpecial && !isSpecial) {
        normalizedLines[normalizedLines.length - 1] += ' ' + trimmed;
        continue;
      }
    }

    normalizedLines.push(curr);
  }

  return normalizedLines.join('\n').trim();
}

/**
 * Universal Mobile Markdown getter
 * Unescapes stored strings, unpacks python dictionaries/JSON, and normalizes
 * all HTML/OCR artifacts into pure, clean Markdown ready for react-native-markdown-display.
 */
export function getMarkdownContent(content: string): string {
  if (!content || typeof content !== 'string') {return '';}

  let md = content
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '  ')
    .replace(/\\r/g, '');

  md = cleanPythonDictOrJsonToMarkdown(md);
  return sanitizeXrayMarkdown(md);
}


/**
 * Intelligently cleans raw file names:
 * Strips extension, removes system tags ([Extracted], [Vault Data]),
 * converts hyphens/underscores/brackets to spaces, strips years (2025, 2026),
 * removes noise words (book, notes, pdf, document, scanned, converted, download, untitled),
 * corrects common typos (Lakshmikant -> Laxmikanth, Polit -> Polity), and Title-Cases.
 */
export function cleanRawFilenameToTitle(filename: string): string {
  if (!filename) {return 'Study Note';}
  let t = filename.replace(/\.[^/.]+$/, ''); // strip extension
  t = t.replace(/^\[(Extracted|Vault Data)\]\s*/i, '');
  t = t.replace(/[-_]+/g, ' ');
  t = t.replace(/[\(\)\[\]\{\}]/g, ' ');
  t = t.replace(/\b(19|20)\d{2}\b/g, ''); // strip years like 2026, 2025
  t = t.replace(/\b(book|notes|pdf|document|scanned|converted|download|untitled)\b/gi, '');
  t = t.replace(/\bLakshmikant\b/gi, 'Laxmikanth');
  t = t.replace(/\bPolit\b/gi, 'Polity');
  t = t.replace(/\s+/g, ' ').trim();
  return t.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.substring(1).toLowerCase()) || 'Study Note';
}

/**
 * Derives a high-impact, contextual note title from Markdown content:
 * 1. Analyzes top Markdown headings (# or ## or ###)
 * 2. Strips leading section markers (e.g. "Chapter 4: ", "Part IV: ", "1. ")
 * 3. Removes formatting (*, _, `)
 * 4. Checks character budget (5-90 chars)
 * 5. Appends subject context if missing (e.g. (Polity), (Economy), (History), (Geography))
 * 6. Falls back to bold title lines (**Heading**)
 * 7. Falls back to cleaned filename
 */
export function deriveAiNoteTitleFromContent(content: string, fallbackFilename?: string): string {
  if (!content) {return fallbackFilename ? cleanRawFilenameToTitle(fallbackFilename) : 'Study Note';}

  // Look for prominent Markdown headings (# or ## or ###)
  const headingMatches = content.match(/#{1,3}\s+([^\n#]+)/g);
  if (headingMatches && headingMatches.length > 0) {
    for (const h of headingMatches) {
      let title = h.replace(/^#{1,3}\s+/, '').trim();
      // Strip leading numbers or section identifiers (e.g. "1. ", "A. ", "Chapter 4: ")
      title = title.replace(/^(?:\d+[\.\)]\s*|[A-Z][\.\)]\s*|Chapter\s+\d+[:\-]?\s*|Part\s+[IVXLCDM]+[:\-]?\s*)/i, '').trim();
      // Strip Markdown bold or italics
      title = title.replace(/[\*_`]/g, '').trim();
      if (title.length >= 5 && title.length <= 90) {
        if (fallbackFilename) {
          const fn = fallbackFilename.toLowerCase();
          if ((fn.includes('lakshmikant') || fn.includes('polit')) && !title.toLowerCase().includes('polit')) {
            return `${title} (Polity)`;
          }
          if (fn.includes('economy') && !title.toLowerCase().includes('economy')) {
            return `${title} (Economy)`;
          }
          if (fn.includes('history') && !title.toLowerCase().includes('history')) {
            return `${title} (History)`;
          }
          if (fn.includes('geography') && !title.toLowerCase().includes('geography')) {
            return `${title} (Geography)`;
          }
        }
        return title;
      }
    }
  }

  // Secondary fallback: Look for bold title line
  const boldMatches = content.match(/\*\*([^*]{5,80})\*\*/g);
  if (boldMatches && boldMatches.length > 0) {
    let candidate = boldMatches[0].replace(/\*\*/g, '').replace(/[:\-]$/, '').trim();
    if (candidate.length >= 5 && candidate.length <= 80) {
      return candidate;
    }
  }

  return fallbackFilename ? cleanRawFilenameToTitle(fallbackFilename) : 'Study Note';
}

/**
 * Universal Note Title formatter for display across note cards, lists, and headers:
 * Resolves legacy [Extracted] / [Vault Data] tags, cleans underscores/symbols,
 * and formats "Title - Subject" into "Title (Subject)".
 */
export function formatNoteTitle(title: string): string {
  if (!title) {return 'Untitled';}

  let cleanTitle = title;
  let isSystemGenerated = false;

  if (cleanTitle.startsWith('[Extracted] ')) {
    cleanTitle = cleanTitle.replace('[Extracted] ', '');
    isSystemGenerated = true;
  }
  if (cleanTitle.startsWith('[Vault Data] ')) {
    cleanTitle = cleanTitle.replace('[Vault Data] ', '');
    isSystemGenerated = true;
  }

  if (cleanTitle.includes('_') || cleanTitle.includes('(') || cleanTitle.includes(')')) {
    isSystemGenerated = true;
  }

  if (isSystemGenerated) {
    let subject = '';
    if (cleanTitle.includes(' - ')) {
      const parts = cleanTitle.split(' - ');
      subject = parts[1] || '';
      cleanTitle = parts[0] || '';
    }
    cleanTitle = cleanRawFilenameToTitle(cleanTitle);
    if (subject) {
      const cleanSub = subject.replace(/[-_]/g, ' ').trim();
      if (!cleanTitle.toLowerCase().includes(cleanSub.toLowerCase())) {
        cleanTitle = `${cleanTitle} (${cleanSub})`;
      }
    }
  }

  return cleanTitle;
}


/**
 * Trims incomplete, cut-off, or dangling trailing sentences at the end of extracted text
 * caused by PDF page clipping or OCR bounds. Ensures the text terminates on a clean, complete sentence.
 */
export function trimIncompleteTrailingSentence(text: string): string {
  if (!text || typeof text !== 'string') return '';
  let trimmed = text.trim();
  if (!trimmed) return '';

  // 1. Preserve markdown headings, table rows, and code fence blocks at the end
  if (/(?:^|\n)#{1,6}\s+[^\n]+$/.test(trimmed) || /[|`]$/.test(trimmed)) {
    return trimmed;
  }

  // 2. If it already ends with valid terminal punctuation (or terminal punctuation + quotes/brackets)
  if (/[.!?]["'”’\)\]\}]*$/.test(trimmed)) {
    return trimmed;
  }

  // 3. Check if the last line is a list item (e.g. "- Point" or "1. Point")
  const lastLineMatch = trimmed.match(/(?:^|\n)([-*•]|\d+[.)])\s+([^\n]+)$/);
  if (lastLineMatch) {
    const listContent = lastLineMatch[2].trim();
    if (listContent && !/[.!?]$/.test(listContent)) {
      return trimmed + '.';
    }
    return trimmed;
  }

  // 4. Find the last terminal sentence boundary (. ! ?)
  const match = trimmed.match(/^([\s\S]*[.!?]["'”’\)\]\}]*)([\s\S]*)$/);
  if (match && match[1]) {
    const validBody = match[1].trim();
    const danglingTail = (match[2] || '').trim();

    // If we have a solid block of complete sentences before this dangling tail
    if (validBody.length >= 25 && danglingTail.length > 0) {
      // Don't trim if the dangling tail is a valid markdown structure (e.g., table or code)
      if (!danglingTail.startsWith('#') && !danglingTail.startsWith('|') && !danglingTail.startsWith('```')) {
        return validBody;
      }
    }
  }

  // 5. If it's a standalone single phrase/sentence that simply misses a period
  if (/^[a-zA-Z0-9]/.test(trimmed) && !/[.!?]$/.test(trimmed)) {
    return trimmed + '.';
  }

  return trimmed;
}
