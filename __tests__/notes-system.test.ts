import { describe, it, expect } from '@jest/globals';
import {
  extractTableOfContents,
  cleanHeadingTitle,
  slugifyHeading,
  calculateReadTime,
  formatBytes,
  normalizeNoteContent,
  NOTE_SUBJECTS,
  NOTE_BADGES,
} from '../lib/notes-system';

describe('Notes System - Helper Functions and Parity Tests', () => {
  it('should export all 9 standard NOTE_SUBJECTS matching Website', () => {
    expect(NOTE_SUBJECTS).toContain('All Subjects');
    expect(NOTE_SUBJECTS).toContain('Polity & Governance');
    expect(NOTE_SUBJECTS).toContain('History & Culture');
    expect(NOTE_SUBJECTS).toContain('Geography & Environment');
    expect(NOTE_SUBJECTS).toContain('Economy & Development');
    expect(NOTE_SUBJECTS).toContain('Science & Technology');
    expect(NOTE_SUBJECTS).toContain('Current Affairs & Compendiums');
    expect(NOTE_SUBJECTS).toContain('Ethics & Integrity');
    expect(NOTE_SUBJECTS).toContain('General Studies');
    expect(NOTE_SUBJECTS).toHaveLength(9);
  });

  it('should export all 6 standard NOTE_BADGES matching Website', () => {
    expect(NOTE_BADGES).toContain('UPSC Prelims 2025');
    expect(NOTE_BADGES).toContain('Mains High-Yield');
    expect(NOTE_BADGES).toContain('Must Read Core');
    expect(NOTE_BADGES).toContain('Quick Revision Synopsis');
    expect(NOTE_BADGES).toContain('Monthly Compendium');
    expect(NOTE_BADGES).toContain('Standard Reference');
    expect(NOTE_BADGES).toHaveLength(6);
  });

  it('should clean heading titles and decode HTML entities', () => {
    const raw = '### &nbsp;Article 280 &amp; Finance Commission&#39;s Role&nbsp;';
    const cleaned = cleanHeadingTitle(raw);
    expect(cleaned).toBe("Article 280 & Finance Commission's Role");
  });

  it('should slugify headings properly into URL-safe anchors', () => {
    const title = 'Finance Commission of India (Article 280)';
    const slug = slugifyHeading(title);
    expect(slug).toBe('finance-commission-of-india-article-280');
  });

  it('should extract Table of Contents accurately from markdown headings', () => {
    const markdown = `# Introduction to Indian Polity
This is a study note overview.

## Constitutional Framework & Preamble
Details on preamble.

### Key Salient Features
Feature details.

## Federal System & Emergency Provisions
Details on emergency powers.`;

    const toc = extractTableOfContents(markdown);
    expect(toc).toHaveLength(4);
    expect(toc[0]).toEqual({
      id: 'introduction-to-indian-polity',
      title: 'Introduction to Indian Polity',
      level: 1,
    });
    expect(toc[1]).toEqual({
      id: 'constitutional-framework-preamble',
      title: 'Constitutional Framework & Preamble',
      level: 2,
    });
    expect(toc[2]).toEqual({
      id: 'key-salient-features',
      title: 'Key Salient Features',
      level: 3,
    });
    expect(toc[3]).toEqual({
      id: 'federal-system-emergency-provisions',
      title: 'Federal System & Emergency Provisions',
      level: 2,
    });
  });

  it('should extract Table of Contents accurately from rich HTML headings', () => {
    const html = `<h2><strong>1. Introduction to Monetary Policy</strong></h2>
<p>Overview of RBI tools.</p>
<h3><span>Key Quantitative Instruments</span></h3>
<p>Repo, reverse repo, CRR and SLR details.</p>`;

    const toc = extractTableOfContents(html);
    expect(toc).toHaveLength(2);
    expect(toc[0]).toEqual({
      id: '1-introduction-to-monetary-policy',
      title: '1. Introduction to Monetary Policy',
      level: 2,
    });
    expect(toc[1]).toEqual({
      id: 'key-quantitative-instruments',
      title: 'Key Quantitative Instruments',
      level: 3,
    });
  });

  it('should normalize rich HTML to clean Markdown, stripping spans and converting tags', () => {
    const snippet = `<h2><strong>It connects points across your notes</strong></h2><p><span style="color: rgb(0, 0, 0); background-color: transparent;">The third capability is connection. Notes made at different times, on different topics, often sit in isolation, and the links between them go unnoticed.</span></p><p><span style="color: rgb(0, 0, 0); background-color: transparent;">By relating one part of your notes to another, and to the wider syllabus, the tool helps turn a collection of separate notes into a connected body of understanding.</span></p>`;

    const normalized = normalizeNoteContent(snippet);
    expect(normalized).not.toContain('<span');
    expect(normalized).not.toContain('</span>');
    expect(normalized).not.toContain('<p>');
    expect(normalized).not.toContain('</p>');
    expect(normalized).not.toContain('<h2>');
    expect(normalized).not.toContain('</h2>');
    expect(normalized).toContain('## It connects points across your notes');
    expect(normalized).toContain('The third capability is connection.');
    expect(normalized).toContain('By relating one part of your notes to another');
  });

  it('should calculate estimated read time in minutes', () => {
    expect(calculateReadTime('')).toBe(1);
    const shortText = 'Short note with twenty words to test reading time calculation logic accurately for students.';
    expect(calculateReadTime(shortText)).toBe(1);

    const longWords = new Array(500).fill('concept').join(' ');
    expect(calculateReadTime(longWords)).toBe(3); // 500 / 200 = 2.5 -> 3 min
  });

  it('should format bytes to human readable string', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1024 * 1024 * 2.5)).toBe('2.5 MB');
  });
});
