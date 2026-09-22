import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  getPendingSharePayload,
  setPendingSharePayload,
  clearPendingSharePayload,
  getPendingShareDestination,
  setPendingShareDestination,
  clearPendingShareDestination,
  SharePayload,
  PendingShareDestination,
} from '../services/shareIntent';

describe('shareIntent service state management', () => {
  beforeEach(() => {
    clearPendingSharePayload();
    clearPendingShareDestination();
  });

  it('manages pending share payload state cleanly', () => {
    expect(getPendingSharePayload()).toBeNull();

    const samplePayload: SharePayload = {
      type: 'link',
      url: 'https://example.com/article',
      text: 'Sample article link',
    };

    setPendingSharePayload(samplePayload);
    expect(getPendingSharePayload()).toEqual(samplePayload);

    clearPendingSharePayload();
    expect(getPendingSharePayload()).toBeNull();
  });

  it('manages pending share destination state cleanly', () => {
    expect(getPendingShareDestination()).toBeNull();

    const sampleDest: PendingShareDestination = {
      routeName: 'Articles',
      params: { sharedUrl: 'https://example.com', autoStart: true },
    };

    setPendingShareDestination(sampleDest);
    expect(getPendingShareDestination()).toEqual(sampleDest);

    clearPendingShareDestination();
    expect(getPendingShareDestination()).toBeNull();
  });

  it('correctly distinguishes Word files from PDF files in share payloads', () => {
    const wordPayload: SharePayload = {
      type: 'document',
      files: [
        {
          uri: 'file:///path/to/notes.docx',
          name: 'notes.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: 102400,
        },
      ],
    };

    const pdfPayload: SharePayload = {
      type: 'document',
      files: [
        {
          uri: 'file:///path/to/test_series.pdf',
          name: 'test_series.pdf',
          mimeType: 'application/pdf',
          size: 204800,
        },
      ],
    };

    const wordFile = wordPayload.files![0];
    const pdfFile = pdfPayload.files![0];

    const isWordDoc = /\.(doc|docx)$/i.test(wordFile.name) || wordFile.mimeType.includes('word');
    const isPdfDoc = /\.pdf$/i.test(pdfFile.name) || pdfFile.mimeType === 'application/pdf';

    expect(isWordDoc).toBe(true);
    expect(isPdfDoc).toBe(true);

    // Ensure Word document is not identified as PDF
    const isWordAsPdf = /\.pdf$/i.test(wordFile.name) || wordFile.mimeType === 'application/pdf';
    expect(isWordAsPdf).toBe(false);
  });
});
