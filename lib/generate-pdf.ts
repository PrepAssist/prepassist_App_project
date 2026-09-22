/**
 * PrepAssist Mobile PDF Generator
 * Pure TypeScript/JavaScript implementation using pdf-lib + react-native-fs.
 * Completely immune to TurboModule missing binary errors (no native module rebuild required).
 *
 * Mirrors the website's PrepAssistPdfTemplateSheet:
 *  - Standard A4 pages (595.28 x 841.89 pt)
 *  - Official PrepAssist Emblem + Dual-Tone Banner (Amber Left ╲ Cobalt Blue Right)
 *  - Center watermark with official emblem
 *  - Executive Synopsis & Syllabus Linkage Callout Box
 *  - High-Yield Key Takeaways Callout Card
 *  - Continuous content flow with headings, bullet lists, blockquotes, tables, and images
 *  - Embedded images & figures with proportional scaling and captions
 *  - Clickable hyperlinks (Cobalt Blue styling + PDF URI Link Annotations)
 *  - Running header on Page 2+
 *  - Running footer with "PAGE X OF Y" and interactive website link on every page
 *  - Calibrated geometry with zero footer overlap and zero void gaps
 */

import { PDFDocument, PDFPage, rgb, StandardFonts, PDFFont, PDFImage, PDFString } from 'pdf-lib';
import { Platform, NativeModules } from 'react-native';
import * as RNFS from 'react-native-fs';
import { AdminNoteItem } from './notes-system';
import { PREPASSIST_ICON_DATA } from './prepassist-icon-data';

const { ShareIntentModule } = NativeModules;

// ---------------------------------------------------------------------------
// Constants & Color Tokens
// ---------------------------------------------------------------------------

export const PAGE_WIDTH = 595.28;
export const PAGE_HEIGHT = 841.89;
export const MARGIN_X = 42;
export const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 511.28 pt

// Brand Colors
export const COLOR_AMBER = rgb(1.0, 0.55, 0.0); // #FF8C00 / #FF9900
export const COLOR_AMBER_DARK = rgb(0.60, 0.20, 0.07); // #9A3412
export const COLOR_AMBER_LIGHT = rgb(0.99, 0.96, 0.92); // Warm callout bg #FFFBF0
export const COLOR_AMBER_BORDER = rgb(0.99, 0.83, 0.45); // Warm border #FDE68A

export const COLOR_BLUE = rgb(0.0, 0.40, 1.0); // #0066FF Cobalt Blue
export const COLOR_BLUE_DARK = rgb(0.0, 0.33, 0.85); // #0055FF
export const COLOR_BLUE_LIGHT = rgb(0.93, 0.96, 1.0); // Light blue tint

export const COLOR_DARK_SLATE = rgb(0.06, 0.09, 0.16); // #0F172A
export const COLOR_SLATE = rgb(0.20, 0.25, 0.33); // #334155
export const COLOR_LIGHT_SLATE = rgb(0.39, 0.45, 0.55); // #64748B
export const COLOR_BORDER = rgb(0.89, 0.91, 0.94); // #E2E8F0
export const COLOR_MUTED_BG = rgb(0.97, 0.98, 0.99); // #F8FAFC
export const COLOR_WHITE = rgb(1.0, 1.0, 1.0);

// ---------------------------------------------------------------------------
// Helper: WinAnsi Sanitizer (prevents pdf-lib standard font encoding crashes)
// ---------------------------------------------------------------------------

export function sanitizeForPdf(str: string): string {
  if (!str) {return '';}
  return str
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u2726\u2727\u2605\u2606\u2731\u2732\u2744\u25C6\u25C7]/g, '*')
    .replace(/[\u2022\u25E6\u2043\u2219]/g, '-')
    .replace(/[^\x00-\x7F\xA0-\xFF]/g, '');
}

// ---------------------------------------------------------------------------
// Helper: Base64 to Uint8Array (Hermes / React Native safe)
// ---------------------------------------------------------------------------

export function base64ToUint8Array(base64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const cleanBase64 = base64.replace(/[^A-Za-z0-9+/]/g, '');
  const len = cleanBase64.length;
  const bufferLength = Math.floor((len * 3) / 4);
  const bytes = new Uint8Array(bufferLength);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const encoded1 = chars.indexOf(cleanBase64[i]);
    const encoded2 = chars.indexOf(cleanBase64[i + 1]);
    const encoded3 = i + 2 < len ? chars.indexOf(cleanBase64[i + 2]) : -1;
    const encoded4 = i + 3 < len ? chars.indexOf(cleanBase64[i + 3]) : -1;

    bytes[p++] = (encoded1 << 2) | (encoded2 >> 4);
    if (encoded3 !== -1) {bytes[p++] = ((encoded2 & 15) << 4) | (encoded3 >> 2);}
    if (encoded4 !== -1) {bytes[p++] = ((encoded3 & 3) << 6) | (encoded4 & 63);}
  }
  return bytes.subarray(0, p);
}

// ---------------------------------------------------------------------------
// Helper: PDF Link Annotation
// ---------------------------------------------------------------------------

export function addPdfLinkAnnotation(
  page: PDFPage,
  uri: string,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  if (!uri || width <= 0 || height <= 0) {return;}
  try {
    const context = page.doc.context;
    const linkAnnot = context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [x, y, x + width, y + height],
      Border: [0, 0, 0],
      A: {
        Type: 'Action',
        S: 'URI',
        URI: PDFString.of(uri.trim()),
      },
    });
    const linkRef = context.register(linkAnnot);
    page.node.addAnnot(linkRef);
  } catch (err) {
    console.warn('Failed to add PDF link annotation:', err);
  }
}

// ---------------------------------------------------------------------------
// Helper: Image URL Cleaner & Fetching
// ---------------------------------------------------------------------------

export function cleanImageUrl(url: string): string {
  if (!url) {return '';}
  let clean = url
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/&amp;/gi, '&')
    .replace(/&#38;/gi, '&')
    .replace(/&quot;/gi, '')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'");

  if (clean.startsWith('//')) {
    clean = 'https:' + clean;
  } else if (clean.startsWith('/') && !clean.startsWith('//')) {
    clean = 'https://prepassist.in' + clean;
  }
  return clean;
}

export async function fetchImageBytes(rawSrc: string): Promise<Uint8Array | null> {
  const src = cleanImageUrl(rawSrc);
  if (!src) {return null;}
  try {
    // 1. Base64 Data URI
    if (src.startsWith('data:image/')) {
      const base64Data = src.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      return base64ToUint8Array(base64Data);
    }

    // 2. Local file
    if (src.startsWith('file://')) {
      const localPath = src.replace('file://', '');
      const exists = await RNFS.exists(localPath);
      if (exists) {
        const base64 = await RNFS.readFile(localPath, 'base64');
        return base64ToUint8Array(base64);
      }
    }

    // 3. Remote URL
    if (src.startsWith('http://') || src.startsWith('https://')) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 15000) : null;

      try {
        const response = await fetch(src, {
          signal: controller ? controller.signal : undefined,
          headers: {
            Accept: 'image/png,image/jpeg,image/jpg,image/webp,image/*,*/*',
            'User-Agent': 'PrepAssist-Mobile/1.0',
          },
        });
        if (!response.ok) {
          console.warn(`Failed to fetch image HTTP ${response.status} from ${src}`);
          return null;
        }
        const arrayBuf = await response.arrayBuffer();
        return new Uint8Array(arrayBuf);
      } finally {
        if (timeoutId) {clearTimeout(timeoutId);}
      }
    }
  } catch (err) {
    console.warn('Failed to fetch image for PDF:', src, err);
  }
  return null;
}

export async function embedImageSafely(doc: PDFDocument, bytes: Uint8Array): Promise<PDFImage | null> {
  if (!bytes || bytes.length === 0) {return null;}
  try {
    // Check PNG magic bytes: 0x89, 0x50, 0x4E, 0x47
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) {
      return await doc.embedPng(bytes);
    }
    // Check JPEG magic bytes: 0xFF, 0xD8
    if (bytes[0] === 0xFF && bytes[1] === 0xD8) {
      return await doc.embedJpg(bytes);
    }
    // Try PNG first, then JPG
    try {
      return await doc.embedPng(bytes);
    } catch {
      return await doc.embedJpg(bytes);
    }
  } catch (err) {
    console.warn('Failed to embed image in PDF:', err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Text Wrapping & Line Measurement
// ---------------------------------------------------------------------------

export function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  if (!text) {return [];}
  const cleanText = sanitizeForPdf(text).replace(/[\r\n]+/g, ' ').trim();
  const words = cleanText.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const testWidth = font.widthOfTextAtSize(testLine, fontSize);

    if (testWidth <= maxWidth) {
      currentLine = testLine;
    } else {
      if (currentLine) {
        lines.push(currentLine);
      }
      currentLine = word;
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines;
}

// ---------------------------------------------------------------------------
// Inline Link Tokenizer & Formatted Line Wrapper
// ---------------------------------------------------------------------------

export interface InlineToken {
  text: string;
  isLink?: boolean;
  href?: string;
  isBold?: boolean;
  isItalic?: boolean;
}

export interface FormattedChunk extends InlineToken {
  width: number;
}

export function parseInlineTokens(rawText: string): InlineToken[] {
  if (!rawText) {return [];}
  const tokens: InlineToken[] = [];

  // Match HTML links <a href="...">...</a>, markdown links [text](url), bold (<b>, <strong>, **text**), italic (<i>, <em>, *text*), or raw URLs
  const regex = /(<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>|\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)|<b>([\s\S]*?)<\/b>|<strong>([\s\S]*?)<\/strong>|\*\*([^*]+)\*\*|<i>([\s\S]*?)<\/i>|<em>([\s\S]*?)<\/em>|\*([^*]+)\*|(https?:\/\/[^\s<>\)"]+))/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(rawText)) !== null) {
    if (match.index > lastIndex) {
      const plain = rawText.slice(lastIndex, match.index);
      if (plain) {
        tokens.push({ text: stripHtml(plain) });
      }
    }

    if (match[2] && match[3]) {
      // HTML <a href="url">text</a>
      tokens.push({
        text: stripHtml(match[3]),
        isLink: true,
        href: match[2],
      });
    } else if (match[4] && match[5]) {
      // Markdown [text](url)
      tokens.push({
        text: stripHtml(match[4]),
        isLink: true,
        href: match[5],
      });
    } else if (match[6] || match[7] || match[8]) {
      // Bold
      tokens.push({
        text: stripHtml(match[6] || match[7] || match[8]),
        isBold: true,
      });
    } else if (match[9] || match[10] || match[11]) {
      // Italic
      tokens.push({
        text: stripHtml(match[9] || match[10] || match[11]),
        isItalic: true,
      });
    } else if (match[12]) {
      // Raw URL
      tokens.push({
        text: match[12],
        isLink: true,
        href: match[12],
      });
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < rawText.length) {
    const remaining = rawText.slice(lastIndex);
    if (remaining) {
      tokens.push({ text: stripHtml(remaining) });
    }
  }

  return tokens.length > 0 ? tokens : [{ text: stripHtml(rawText) }];
}

export function wrapFormattedTokens(
  tokens: InlineToken[],
  fontSize: number,
  maxWidth: number,
  fonts: { bold: PDFFont; regular: PDFFont; oblique: PDFFont },
): FormattedChunk[][] {
  const lines: FormattedChunk[][] = [];
  let currentLine: FormattedChunk[] = [];
  let currentLineWidth = 0;

  for (const token of tokens) {
    const font = token.isBold ? fonts.bold : (token.isItalic ? fonts.oblique : (token.isLink ? fonts.bold : fonts.regular));
    const cleanText = sanitizeForPdf(token.text).replace(/[\r\n]+/g, ' ');
    const parts = cleanText.split(/(\s+)/);

    for (const part of parts) {
      if (!part) {continue;}
      const isSpace = /^\s+$/.test(part);
      const partWidth = font.widthOfTextAtSize(part, fontSize);

      if (currentLineWidth + partWidth <= maxWidth || currentLine.length === 0) {
        if (currentLine.length === 0 && isSpace) {continue;}
        currentLine.push({ ...token, text: part, width: partWidth });
        currentLineWidth += partWidth;
      } else {
        if (currentLine.length > 0) {
          lines.push(currentLine);
        }
        currentLine = [];
        currentLineWidth = 0;
        if (!isSpace) {
          currentLine.push({ ...token, text: part, width: partWidth });
          currentLineWidth = partWidth;
        }
      }
    }
  }

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  return lines;
}

// ---------------------------------------------------------------------------
// Content Block Types & HTML/Markdown Parser
// ---------------------------------------------------------------------------

export interface ContentBlock {
  type: 'h1' | 'h2' | 'h3' | 'h4' | 'p' | 'li' | 'blockquote' | 'image' | 'table' | 'spacer';
  text: string;
  src?: string;
  alt?: string;
  caption?: string;
  tableData?: string[][];
  isOrdered?: boolean;
  orderNumber?: number;
}

export function parseContentToBlocks(rawContent: string): ContentBlock[] {
  if (!rawContent || !rawContent.trim()) {return [];}

  // 1. Strip scripts & styles
  let content = rawContent
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const blocks: ContentBlock[] = [];

  // 2. Extract Figures, Images, Tables, and Block Tags
  const blockRegex = /(<figure[\s\S]*?<\/figure>|<table[\s\S]*?<\/table>|<(h[1-6]|p|ul|ol|li|blockquote|div|hr|pre)[\s\S]*?(?:<\/\2>|\/>)|<img\s+[^>]*\/?>)/gi;

  let match: RegExpExecArray | null;
  let lastIndex = 0;

  const pushMarkdownBlocks = (text: string) => {
    const lines = text.split(/\n\n+/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {continue;}

      // Markdown Image ![alt](url)
      const mdImgMatch = trimmed.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s\)]+|data:image\/[^\s\)]+|file:\/\/[^\s\)]+)\)/i);
      if (mdImgMatch) {
        blocks.push({
          type: 'image',
          text: mdImgMatch[1] || 'Document Graphic',
          src: cleanImageUrl(mdImgMatch[2]),
          alt: mdImgMatch[1] || 'Document Graphic',
          caption: mdImgMatch[1] || undefined,
        });
        continue;
      }

      // Markdown Table | col1 | col2 |
      if (trimmed.includes('|') && trimmed.split('\n').length >= 2) {
        const tableLines = trimmed.split('\n').filter(l => l.trim().startsWith('|') || l.trim().includes('|'));
        if (tableLines.length >= 2) {
          const rows = tableLines
            .filter(l => !/^\s*\|?\s*:?-+:?\s*(\|?\s*:?-+:?\s*)+\|?\s*$/.test(l))
            .map(l => l.split('|').map(c => stripHtml(c).trim()).filter((_, idx, arr) => (idx > 0 && idx < arr.length - 1) || arr.length <= 2));
          if (rows.length > 0) {
            blocks.push({
              type: 'table',
              text: '',
              tableData: rows,
            });
            continue;
          }
        }
      }

      if (trimmed.startsWith('#### ')) {
        blocks.push({ type: 'h4', text: stripHtml(trimmed.replace(/^####\s*/, '')) });
      } else if (trimmed.startsWith('### ')) {
        blocks.push({ type: 'h3', text: stripHtml(trimmed.replace(/^###\s*/, '')) });
      } else if (trimmed.startsWith('## ')) {
        blocks.push({ type: 'h2', text: stripHtml(trimmed.replace(/^##\s*/, '')) });
      } else if (trimmed.startsWith('# ')) {
        blocks.push({ type: 'h1', text: stripHtml(trimmed.replace(/^#\s*/, '')) });
      } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        blocks.push({ type: 'li', text: trimmed.replace(/^[-*]\s*/, '') });
      } else if (/^\d+\.\s+/.test(trimmed)) {
        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
        blocks.push({
          type: 'li',
          text: numMatch ? numMatch[2] : trimmed,
          isOrdered: true,
          orderNumber: numMatch ? parseInt(numMatch[1], 10) : 1,
        });
      } else if (trimmed.startsWith('> ')) {
        blocks.push({ type: 'blockquote', text: trimmed.replace(/^>\s*/, '') });
      } else {
        blocks.push({ type: 'p', text: trimmed });
      }
    }
  };

  while ((match = blockRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      const interstitial = content.slice(lastIndex, match.index);
      pushMarkdownBlocks(interstitial);
    }

    const tagFull = match[0];
    const tagName = (match[2] || (tagFull.startsWith('<figure') ? 'figure' : tagFull.startsWith('<img') ? 'img' : tagFull.startsWith('<table') ? 'table' : '')).toLowerCase();

    if (tagName === 'figure') {
      const imgSrcMatch = tagFull.match(/<img\s+[^>]*src=["']([^"']+)["'][^>]*>/i);
      const imgAltMatch = tagFull.match(/<img\s+[^>]*alt=["']([^"']*)["'][^>]*>/i);
      const captionMatch = tagFull.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i);

      if (imgSrcMatch && imgSrcMatch[1]) {
        blocks.push({
          type: 'image',
          text: imgAltMatch ? imgAltMatch[1] : 'Figure',
          src: cleanImageUrl(imgSrcMatch[1]),
          alt: imgAltMatch ? imgAltMatch[1] : '',
          caption: captionMatch ? stripHtml(captionMatch[1]) : (imgAltMatch ? imgAltMatch[1] : undefined),
        });
      }
    } else if (tagName === 'img') {
      const imgSrcMatch = tagFull.match(/src=["']([^"']+)["']/i);
      const imgAltMatch = tagFull.match(/alt=["']([^"']*)["']/i);
      const imgTitleMatch = tagFull.match(/title=["']([^"']*)["']/i);

      if (imgSrcMatch && imgSrcMatch[1]) {
        blocks.push({
          type: 'image',
          text: imgAltMatch ? imgAltMatch[1] : 'Document Image',
          src: cleanImageUrl(imgSrcMatch[1]),
          alt: imgAltMatch ? imgAltMatch[1] : '',
          caption: imgTitleMatch ? imgTitleMatch[1] : (imgAltMatch ? imgAltMatch[1] : undefined),
        });
      }
    } else if (tagName === 'table') {
      const rows: string[][] = [];
      const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      let trMatch: RegExpExecArray | null;
      while ((trMatch = trRegex.exec(tagFull)) !== null) {
        const rowCells: string[] = [];
        const cellRegex = /<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
        let cellMatch: RegExpExecArray | null;
        while ((cellMatch = cellRegex.exec(trMatch[1])) !== null) {
          rowCells.push(stripHtml(cellMatch[1]).trim());
        }
        if (rowCells.length > 0) {
          rows.push(rowCells);
        }
      }
      if (rows.length > 0) {
        blocks.push({
          type: 'table',
          text: '',
          tableData: rows,
        });
      }
    } else if (tagName === 'ul' || tagName === 'ol') {
      const isOrdered = tagName === 'ol';
      const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      let orderNum = 1;
      let foundLi = false;
      while ((liMatch = liRegex.exec(tagFull)) !== null) {
        foundLi = true;
        blocks.push({
          type: 'li',
          text: liMatch[1].trim(),
          isOrdered,
          orderNumber: isOrdered ? orderNum++ : undefined,
        });
      }
      if (!foundLi) {
        const clean = stripHtml(tagFull).trim();
        if (clean) {
          blocks.push({ type: 'p', text: clean });
        }
      }
    } else {
      // Extract all <img> tags inside this tag (<p>, <div>, etc.)
      const imgTagRegex = /<img\s+[^>]*src=["']([^"']+)["'][^>]*>/gi;
      let imgMatch: RegExpExecArray | null;
      const innerImages: ContentBlock[] = [];
      while ((imgMatch = imgTagRegex.exec(tagFull)) !== null) {
        const src = imgMatch[1];
        const altMatch = imgMatch[0].match(/alt=["']([^"']*)["']/i);
        const titleMatch = imgMatch[0].match(/title=["']([^"']*)["']/i);
        innerImages.push({
          type: 'image',
          text: altMatch ? altMatch[1] : 'Image',
          src: cleanImageUrl(src),
          alt: altMatch ? altMatch[1] : '',
          caption: titleMatch ? titleMatch[1] : (altMatch ? altMatch[1] : undefined),
        });
      }

      for (const imgBlk of innerImages) {
        blocks.push(imgBlk);
      }

      const textWithoutImgs = tagFull.replace(/<img\s+[^>]*\/?>/gi, '');
      const cleanText = stripHtml(textWithoutImgs).trim();

      if (cleanText) {
        if (tagName === 'h1') {
          blocks.push({ type: 'h1', text: cleanText });
        } else if (tagName === 'h2') {
          blocks.push({ type: 'h2', text: cleanText });
        } else if (tagName === 'h3') {
          blocks.push({ type: 'h3', text: cleanText });
        } else if (tagName === 'h4' || tagName === 'h5' || tagName === 'h6') {
          blocks.push({ type: 'h4', text: cleanText });
        } else if (tagName === 'li') {
          blocks.push({ type: 'li', text: textWithoutImgs.replace(/<\/?li[^>]*>/gi, '') });
        } else if (tagName === 'blockquote') {
          blocks.push({ type: 'blockquote', text: textWithoutImgs.replace(/<\/?blockquote[^>]*>/gi, '') });
        } else {
          blocks.push({ type: 'p', text: textWithoutImgs.replace(/<\/?p[^>]*>/gi, '') });
        }
      }
    }

    lastIndex = match.index + tagFull.length;
  }

  if (lastIndex < content.length) {
    pushMarkdownBlocks(content.slice(lastIndex));
  }

  return blocks;
}

export function stripHtml(html: string): string {
  if (!html) {return '';}
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// PDF Drawing Functions
// ---------------------------------------------------------------------------

export function drawPageHeader(
  page: PDFPage,
  fontBold: PDFFont,
  iconImage: PDFImage,
  badge?: string,
) {
  const headerHeight = 56;
  const headerY = PAGE_HEIGHT - headerHeight;

  // Layer 1: Cobalt Blue full-width background
  page.drawRectangle({
    x: 0,
    y: headerY,
    width: PAGE_WIDTH,
    height: headerHeight,
    color: COLOR_BLUE,
  });

  // Layer 2: Amber left wing ~50% with authentic diagonal clip
  page.drawSvgPath(
    `M 0 ${PAGE_HEIGHT} L 295 ${PAGE_HEIGHT} L 275 ${headerY} L 0 ${headerY} Z`,
    { color: COLOR_AMBER }
  );

  // Layer 3: White emblem container box
  page.drawRectangle({
    x: MARGIN_X,
    y: headerY + 9,
    width: 38,
    height: 38,
    color: COLOR_WHITE,
  });

  // PrepAssist Emblem logo
  page.drawImage(iconImage, {
    x: MARGIN_X + 4,
    y: headerY + 13,
    width: 30,
    height: 30,
  });

  // Brand title
  page.drawText('PrepAssist', {
    x: MARGIN_X + 48,
    y: headerY + 28,
    size: 17,
    font: fontBold,
    color: COLOR_DARK_SLATE,
  });

  // Tagline
  page.drawText('AI MENTOR FOR YOUR PREPARATION', {
    x: MARGIN_X + 48,
    y: headerY + 16,
    size: 6.5,
    font: fontBold,
    color: COLOR_SLATE,
  });

  // Right Side: Official Badge if present
  if (badge && badge.trim()) {
    const cleanBadge = `* ${sanitizeForPdf(badge.trim()).toUpperCase()}`;
    const badgeWidth = fontBold.widthOfTextAtSize(cleanBadge, 8.5);
    page.drawText(cleanBadge, {
      x: PAGE_WIDTH - MARGIN_X - badgeWidth,
      y: headerY + 24,
      size: 8.5,
      font: fontBold,
      color: COLOR_WHITE,
    });
  }
}

export function drawWatermark(page: PDFPage, iconImage: PDFImage) {
  const size = 320;
  page.drawImage(iconImage, {
    x: (PAGE_WIDTH - size) / 2,
    y: (PAGE_HEIGHT - size) / 2,
    width: size,
    height: size,
    opacity: 0.07,
  });
}

export function drawFooter(
  page: PDFPage,
  fontBold: PDFFont,
  fontRegular: PDFFont,
  iconImage: PDFImage,
  pageNumber: number,
  totalPages: number,
) {
  const footerHeight = 44;
  const footerY = 0;

  // Background
  page.drawRectangle({
    x: 0,
    y: footerY,
    width: PAGE_WIDTH,
    height: footerHeight,
    color: COLOR_MUTED_BG,
  });

  // Top border
  page.drawRectangle({
    x: 0,
    y: footerHeight - 1,
    width: PAGE_WIDTH,
    height: 1,
    color: COLOR_BORDER,
  });

  // Left: Brand
  page.drawRectangle({
    x: MARGIN_X,
    y: 11,
    width: 22,
    height: 22,
    color: COLOR_WHITE,
  });

  page.drawImage(iconImage, {
    x: MARGIN_X + 3,
    y: 14,
    width: 16,
    height: 16,
  });

  page.drawText('PrepAssist Intelligence Systems', {
    x: MARGIN_X + 28,
    y: 22,
    size: 8,
    font: fontBold,
    color: COLOR_DARK_SLATE,
  });

  page.drawText('Academic Research & Civil Services Directorate', {
    x: MARGIN_X + 28,
    y: 12,
    size: 6.5,
    font: fontRegular,
    color: COLOR_LIGHT_SLATE,
  });

  // Center: Page Indicator Pill
  const pillText = `PAGE ${pageNumber} OF ${totalPages}`;
  const pillWidth = fontBold.widthOfTextAtSize(pillText, 7.5) + 16;
  const pillX = (PAGE_WIDTH - pillWidth) / 2;

  page.drawRectangle({
    x: pillX,
    y: 14,
    width: pillWidth,
    height: 16,
    color: COLOR_BORDER,
  });

  page.drawText(pillText, {
    x: pillX + 8,
    y: 18,
    size: 7.5,
    font: fontBold,
    color: COLOR_DARK_SLATE,
  });

  // Right: Interactive Website Link
  const webX = PAGE_WIDTH - MARGIN_X - 90;
  const webText = 'www.prepassist.in';
  const webWidth = fontBold.widthOfTextAtSize(webText, 8);

  page.drawText(webText, {
    x: webX,
    y: 22,
    size: 8,
    font: fontBold,
    color: COLOR_BLUE_DARK,
  });

  // Add clickable hyperlink annotation for website link
  addPdfLinkAnnotation(page, 'https://www.prepassist.in', webX, 18, webWidth + 4, 14);

  page.drawText('Verified Digital Edition', {
    x: webX,
    y: 12,
    size: 6.5,
    font: fontRegular,
    color: COLOR_LIGHT_SLATE,
  });

  // Bottom 3pt accent bar
  page.drawRectangle({
    x: 0,
    y: 0,
    width: PAGE_WIDTH,
    height: 3,
    color: COLOR_BLUE,
  });
  page.drawRectangle({
    x: 0,
    y: 0,
    width: 295,
    height: 3,
    color: COLOR_AMBER,
  });
}

// ---------------------------------------------------------------------------
// Main Note PDF Generation
// ---------------------------------------------------------------------------

export async function generateNotePdf(note: AdminNoteItem): Promise<string | null> {
  try {
    const doc = await PDFDocument.create();

    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
    const fontOblique = await doc.embedFont(StandardFonts.HelveticaOblique);
    const fonts = { bold: fontBold, regular: fontRegular, oblique: fontOblique };

    // Decode & Embed Official Emblem
    const cleanBase64 = PREPASSIST_ICON_DATA.replace(/^data:image\/png;base64,/, '');
    const iconBytes = base64ToUint8Array(cleanBase64);
    const iconImage = await doc.embedPng(iconBytes);

    const pages: PDFPage[] = [];

    const createNewPage = (_isFirstPage: boolean): { page: PDFPage; startY: number } => {
      const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      pages.push(page);

      drawWatermark(page, iconImage);
      drawPageHeader(page, fontBold, iconImage, note.badge);

      return { page, startY: PAGE_HEIGHT - 56 - 24 };
    };

    let { page: currentPage, startY: currentY } = createNewPage(true);
    const bottomLimit = 58; // Safe 14pt breathing room above the 44pt footer

    const ensureSpace = (neededHeight: number) => {
      if (currentY - neededHeight < bottomLimit) {
        const next = createNewPage(false);
        currentPage = next.page;
        currentY = next.startY;
      }
    };

    // =========================================================================
    // PAGE 1: Subject Tag, Title, Divider, Synopsis & Takeaways
    // =========================================================================

    // Subject & Standards Row
    const subject = sanitizeForPdf((note.subject || 'GENERAL STUDIES').toUpperCase());
    currentPage.drawText(subject, {
      x: MARGIN_X,
      y: currentY,
      size: 9,
      font: fontBold,
      color: COLOR_AMBER,
    });

    currentPage.drawText('UPSC PRELIMS & MAINS STANDARD', {
      x: MARGIN_X + fontBold.widthOfTextAtSize(subject, 9) + 14,
      y: currentY,
      size: 9,
      font: fontBold,
      color: COLOR_BLUE_DARK,
    });

    currentY -= 18;

    // Document Title
    const titleLines = wrapText(note.title || 'Untitled Note', fontBold, 17, CONTENT_WIDTH);
    for (const tLine of titleLines) {
      currentPage.drawText(tLine, {
        x: MARGIN_X,
        y: currentY,
        size: 17,
        font: fontBold,
        color: COLOR_DARK_SLATE,
      });
      currentY -= 22;
    }

    currentY -= 6;

    // Title Divider Line
    currentPage.drawRectangle({
      x: MARGIN_X,
      y: currentY,
      width: CONTENT_WIDTH,
      height: 1.5,
      color: COLOR_DARK_SLATE,
    });

    currentY -= 16;

    // Executive Synopsis Callout Box (Warm Amber Container)
    if (note.description && note.description.trim()) {
      const synopsisLines = wrapText(note.description.trim(), fontRegular, 9.5, CONTENT_WIDTH - 24);
      const synopsisHeight = 24 + synopsisLines.length * 13 + 8;

      ensureSpace(synopsisHeight);

      // Background Box
      currentPage.drawRectangle({
        x: MARGIN_X,
        y: currentY - synopsisHeight,
        width: CONTENT_WIDTH,
        height: synopsisHeight,
        color: COLOR_AMBER_LIGHT,
      });

      // Left Accent Border
      currentPage.drawRectangle({
        x: MARGIN_X,
        y: currentY - synopsisHeight,
        width: 3.5,
        height: synopsisHeight,
        color: COLOR_AMBER,
      });

      // Header Tag
      currentPage.drawText('* EXECUTIVE SYNOPSIS & SYLLABUS LINKAGE', {
        x: MARGIN_X + 12,
        y: currentY - 14,
        size: 8,
        font: fontBold,
        color: COLOR_AMBER_DARK,
      });

      // Synopsis Lines
      let synY = currentY - 28;
      for (const sLine of synopsisLines) {
        currentPage.drawText(sLine, {
          x: MARGIN_X + 12,
          y: synY,
          size: 9.5,
          font: fontRegular,
          color: COLOR_SLATE,
        });
        synY -= 13;
      }

      currentY -= synopsisHeight + 14;
    }

    // High-Yield Key Takeaways Callout Card
    if (note.keyTakeaways && note.keyTakeaways.length > 0) {
      const takeawaysList = note.keyTakeaways.filter(Boolean);
      if (takeawaysList.length > 0) {
        let totalTakeawayLines = 0;
        const wrappedTakeaways: string[][] = [];
        for (const point of takeawaysList) {
          const lines = wrapText(point, fontRegular, 9, CONTENT_WIDTH - 36);
          wrappedTakeaways.push(lines);
          totalTakeawayLines += lines.length;
        }

        const takeawaysHeight = 26 + totalTakeawayLines * 12.5 + takeawaysList.length * 6 + 6;

        ensureSpace(takeawaysHeight);

        // Card Box
        currentPage.drawRectangle({
          x: MARGIN_X,
          y: currentY - takeawaysHeight,
          width: CONTENT_WIDTH,
          height: takeawaysHeight,
          color: COLOR_MUTED_BG,
        });

        // Top & Bottom Border
        currentPage.drawRectangle({
          x: MARGIN_X,
          y: currentY - takeawaysHeight,
          width: CONTENT_WIDTH,
          height: 1,
          color: COLOR_AMBER_BORDER,
        });
        currentPage.drawRectangle({
          x: MARGIN_X,
          y: currentY,
          width: CONTENT_WIDTH,
          height: 1,
          color: COLOR_AMBER_BORDER,
        });

        // Header
        currentPage.drawText('* PREPASSIST HIGH-YIELD KEY TAKEAWAYS (UPSC FOCUS)', {
          x: MARGIN_X + 12,
          y: currentY - 15,
          size: 8,
          font: fontBold,
          color: COLOR_AMBER_DARK,
        });

        let ptY = currentY - 28;
        for (let idx = 0; idx < wrappedTakeaways.length; idx++) {
          const pLines = wrappedTakeaways[idx];

          // Number badge
          currentPage.drawRectangle({
            x: MARGIN_X + 10,
            y: ptY - 8,
            width: 14,
            height: 14,
            color: COLOR_AMBER,
          });

          currentPage.drawText(String(idx + 1), {
            x: MARGIN_X + 14.5,
            y: ptY - 4.5,
            size: 7.5,
            font: fontBold,
            color: COLOR_DARK_SLATE,
          });

          for (let lIdx = 0; lIdx < pLines.length; lIdx++) {
            currentPage.drawText(pLines[lIdx], {
              x: MARGIN_X + 30,
              y: ptY - lIdx * 12.5,
              size: 9,
              font: fontRegular,
              color: COLOR_DARK_SLATE,
            });
          }

          ptY -= pLines.length * 12.5 + 6;
        }

        currentY -= takeawaysHeight + 16;
      }
    }

    // =========================================================================
    // Content Stream (Continuous Flow: Headings, Paragraphs, Images, Lists, Tables)
    // =========================================================================

    let blocks = parseContentToBlocks(
      note.content || `<h2>${note.title}</h2><p>${note.description || 'Comprehensive UPSC study notes.'}</p>`
    );

    // Deduplicate leading blocks if they repeat the document title or synopsis description
    while (blocks.length > 0) {
      if (blocks[0].type === 'image' || blocks[0].type === 'table') {
        break;
      }
      const firstBlockClean = sanitizeForPdf(blocks[0].text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const docTitleClean = sanitizeForPdf(note.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const descClean = sanitizeForPdf(note.description || '').toLowerCase().replace(/[^a-z0-9]/g, '');

      const isTitleRepeat = (blocks[0].type === 'h1' || blocks[0].type === 'h2' || blocks[0].type === 'h3') &&
        (firstBlockClean === docTitleClean || (docTitleClean.length > 5 && firstBlockClean.includes(docTitleClean)));

      const isDescRepeat = descClean.length > 5 && (
        firstBlockClean === descClean ||
        firstBlockClean === `overview${descClean}` ||
        firstBlockClean === `synopsis${descClean}` ||
        (blocks[0].type === 'p' && firstBlockClean.startsWith(descClean.substring(0, 30)))
      );

      if (isTitleRepeat || isDescRepeat) {
        blocks = blocks.slice(1);
      } else {
        break;
      }
    }

    for (const block of blocks) {
      if (block.type === 'h1') {
        const lines = wrapText(block.text, fontBold, 14, CONTENT_WIDTH);
        ensureSpace(lines.length * 18 + 14);
        currentY -= 6;
        for (const line of lines) {
          currentPage.drawText(line, {
            x: MARGIN_X,
            y: currentY,
            size: 14,
            font: fontBold,
            color: COLOR_DARK_SLATE,
          });
          currentY -= 18;
        }
        currentY -= 6;
      } else if (block.type === 'h2') {
        const lines = wrapText(block.text, fontBold, 12, CONTENT_WIDTH - 8);
        ensureSpace(lines.length * 16 + 14);
        currentY -= 6;

        // Subtle amber accent bar before H2
        const h2Height = lines.length * 16;
        currentPage.drawRectangle({
          x: MARGIN_X,
          y: currentY - h2Height + 12,
          width: 3,
          height: h2Height,
          color: COLOR_AMBER,
        });

        for (const line of lines) {
          currentPage.drawText(line, {
            x: MARGIN_X + 8,
            y: currentY,
            size: 12,
            font: fontBold,
            color: COLOR_DARK_SLATE,
          });
          currentY -= 16;
        }
        currentY -= 4;
      } else if (block.type === 'h3' || block.type === 'h4') {
        const isH3 = block.type === 'h3';
        const fontSize = isH3 ? 10.5 : 9.5;
        const lineHeight = isH3 ? 14 : 13;
        const lines = wrapText(block.text, fontBold, fontSize, CONTENT_WIDTH);
        ensureSpace(lines.length * lineHeight + 8);
        for (const line of lines) {
          currentPage.drawText(line, {
            x: MARGIN_X,
            y: currentY,
            size: fontSize,
            font: fontBold,
            color: COLOR_SLATE,
          });
          currentY -= lineHeight;
        }
        currentY -= 4;
      } else if (block.type === 'image' && block.src) {
        // Embedded Image & Figure Block
        try {
          const imgBytes = await fetchImageBytes(block.src);
          if (imgBytes) {
            const embeddedImg = await embedImageSafely(doc, imgBytes);
            if (embeddedImg) {
              const origW = embeddedImg.width;
              const origH = embeddedImg.height;
              const aspectRatio = origW / origH;

              // Proportional scaling: max width CONTENT_WIDTH (511pt), max height 190pt
              let displayW = Math.min(CONTENT_WIDTH, origW);
              let displayH = displayW / aspectRatio;

              if (displayH > 190) {
                displayH = 190;
                displayW = displayH * aspectRatio;
              }
              if (displayW > CONTENT_WIDTH) {
                displayW = CONTENT_WIDTH;
                displayH = displayW / aspectRatio;
              }

              const hasCaption = Boolean(block.caption && block.caption.trim());
              const captionLines = hasCaption ? wrapText(block.caption!.trim(), fontOblique, 8.5, CONTENT_WIDTH - 20) : [];
              const captionHeight = hasCaption ? captionLines.length * 11 + 6 : 0;
              const totalImgHeight = displayH + captionHeight + 12;

              ensureSpace(totalImgHeight);

              const imgX = MARGIN_X + (CONTENT_WIDTH - displayW) / 2;
              const imgY = currentY - displayH;

              // Draw image
              currentPage.drawImage(embeddedImg, {
                x: imgX,
                y: imgY,
                width: displayW,
                height: displayH,
              });

              // Draw caption if present
              if (hasCaption) {
                let capY = imgY - 10;
                for (const cLine of captionLines) {
                  const capWidth = fontOblique.widthOfTextAtSize(cLine, 8.5);
                  currentPage.drawText(cLine, {
                    x: MARGIN_X + (CONTENT_WIDTH - capWidth) / 2,
                    y: capY,
                    size: 8.5,
                    font: fontOblique,
                    color: COLOR_LIGHT_SLATE,
                  });
                  capY -= 11;
                }
              }

              currentY -= totalImgHeight + 4;
              continue;
            }
          }
        } catch (imgErr) {
          console.warn('Could not draw image in PDF, falling back to label:', imgErr);
        }

        // Graceful fallback if image fetch/embed failed
        if (block.caption || block.alt) {
          const fallbackText = `[Figure: ${block.caption || block.alt}]`;
          const lines = wrapText(fallbackText, fontOblique, 9, CONTENT_WIDTH - 20);
          ensureSpace(lines.length * 13 + 12);
          currentPage.drawRectangle({
            x: MARGIN_X,
            y: currentY - lines.length * 13 - 6,
            width: CONTENT_WIDTH,
            height: lines.length * 13 + 8,
            color: COLOR_MUTED_BG,
          });
          let fbY = currentY - 4;
          for (const line of lines) {
            currentPage.drawText(line, {
              x: MARGIN_X + 10,
              y: fbY,
              size: 9,
              font: fontOblique,
              color: COLOR_LIGHT_SLATE,
            });
            fbY -= 13;
          }
          currentY -= lines.length * 13 + 12;
        }
      } else if (block.type === 'table' && block.tableData && block.tableData.length > 0) {
        // Structured UPSC Study Table
        const rows = block.tableData;
        const numCols = Math.max(...rows.map(r => r.length), 1);
        const colWidth = CONTENT_WIDTH / numCols;
        const cellPadding = 6;
        const fontSize = 8.5;
        const lineHeight = 11;

        for (let rIdx = 0; rIdx < rows.length; rIdx++) {
          const row = rows[rIdx];
          const isHeader = rIdx === 0;
          const font = isHeader ? fontBold : fontRegular;
          const textColor = isHeader ? COLOR_DARK_SLATE : COLOR_SLATE;

          // Wrap cells and determine row height
          const cellLinesList: string[][] = [];
          let maxCellLines = 1;
          for (let cIdx = 0; cIdx < numCols; cIdx++) {
            const cellText = row[cIdx] || '';
            const cLines = wrapText(cellText, font, fontSize, colWidth - cellPadding * 2);
            cellLinesList.push(cLines.length > 0 ? cLines : ['']);
            if (cLines.length > maxCellLines) {
              maxCellLines = cLines.length;
            }
          }

          const rowHeight = maxCellLines * lineHeight + cellPadding * 2;
          ensureSpace(rowHeight + 2);

          // Row background
          if (isHeader) {
            currentPage.drawRectangle({
              x: MARGIN_X,
              y: currentY - rowHeight,
              width: CONTENT_WIDTH,
              height: rowHeight,
              color: COLOR_MUTED_BG,
            });
          } else if (rIdx % 2 === 1) {
            currentPage.drawRectangle({
              x: MARGIN_X,
              y: currentY - rowHeight,
              width: CONTENT_WIDTH,
              height: rowHeight,
              color: rgb(0.99, 0.99, 1.0),
            });
          }

          // Row borders
          currentPage.drawRectangle({
            x: MARGIN_X,
            y: currentY - rowHeight,
            width: CONTENT_WIDTH,
            height: 1,
            color: COLOR_BORDER,
          });

          // Draw cells
          for (let cIdx = 0; cIdx < numCols; cIdx++) {
            const cLines = cellLinesList[cIdx];
            const cellX = MARGIN_X + cIdx * colWidth + cellPadding;
            let cellY = currentY - cellPadding - fontSize;

            for (const cLine of cLines) {
              currentPage.drawText(cLine, {
                x: cellX,
                y: cellY,
                size: fontSize,
                font: font,
                color: textColor,
              });
              cellY -= lineHeight;
            }

            // Cell vertical divider
            if (cIdx > 0) {
              currentPage.drawRectangle({
                x: MARGIN_X + cIdx * colWidth,
                y: currentY - rowHeight,
                width: 1,
                height: rowHeight,
                color: COLOR_BORDER,
              });
            }
          }

          currentY -= rowHeight;
        }
        currentY -= 8;
      } else if (block.type === 'li') {
        const tokens = parseInlineTokens(block.text);
        const formattedLines = wrapFormattedTokens(tokens, 9.5, CONTENT_WIDTH - 22, fonts);
        ensureSpace(formattedLines.length * 13.5 + 4);

        // Bullet / Number prefix
        if (block.isOrdered) {
          const numLabel = `${block.orderNumber || 1}.`;
          currentPage.drawText(numLabel, {
            x: MARGIN_X + 2,
            y: currentY,
            size: 9,
            font: fontBold,
            color: COLOR_AMBER,
          });
        } else {
          currentPage.drawText('-', {
            x: MARGIN_X + 4,
            y: currentY,
            size: 9.5,
            font: fontBold,
            color: COLOR_AMBER,
          });
        }

        // Draw formatted lines with link detection and exact chunk bounding boxes
        for (const line of formattedLines) {
          let chunkX = MARGIN_X + 18;

          for (const chunk of line) {
            const isLink = Boolean(chunk.isLink && chunk.href);
            const font = chunk.isBold ? fontBold : (chunk.isItalic ? fontOblique : (isLink ? fontBold : fontRegular));
            const color = isLink ? COLOR_BLUE : COLOR_DARK_SLATE;

            currentPage.drawText(chunk.text, {
              x: chunkX,
              y: currentY,
              size: 9.5,
              font: font,
              color: color,
            });

            if (isLink && chunk.href) {
              // Clickable link annotation at exact bounding box
              addPdfLinkAnnotation(currentPage, chunk.href, chunkX, currentY - 2, chunk.width, 12);
              // Underline
              currentPage.drawRectangle({
                x: chunkX,
                y: currentY - 1.5,
                width: chunk.width,
                height: 0.6,
                color: COLOR_BLUE,
              });
            }

            chunkX += chunk.width;
          }
          currentY -= 13.5;
        }
        currentY -= 3;
      } else if (block.type === 'blockquote') {
        const cleanBq = stripHtml(block.text);
        const lines = wrapText(cleanBq, fontOblique, 9.5, CONTENT_WIDTH - 24);
        const bqHeight = lines.length * 13.5 + 10;
        ensureSpace(bqHeight);

        currentPage.drawRectangle({
          x: MARGIN_X,
          y: currentY - bqHeight + 6,
          width: CONTENT_WIDTH,
          height: bqHeight,
          color: COLOR_AMBER_LIGHT,
        });

        currentPage.drawRectangle({
          x: MARGIN_X,
          y: currentY - bqHeight + 6,
          width: 3,
          height: bqHeight,
          color: COLOR_AMBER,
        });

        let bqY = currentY - 4;
        for (const line of lines) {
          currentPage.drawText(line, {
            x: MARGIN_X + 12,
            y: bqY,
            size: 9.5,
            font: fontOblique,
            color: COLOR_SLATE,
          });
          bqY -= 13.5;
        }
        currentY -= bqHeight + 4;
      } else {
        // Standard Paragraph with Full Inline Formatting & Link Annotations
        const tokens = parseInlineTokens(block.text);
        const formattedLines = wrapFormattedTokens(tokens, 9.5, CONTENT_WIDTH, fonts);

        for (const line of formattedLines) {
          ensureSpace(14);
          let chunkX = MARGIN_X;

          for (const chunk of line) {
            const isLink = Boolean(chunk.isLink && chunk.href);
            const font = chunk.isBold ? fontBold : (chunk.isItalic ? fontOblique : (isLink ? fontBold : fontRegular));
            const color = isLink ? COLOR_BLUE : COLOR_DARK_SLATE;

            currentPage.drawText(chunk.text, {
              x: chunkX,
              y: currentY,
              size: 9.5,
              font: font,
              color: color,
            });

            if (isLink && chunk.href) {
              // Clickable link annotation at exact bounding box
              addPdfLinkAnnotation(currentPage, chunk.href, chunkX, currentY - 2, chunk.width, 12);
              // Underline
              currentPage.drawRectangle({
                x: chunkX,
                y: currentY - 1.5,
                width: chunk.width,
                height: 0.6,
                color: COLOR_BLUE,
              });
            }

            chunkX += chunk.width;
          }
          currentY -= 13.5;
        }
        currentY -= 5;
      }
    }

    // =========================================================================
    // Draw Footers on All Generated Pages
    // =========================================================================

    const totalPages = pages.length;
    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      drawFooter(pages[pIdx], fontBold, fontRegular, iconImage, pIdx + 1, totalPages);
    }

    // =========================================================================
    // Save to Disk via react-native-fs (Android Downloads & App Directories)
    // =========================================================================

    const pdfBase64 = await doc.saveAsBase64();

    const safeTitle = (note.title || 'PrepAssist_Study_Note')
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .replace(/_+/g, '_')
      .substring(0, 60);

    const fileName = `${safeTitle}_PrepAssist.pdf`;
    let savedFilePath = '';

    // 1. On Android: Use Native MediaStore.Downloads bridge for guaranteed public Downloads saving
    if (Platform.OS === 'android' && ShareIntentModule?.savePdfToDownloads) {
      try {
        const result = await ShareIntentModule.savePdfToDownloads(pdfBase64, fileName);
        if (result?.path || result?.uri) {
          savedFilePath = result.path || result.uri;
          console.log('PDF saved to Android MediaStore Downloads:', savedFilePath);
        }
      } catch (nativeErr) {
        console.warn('Native savePdfToDownloads error, falling back:', nativeErr);
      }
    }

    // 2. Also save to app's Document/Caches directory
    const dirPath = RNFS.DocumentDirectoryPath || RNFS.CachesDirectoryPath;
    const localFilePath = `${dirPath}/${fileName}`;
    try {
      await RNFS.writeFile(localFilePath, pdfBase64, 'base64');
      if (!savedFilePath) {
        savedFilePath = localFilePath;
      }
    } catch (fsErr) {
      console.warn('RNFS writeFile error:', fsErr);
    }

    // 3. Ensure a copy in Caches directory for fast access
    try {
      const cachePath = `${RNFS.CachesDirectoryPath}/${fileName}`;
      if (localFilePath !== cachePath) {
        await RNFS.writeFile(cachePath, pdfBase64, 'base64');
      }
    } catch {
      // Non-fatal
    }

    return savedFilePath || localFilePath;
  } catch (err) {
    console.error('PrepAssist PDF generation failed:', err);
    return null;
  }
}
