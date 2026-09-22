import { describe, it, expect } from '@jest/globals';
import {
    executeUploadWorkflow,
    pollJobWorkflow,
    validateFileSelection,
} from '../lib/upload-workflow';
import type {
    SelectedFileInfo,
    JobStatusResponse,
    DocumentStatusResponse,
    UploadDocumentResponse,
} from '../lib/upload-workflow';

describe('Document Upload Workflow & Polling', () => {

    // 1. File validation tests
    describe('File Validation', () => {
        it('accepts valid supported file extensions (PDF, DOCX, TXT, MD, Images)', () => {
            const validFiles = [
                { name: 'document.pdf', size: 1024 },
                { name: 'notes.docx', size: 2048 },
                { name: 'legacy.doc', size: 2048 },
                { name: 'readme.txt', size: 512 },
                { name: 'guide.md', size: 512 },
                { name: 'chart.png', size: 4096 },
                { name: 'photo.jpg', size: 4096 },
                { name: 'photo.jpeg', size: 4096 },
                { name: 'image.webp', size: 4096 },
            ];

            for (const file of validFiles) {
                const res = validateFileSelection(file);
                expect(res.valid).toBe(true);
            }
        });

        it('rejects unsupported file extensions', () => {
            const invalidFiles = [
                { name: 'script.exe', size: 1024 },
                { name: 'video.mp4', size: 1024 },
                { name: 'archive.zip', size: 1024 },
                { name: 'styles.css', size: 1024 },
            ];

            for (const file of invalidFiles) {
                const res = validateFileSelection(file);
                expect(res.valid).toBe(false);
                expect(res.error || '').toMatch(/Unsupported file type/);
            }
        });

        it('rejects 0-byte empty files', () => {
            const res = validateFileSelection({ name: 'empty.pdf', size: 0 });
            expect(res.valid).toBe(false);
            expect(res.error).toBe('File is empty (0 bytes).');
        });

        it('rejects files exceeding 100MB', () => {
            const res = validateFileSelection({ name: 'huge.pdf', size: 101 * 1024 * 1024 });
            expect(res.valid).toBe(false);
            expect(res.error || '').toMatch(/exceeds maximum allowed size/);
        });
    });

    // 2. Successful upload response handling
    describe('Successful Upload Response Handling', () => {
        it('correctly handles upload response with documentId and jobId', async () => {
            const testFile: SelectedFileInfo = {
                name: 'test_upsc.pdf',
                size: 2048,
                type: 'application/pdf',
                uri: 'file:///path/to/test_upsc.pdf',
            };

            let uploadCalled = false;
            const mockUploadFn = async (uri: string, name: string, type: string): Promise<UploadDocumentResponse> => {
                uploadCalled = true;
                expect(name).toBe(testFile.name);
                expect(type).toBe(testFile.type);
                return {
                    success: true,
                    documentId: 'doc-uuid-101',
                    jobId: 'job-uuid-202',
                };
            };

            const mockGetJobStatus = async (jobId: string): Promise<JobStatusResponse> => {
                return {
                    jobId,
                    type: 'DOCUMENT_EXTRACTION',
                    status: 'completed',
                    retryCount: 0,
                };
            };

            const mockGetDocStatus = async (docId: string): Promise<DocumentStatusResponse> => {
                return {
                    documentId: docId,
                    status: 'ready',
                    stage: 'ready',
                    chunks: 5,
                    pages: 2,
                };
            };

            const stateHistory: string[] = [];
            const result = await executeUploadWorkflow({
                file: testFile,
                uploadFn: mockUploadFn,
                getJobStatusFn: mockGetJobStatus,
                getDocumentStatusFn: mockGetDocStatus,
                delayFn: async () => {},
                onStateChange: (s) => stateHistory.push(s.stage),
            });

            expect(uploadCalled).toBe(true);
            expect(result.documentId).toBe('doc-uuid-101');
            expect(result.jobId).toBe('job-uuid-202');
            expect(result.stage).toBe('completed');
            expect(result.documentStatus).toBe('ready');
            expect(result.chunks).toBe(5);
            expect(result.pages).toBe(2);
            expect(stateHistory.includes('uploading')).toBe(true);
            expect(stateHistory.includes('queued')).toBe(true);
            expect(stateHistory.includes('completed')).toBe(true);
        });
    });

    // 3. Job polling queued -> running -> completed
    describe('Job Polling Progression', () => {
        it('progresses smoothly through queued -> running -> completed and retrieves document status', async () => {
            const stages: string[] = ['queued', 'running', 'completed'];
            let callCount = 0;

            const mockGetJobStatus = async (jobId: string): Promise<JobStatusResponse> => {
                const currentStatus = stages[Math.min(callCount, stages.length - 1)] as any;
                callCount++;
                return {
                    jobId,
                    type: 'DOCUMENT_EXTRACTION',
                    status: currentStatus,
                    retryCount: 0,
                };
            };

            let docStatusQueried = false;
            const mockGetDocStatus = async (docId: string): Promise<DocumentStatusResponse> => {
                docStatusQueried = true;
                return {
                    documentId: docId,
                    status: 'ready',
                    stage: 'ready',
                    chunks: 12,
                    pages: 3,
                };
            };

            const observedStages: string[] = [];
            const finalState = await pollJobWorkflow('job-poll-progress', 'doc-poll-progress', {
                intervalMs: 1,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
                getDocumentStatusFn: mockGetDocStatus,
                onStateChange: (s) => observedStages.push(s.stage),
            });

            expect(finalState.stage).toBe('completed');
            expect(finalState.documentStatus).toBe('ready');
            expect(finalState.chunks).toBe(12);
            expect(finalState.pages).toBe(3);
            expect(docStatusQueried).toBe(true);
            expect(observedStages.includes('queued')).toBe(true);
            expect(observedStages.includes('running')).toBe(true);
            expect(observedStages.includes('completed')).toBe(true);
        });
    });

    // 4. Job polling failed with error & diagnostic
    describe('Job Polling Failed Handling', () => {
        it('transitions to failed and surfaces error message and backend diagnostic', async () => {
            const mockGetJobStatus = async (jobId: string): Promise<JobStatusResponse> => {
                return {
                    jobId,
                    type: 'DOCUMENT_EXTRACTION',
                    status: 'failed',
                    retryCount: 3,
                    error: 'Corrupted DOCX archive (missing document.xml)',
                    diagnostic: { reason: 'invalid_zip_structure', code: 400 },
                };
            };

            let docStatusCalled = false;
            const mockGetDocStatus = async (): Promise<DocumentStatusResponse> => {
                docStatusCalled = true;
                return { documentId: 'doc-id', status: 'failed', stage: 'failed', chunks: 0, pages: 0 };
            };

            const finalState = await pollJobWorkflow('job-poll-fail', 'doc-poll-fail', {
                intervalMs: 1,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
                getDocumentStatusFn: mockGetDocStatus,
            });

            expect(finalState.stage).toBe('failed');
            expect(finalState.documentStatus).toBe('failed');
            expect(finalState.retryCount).toBe(3);
            expect(finalState.error).toBe('Corrupted DOCX archive (missing document.xml)');
            expect(finalState.diagnostic).toEqual({ reason: 'invalid_zip_structure', code: 400 });
            expect(docStatusCalled).toBe(false);
            expect(finalState.isPolling).toBe(false);
            expect(finalState.isProcessing).toBe(false);
        });
    });

    // 5. Polling stops after completed (does not keep polling)
    describe('Polling Termination After Completed', () => {
        it('stops polling immediately once job is completed', async () => {
            let polls = 0;
            const mockGetJobStatus = async (jobId: string): Promise<JobStatusResponse> => {
                polls++;
                return {
                    jobId,
                    type: 'DOCUMENT_EXTRACTION',
                    status: 'completed',
                    retryCount: 0,
                };
            };

            const mockGetDocStatus = async (docId: string): Promise<DocumentStatusResponse> => {
                return { documentId: docId, status: 'ready', stage: 'ready', chunks: 8, pages: 2 };
            };

            await pollJobWorkflow('job-poll-stop-comp', 'doc-poll-stop-comp', {
                intervalMs: 1,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
                getDocumentStatusFn: mockGetDocStatus,
            });

            // Exactly 1 poll was sufficient because status was 'completed'
            expect(polls).toBe(1);
        });
    });

    // 6. Polling stops after failed
    describe('Polling Termination After Failed', () => {
        it('stops polling immediately once job is failed', async () => {
            let polls = 0;
            const mockGetJobStatus = async (jobId: string): Promise<JobStatusResponse> => {
                polls++;
                return {
                    jobId,
                    type: 'DOCUMENT_EXTRACTION',
                    status: 'failed',
                    retryCount: 1,
                    error: 'Extraction syntax error',
                };
            };

            await pollJobWorkflow('job-poll-stop-fail', 'doc-poll-stop-fail', {
                intervalMs: 1,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
            });

            expect(polls).toBe(1);
        });
    });

    // 7. Duplicate polling loop prevention
    describe('Duplicate Polling Loop Prevention', () => {
        it('never creates multiple polling loops for the same job', async () => {
            let polls = 0;
            let resolveFirstPoll: () => void;
            const pollGate = new Promise<void>((r) => { resolveFirstPoll = r; });

            const mockGetJobStatus = async (jobId: string): Promise<JobStatusResponse> => {
                polls++;
                await pollGate;
                return {
                    jobId,
                    type: 'DOCUMENT_EXTRACTION',
                    status: 'completed',
                    retryCount: 0,
                };
            };

            const mockGetDocStatus = async (docId: string): Promise<DocumentStatusResponse> => {
                return { documentId: docId, status: 'ready', stage: 'ready', chunks: 1, pages: 1 };
            };

            // Trigger two simultaneous poll calls for the exact same jobId
            const poll1 = pollJobWorkflow('job-duplicate-test', 'doc-dup-1', {
                intervalMs: 1,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
                getDocumentStatusFn: mockGetDocStatus,
            });

            const poll2 = pollJobWorkflow('job-duplicate-test', 'doc-dup-1', {
                intervalMs: 1,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
                getDocumentStatusFn: mockGetDocStatus,
            });

            // Release the gate
            resolveFirstPoll!();

            const [res1, res2] = await Promise.all([poll1, poll2]);

            // Both callers get the exact same completed state
            expect(res1.stage).toBe('completed');
            expect(res2.stage).toBe('completed');
            // Exactly 1 polling loop executed!
            expect(polls).toBe(1);
        });
    });

    // 8. API / network error resilience
    describe('Network Error Handling', () => {
        it('recovers from transient network errors and continues polling', async () => {
            let attempts = 0;
            const mockGetJobStatus = async (jobId: string): Promise<JobStatusResponse> => {
                attempts++;
                if (attempts <= 2) {
                    throw new Error('Transient connection reset');
                }
                return {
                    jobId,
                    type: 'DOCUMENT_EXTRACTION',
                    status: 'completed',
                    retryCount: 0,
                };
            };

            const mockGetDocStatus = async (docId: string): Promise<DocumentStatusResponse> => {
                return { documentId: docId, status: 'ready', stage: 'ready', chunks: 3, pages: 1 };
            };

            const res = await pollJobWorkflow('job-transient-err', 'doc-transient-err', {
                intervalMs: 1,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
                getDocumentStatusFn: mockGetDocStatus,
            });

            expect(res.stage).toBe('completed');
            expect(attempts).toBe(3);
        });

        it('fails gracefully when network errors exceed consecutive threshold', async () => {
            const mockGetJobStatus = async (): Promise<JobStatusResponse> => {
                throw new Error('Failed to connect to host');
            };

            const res = await pollJobWorkflow('job-fatal-net', 'doc-fatal-net', {
                intervalMs: 1,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
            });

            expect(res.stage).toBe('failed');
            expect(res.error || '').toMatch(/Network error/);
            expect(res.isPolling).toBe(false);
        });
    });

    // 9. Abort / cancellation support
    describe('Cancellation Support', () => {
        it('stops polling immediately when AbortController aborts', async () => {
            const controller = new AbortController();

            const mockGetJobStatus = async (jobId: string): Promise<JobStatusResponse> => {
                controller.abort(); // Abort during loop
                return {
                    jobId,
                    type: 'DOCUMENT_EXTRACTION',
                    status: 'running',
                    retryCount: 0,
                };
            };

            const res = await pollJobWorkflow('job-abort-test', 'doc-abort-test', {
                intervalMs: 1,
                signal: controller.signal,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
            });

            expect(res.isPolling).toBe(false);
            expect(res.progressMessage).toBe('Polling cancelled.');
        });
    });
});
