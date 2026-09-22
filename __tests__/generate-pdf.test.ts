import { describe, it, expect } from '@jest/globals';
import {
  generateNotePdf,
  parseContentToBlocks,
  parseInlineTokens,
  sanitizeForPdf,
  base64ToUint8Array,
  cleanImageUrl,
} from '../lib/generate-pdf';
import { AdminNoteItem } from '../lib/notes-system';

describe('generateNotePdf & Mobile PDF Generator', () => {
  const sampleNote: AdminNoteItem = {
    id: 'test-note-1',
    title: 'Preamble and Fundamental Rights in the Indian Constitution',
    description: 'A comprehensive high-yield analytical compendium on Constitutional values and Article 21.',
    subject: 'Polity & Governance',
    content: '<h2>1. Core Tenets</h2><p>The Preamble is the soul of the Indian Constitution. For more details visit <a href="https://prepassist.in/notes/preamble">PrepAssist Preamble Notes</a>.</p><ul><li>Justice: Social, Economic, Political</li><li>Liberty: Thought, Expression, Belief</li></ul><blockquote>Article 21 guarantees Right to Life and Personal Liberty.</blockquote>',
    keyTakeaways: [
      'Preamble was amended only once by the 42nd Constitutional Amendment Act, 1976.',
      'Kesavananda Bharati case (1973) held that the Preamble is part of the Constitution.',
      'Basic Structure doctrine limits Parliament’s amending power under Article 368.',
    ],
    pdfUrl: 'https://example.com/source.pdf',
    fileName: 'source.pdf',
    fileSizeBytes: 102400,
    status: 'published',
    viewCount: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  it('generates a PDF file path successfully without throwing any native TurboModule errors', async () => {
    const filePath = await generateNotePdf(sampleNote);
    expect(filePath).toBeTruthy();
    expect(filePath).toContain('_PrepAssist.pdf');
  });

  it('handles notes without description or key takeaways', async () => {
    const minimalNote: AdminNoteItem = {
      id: 'test-note-2',
      title: 'Emergency Provisions',
      subject: 'Polity & Governance',
      pdfUrl: 'https://example.com/source.pdf',
      fileName: 'source.pdf',
      fileSizeBytes: 50000,
      status: 'published',
      viewCount: 10,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const filePath = await generateNotePdf(minimalNote);
    expect(filePath).toBeTruthy();
  });

  it('generates PDF with embedded figures, base64 images, and markdown images', async () => {
    // 1x1 transparent PNG data URI
    const transparentPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAZdEVYdFNvZnR3YXJlAEFkb2JlIEltYWdlUmVhZHlxyWU8AAAAElEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    const noteWithImages: AdminNoteItem = {
      id: 'test-note-img',
      title: 'Geological Structure & Plate Tectonics',
      subject: 'Geography & Environment',
      description: 'Detailed geographical analysis with tectonic plates and fault lines diagram.',
      content: `
        <h2>1. Continental Drift & Plate Boundaries</h2>
        <p>Plate boundaries are divided into convergent, divergent, and transform boundaries.</p>
        <figure>
          <img src="${transparentPng}" alt="Tectonic Plates Diagram" />
          <figcaption>Figure 1.1: Global distribution of major tectonic plates</figcaption>
        </figure>
        <p>Refer to the official study material on <a href="https://prepassist.in/notes/geography">PrepAssist Geography Portal</a>.</p>
        ![Mountain Formations](${transparentPng})
      `,
      keyTakeaways: [
        'Pacific Ring of Fire accounts for over 75% of the world’s active volcanoes.',
        'Himalayas are young fold mountains formed by collision of Indian and Eurasian plates.',
      ],
      pdfUrl: 'https://example.com/source.pdf',
      fileName: 'source.pdf',
      fileSizeBytes: 150000,
      status: 'published',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const filePath = await generateNotePdf(noteWithImages);
    expect(filePath).toBeTruthy();
    expect(filePath).toContain('_PrepAssist.pdf');
  });

  it('generates PDF with structured tables and multi-page continuous content stream', async () => {
    let longContent = '<h2>1. Detailed Comparative Matrix</h2>';
    longContent += `
      <table>
        <tr><th>Feature</th><th>Fundamental Rights</th><th>DPSP</th></tr>
        <tr><td>Nature</td><td>Justiciable in court</td><td>Non-justiciable directive principles</td></tr>
        <tr><td>Origin</td><td>USA Bill of Rights</td><td>Irish Constitution</td></tr>
      </table>
    `;

    for (let i = 1; i <= 20; i++) {
      longContent += `<h3>Section ${i}: Deep Dive Topic</h3><p>This is paragraph ${i} with in-depth analysis for UPSC Civil Services Examination. It discusses multidimensional aspects, policy implications, and constitutional frameworks. Link: <a href="https://prepassist.in/topic/${i}">Topic ${i} Deep Dive</a></p>`;
    }

    const longNote: AdminNoteItem = {
      id: 'test-note-long',
      title: 'Comprehensive UPSC Indian Polity Reference Guide',
      subject: 'Polity & Governance',
      description: 'Master manual covering all constitutional parts, schedules, and landmark judicial pronouncements.',
      content: longContent,
      keyTakeaways: [
        'Comprehensive comparative analysis of Fundamental Rights vs DPSP.',
        'Structured tabular breakdown for rapid revision.',
      ],
      pdfUrl: 'https://example.com/source.pdf',
      fileName: 'source.pdf',
      fileSizeBytes: 300000,
      status: 'published',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const filePath = await generateNotePdf(longNote);
    expect(filePath).toBeTruthy();
  });

  describe('parseContentToBlocks', () => {
    it('parses figures, images, headings, lists, and tables properly', () => {
      const html = `
        <h1>Title</h1>
        <h2>Subtitle</h2>
        <figure><img src="https://example.com/test.png" alt="Test Graphic" /><figcaption>Caption text</figcaption></figure>
        <p>Paragraph with text.</p>
        <ul><li>Bullet 1</li><li>Bullet 2</li></ul>
        <table><tr><td>Cell 1</td><td>Cell 2</td></tr></table>
      `;

      const blocks = parseContentToBlocks(html);
      expect(blocks.length).toBeGreaterThan(0);
      expect(blocks.some(b => b.type === 'h1')).toBe(true);
      expect(blocks.some(b => b.type === 'h2')).toBe(true);
      expect(blocks.some(b => b.type === 'image' && b.src === 'https://example.com/test.png')).toBe(true);
      expect(blocks.some(b => b.type === 'li')).toBe(true);
      expect(blocks.some(b => b.type === 'table')).toBe(true);
    });
  });

  describe('cleanImageUrl & parseContentToBlocks Image Handling', () => {
    it('cleans HTML-encoded ampersands and relative image URLs', () => {
      const rawUrl = 'https://firebasestorage.googleapis.com/v0/b/app/o/img.png?alt=media&amp;token=123-abc';
      const clean = cleanImageUrl(rawUrl);
      expect(clean).toBe('https://firebasestorage.googleapis.com/v0/b/app/o/img.png?alt=media&token=123-abc');

      expect(cleanImageUrl('/images/logo.png')).toBe('https://prepassist.in/images/logo.png');
      expect(cleanImageUrl('//cdn.example.com/photo.jpg')).toBe('https://cdn.example.com/photo.jpg');
    });

    it('extracts multiple images inside a single <p> tag with cleaned URLs', () => {
      const html = `
        <p><img src="https://example.com/img1.png?alt=media&amp;token=tok1"><img src="https://example.com/img2.png?alt=media&amp;token=tok2"></p>
        <p>Paragraph text.</p>
      `;

      const blocks = parseContentToBlocks(html);
      const imgBlocks = blocks.filter(b => b.type === 'image');
      expect(imgBlocks.length).toBe(2);
      expect(imgBlocks[0].src).toBe('https://example.com/img1.png?alt=media&token=tok1');
      expect(imgBlocks[1].src).toBe('https://example.com/img2.png?alt=media&token=tok2');
    });
  });

  describe('parseInlineTokens', () => {
    it('extracts HTML links, markdown links, and raw URLs', () => {
      const text = 'Read more at <a href="https://prepassist.in">PrepAssist</a> or [Google](https://google.com) or https://upsc.gov.in directly.';
      const tokens = parseInlineTokens(text);
      expect(tokens.length).toBeGreaterThan(1);
      expect(tokens.some(t => t.isLink && t.href === 'https://prepassist.in')).toBe(true);
      expect(tokens.some(t => t.isLink && t.href === 'https://google.com')).toBe(true);
      expect(tokens.some(t => t.isLink && t.href === 'https://upsc.gov.in')).toBe(true);
    });
  });

  describe('sanitizeForPdf & base64ToUint8Array', () => {
    it('sanitizes special characters for standard WinAnsi fonts', () => {
      const sanitized = sanitizeForPdf('“Special” ‘Quotes’ – and — dashes… and bullets •');
      expect(sanitized).toBe('"Special" \'Quotes\' - and - dashes... and bullets -');
    });

    it('decodes base64 string to Uint8Array', () => {
      const base64 = 'SGVsbG8gV29ybGQ='; // "Hello World"
      const bytes = base64ToUint8Array(base64);
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBe(11);
    });
  });
});
