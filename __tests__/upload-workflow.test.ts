import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
    executeUploadWorkflow,
    pollJobWorkflow,
    validateFileSelection,
    INITIAL_WORKFLOW_STATE
} from '../lib/upload-workflow.ts';
import type {
    SelectedFileInfo,
    JobStatusResponse,
    DocumentStatusResponse,
    UploadDocumentResponse
} from '../lib/upload-workflow.ts';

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
                assert.strictEqual(res.valid, true, `Expected ${file.name} to be valid`);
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
                assert.strictEqual(res.valid, false);
                assert.match(res.error || '', /Unsupported file type/);
            }
        });

        it('rejects 0-byte empty files', () => {
            const res = validateFileSelection({ name: 'empty.pdf', size: 0 });
            assert.strictEqual(res.valid, false);
            assert.strictEqual(res.error, 'File is empty (0 bytes).');
        });

        it('rejects files exceeding 100MB', () => {
            const res = validateFileSelection({ name: 'huge.pdf', size: 101 * 1024 * 1024 });
            assert.strictEqual(res.valid, false);
            assert.match(res.error || '', /exceeds maximum allowed size/);
        });
    });

    // 2. Successful upload response handling
    describe('Successful Upload Response Handling', () => {
        it('correctly handles upload response with documentId and jobId', async () => {
            const testFile: SelectedFileInfo = {
                name: 'test_upsc.pdf',
                size: 2048,
                type: 'application/pdf',
                uri: 'file:///path/to/test_upsc.pdf'
            };

            let uploadCalled = false;
            const mockUploadFn = async (uri: string, name: string, type: string): Promise<UploadDocumentResponse> => {
                uploadCalled = true;
                assert.strictEqual(name, testFile.name);
                assert.strictEqual(type, testFile.type);
                return {
                    success: true,
                    documentId: 'doc-uuid-101',
                    jobId: 'job-uuid-202'
                };
            };

            const mockGetJobStatus = async (jobId: string): Promise<JobStatusResponse> => {
                return {
                    jobId,
                    type: 'DOCUMENT_EXTRACTION',
                    status: 'completed',
                    retryCount: 0
                };
            };

            const mockGetDocStatus = async (docId: string): Promise<DocumentStatusResponse> => {
                return {
                    documentId: docId,
                    status: 'ready',
                    stage: 'ready',
                    chunks: 5,
                    pages: 2
                };
            };

            const stateHistory: string[] = [];
            const result = await executeUploadWorkflow({
                file: testFile,
                uploadFn: mockUploadFn,
                getJobStatusFn: mockGetJobStatus,
                getDocumentStatusFn: mockGetDocStatus,
                delayFn: async () => {},
                onStateChange: (s) => stateHistory.push(s.stage)
            });

            assert.strictEqual(uploadCalled, true);
            assert.strictEqual(result.documentId, 'doc-uuid-101');
            assert.strictEqual(result.jobId, 'job-uuid-202');
            assert.strictEqual(result.stage, 'completed');
            assert.strictEqual(result.documentStatus, 'ready');
            assert.strictEqual(result.chunks, 5);
            assert.strictEqual(result.pages, 2);
            assert.ok(stateHistory.includes('uploading'));
            assert.ok(stateHistory.includes('queued'));
            assert.ok(stateHistory.includes('completed'));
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
                    retryCount: 0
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
                    pages: 3
                };
            };

            const observedStages: string[] = [];
            const finalState = await pollJobWorkflow('job-poll-progress', 'doc-poll-progress', {
                intervalMs: 1,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
                getDocumentStatusFn: mockGetDocStatus,
                onStateChange: (s) => observedStages.push(s.stage)
            });

            assert.strictEqual(finalState.stage, 'completed');
            assert.strictEqual(finalState.documentStatus, 'ready');
            assert.strictEqual(finalState.chunks, 12);
            assert.strictEqual(finalState.pages, 3);
            assert.strictEqual(docStatusQueried, true);
            assert.ok(observedStages.includes('queued'));
            assert.ok(observedStages.includes('running'));
            assert.ok(observedStages.includes('completed'));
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
                    diagnostic: { reason: 'invalid_zip_structure', code: 400 }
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

            assert.strictEqual(finalState.stage, 'failed');
            assert.strictEqual(finalState.documentStatus, 'failed');
            assert.strictEqual(finalState.retryCount, 3);
            assert.strictEqual(finalState.error, 'Corrupted DOCX archive (missing document.xml)');
            assert.deepStrictEqual(finalState.diagnostic, { reason: 'invalid_zip_structure', code: 400 });
            assert.strictEqual(docStatusCalled, false, 'Document status query should not be called when job fails');
            assert.strictEqual(finalState.isPolling, false);
            assert.strictEqual(finalState.isProcessing, false);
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
                    retryCount: 0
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
            assert.strictEqual(polls, 1);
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
                    error: 'Extraction syntax error'
                };
            };

            await pollJobWorkflow('job-poll-stop-fail', 'doc-poll-stop-fail', {
                intervalMs: 1,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
            });

            assert.strictEqual(polls, 1);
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
                    retryCount: 0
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
            assert.strictEqual(res1.stage, 'completed');
            assert.strictEqual(res2.stage, 'completed');
            // Exactly 1 polling loop executed!
            assert.strictEqual(polls, 1, 'Expected only 1 poll loop execution, not duplicates');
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
                    retryCount: 0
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

            assert.strictEqual(res.stage, 'completed');
            assert.strictEqual(attempts, 3);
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

            assert.strictEqual(res.stage, 'failed');
            assert.match(res.error || '', /Network error/);
            assert.strictEqual(res.isPolling, false);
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
                    retryCount: 0
                };
            };

            const res = await pollJobWorkflow('job-abort-test', 'doc-abort-test', {
                intervalMs: 1,
                signal: controller.signal,
                delayFn: async () => {},
                getJobStatusFn: mockGetJobStatus,
            });

            assert.strictEqual(res.isPolling, false);
            assert.strictEqual(res.progressMessage, 'Polling cancelled.');
        });
    });
});
