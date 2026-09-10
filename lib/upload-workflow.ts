export interface SelectedFileInfo {
    name: string;
    size: number;
    type: string;
    uri: string;
}

export interface JobStatusResponse {
    jobId: string;
    type: string;
    status: 'queued' | 'running' | 'completed' | 'failed';
    retryCount: number;
    createdAt?: string | null;
    updatedAt?: string | null;
    error?: string | null;
    diagnostic?: any | null;
}

export interface DocumentStatusResponse {
    documentId: string;
    status: 'uploading' | 'processing' | 'indexing' | 'ready' | 'failed';
    stage: string;
    chunks: number;
    pages: number;
    error?: string | null;
}

export interface UploadDocumentResponse {
    success: boolean;
    documentId: string;
    jobId: string;
}

export type WorkflowStage =
    | 'idle'
    | 'selecting'
    | 'uploading'
    | 'queued'
    | 'running'
    | 'completed'
    | 'failed';

export type DocumentStageStatus =
    | 'uploading'
    | 'processing'
    | 'indexing'
    | 'ready'
    | 'failed'
    | null;

export interface UploadWorkflowState {
    stage: WorkflowStage;
    documentStatus: DocumentStageStatus;
    selectedFile: SelectedFileInfo | null;
    documentId: string | null;
    jobId: string | null;
    retryCount: number;
    chunks: number;
    pages: number;
    error: string | null;
    diagnostic: any | null;
    isPolling: boolean;
    isProcessing: boolean;
    progressMessage: string;
}

export const INITIAL_WORKFLOW_STATE: UploadWorkflowState = {
    stage: 'idle',
    documentStatus: null,
    selectedFile: null,
    documentId: null,
    jobId: null,
    retryCount: 0,
    chunks: 0,
    pages: 0,
    error: null,
    diagnostic: null,
    isPolling: false,
    isProcessing: false,
    progressMessage: 'Select a document to begin upload.',
};

export const ALLOWED_FILE_EXTENSIONS = [
    '.pdf',
    '.docx',
    '.doc',
    '.txt',
    '.md',
    '.png',
    '.jpeg',
    '.jpg',
    '.webp',
];

export const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100MB

export function validateFileSelection(file: { name: string; size: number }): { valid: boolean; error?: string } {
    if (!file.name) {
        return { valid: false, error: 'File name is required.' };
    }
    const ext = '.' + file.name.split('.').pop()?.toLowerCase();
    if (!ALLOWED_FILE_EXTENSIONS.includes(ext)) {
        return {
            valid: false,
            error: `Unsupported file type: "${ext}". Supported types: PDF, DOCX, TXT, MD, PNG, JPG, WEBP.`,
        };
    }
    if (file.size <= 0) {
        return { valid: false, error: 'File is empty (0 bytes).' };
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
        return {
            valid: false,
            error: `File exceeds maximum allowed size of 100MB (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
        };
    }
    return { valid: true };
}

// Active polling job registry to guarantee NO duplicate polling loops for the same job
const activePollingJobs = new Map<string, Promise<UploadWorkflowState>>();

export interface PollWorkflowOptions {
    intervalMs?: number;
    maxPolls?: number;
    token?: string;
    signal?: AbortSignal;
    onStateChange?: (state: UploadWorkflowState) => void;
    initialState?: UploadWorkflowState;
    // Injectable API functions for testing & isolation
    getJobStatusFn?: (jobId: string, token?: string) => Promise<JobStatusResponse>;
    getDocumentStatusFn?: (documentId: string, token?: string) => Promise<DocumentStatusResponse>;
    delayFn?: (ms: number) => Promise<void>;
}

const defaultDelay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function resolveDefaultJobStatusFn(): (jobId: string, token?: string) => Promise<JobStatusResponse> {
    try {
        const api = require('./api');
        return api.getJobStatusAPI;
    } catch {
        return async () => { throw new Error('getJobStatusAPI not provided'); };
    }
}

function resolveDefaultDocStatusFn(): (documentId: string, token?: string) => Promise<DocumentStatusResponse> {
    try {
        const api = require('./api');
        return api.getDocumentStatusAPI;
    } catch {
        return async () => { throw new Error('getDocumentStatusAPI not provided'); };
    }
}

function resolveDefaultUploadFn(): (uri: string, name: string, type: string, token?: string) => Promise<UploadDocumentResponse> {
    try {
        const api = require('./api');
        return api.uploadDocumentAPI;
    } catch {
        return async () => { throw new Error('uploadDocumentAPI not provided'); };
    }
}

/**
 * Polls the job status until it reaches 'completed' or 'failed', then queries document status.
 * Guarantees that only one polling loop runs for a given jobId.
 */
export async function pollJobWorkflow(
    jobId: string,
    documentId: string,
    options: PollWorkflowOptions = {}
): Promise<UploadWorkflowState> {
    if (!jobId) {
        throw new Error('jobId is required to poll job workflow.');
    }

    // Single polling loop prevention: if a polling loop is already running for this job, return it.
    if (activePollingJobs.has(jobId)) {
        return activePollingJobs.get(jobId)!;
    }

    const pollingPromise = _executePollingLoop(jobId, documentId, options);
    activePollingJobs.set(jobId, pollingPromise);

    try {
        const result = await pollingPromise;
        return result;
    } finally {
        activePollingJobs.delete(jobId);
    }
}

async function _executePollingLoop(
    jobId: string,
    documentId: string,
    options: PollWorkflowOptions
): Promise<UploadWorkflowState> {
    const {
        intervalMs = 1500,
        maxPolls = 120,
        token,
        signal,
        onStateChange,
        initialState,
        getJobStatusFn = resolveDefaultJobStatusFn(),
        getDocumentStatusFn = resolveDefaultDocStatusFn(),
        delayFn = defaultDelay,
    } = options;

    let state: UploadWorkflowState = {
        ...(initialState || INITIAL_WORKFLOW_STATE),
        jobId,
        documentId,
        isPolling: true,
        isProcessing: true,
        progressMessage: 'Job queued...',
    };

    const updateState = (partial: Partial<UploadWorkflowState>) => {
        state = { ...state, ...partial };
        onStateChange?.(state);
    };

    let consecutiveErrors = 0;
    const MAX_CONSECUTIVE_NETWORK_ERRORS = 5;

    for (let pollCount = 0; pollCount < maxPolls; pollCount++) {
        if (signal?.aborted) {
            updateState({
                isPolling: false,
                isProcessing: false,
                progressMessage: 'Polling cancelled.',
            });
            return state;
        }

        let job: JobStatusResponse;
        try {
            job = await getJobStatusFn(jobId, token);
            consecutiveErrors = 0; // reset on success
        } catch (err: any) {
            consecutiveErrors++;
            console.warn(`[pollJobWorkflow] Poll attempt ${pollCount + 1} failed:`, err?.message || err);

            if (consecutiveErrors >= MAX_CONSECUTIVE_NETWORK_ERRORS) {
                updateState({
                    stage: 'failed',
                    error: `Network error: failed to communicate with backend after ${MAX_CONSECUTIVE_NETWORK_ERRORS} attempts.`,
                    isPolling: false,
                    isProcessing: false,
                    progressMessage: 'Network error communicating with backend.',
                });
                return state;
            }

            // Wait before retrying
            await delayFn(intervalMs);
            continue;
        }

        // Process job status
        const retryCount = job.retryCount || 0;

        if (job.status === 'queued') {
            updateState({
                stage: 'queued',
                documentStatus: 'uploading',
                retryCount,
                progressMessage: retryCount > 0
                    ? `Queued (retry #${retryCount})...`
                    : 'Queued in processing pipeline...',
            });
        } else if (job.status === 'running') {
            updateState({
                stage: 'running',
                documentStatus: 'processing',
                retryCount,
                progressMessage: 'Processing and extracting document content...',
            });
        } else if (job.status === 'completed') {
            // Job finished: now query final document status
            updateState({
                stage: 'completed',
                documentStatus: 'indexing',
                retryCount,
                progressMessage: 'Extraction completed. Verifying document index status...',
            });

            try {
                const docStatus = await getDocumentStatusFn(documentId, token);
                updateState({
                    stage: 'completed',
                    documentStatus: (docStatus.status as DocumentStageStatus) || 'ready',
                    chunks: docStatus.chunks || 0,
                    pages: docStatus.pages || 0,
                    isPolling: false,
                    isProcessing: false,
                    progressMessage: docStatus.status === 'ready'
                        ? 'Ready - Document fully indexed and ready for retrieval.'
                        : `Status: ${docStatus.status}`,
                });
            } catch (docErr: any) {
                // If document status query failed, still mark job completed with notice
                updateState({
                    stage: 'completed',
                    documentStatus: 'ready',
                    isPolling: false,
                    isProcessing: false,
                    progressMessage: 'Job completed successfully.',
                });
            }

            // Stop polling immediately upon completed
            return state;
        } else if (job.status === 'failed') {
            // Job failed: stop polling immediately
            updateState({
                stage: 'failed',
                documentStatus: 'failed',
                retryCount,
                error: job.error || 'Job processing failed on backend.',
                diagnostic: job.diagnostic || null,
                isPolling: false,
                isProcessing: false,
                progressMessage: 'Document processing failed.',
            });

            return state;
        }

        // Wait for next interval
        await delayFn(intervalMs);
    }

    // If maxPolls reached without termination
    updateState({
        stage: 'failed',
        error: 'Processing timed out while waiting for background worker.',
        isPolling: false,
        isProcessing: false,
        progressMessage: 'Processing timed out.',
    });
    return state;
}

export interface ExecuteUploadOptions {
    file: SelectedFileInfo;
    token?: string;
    signal?: AbortSignal;
    onStateChange?: (state: UploadWorkflowState) => void;
    // Injectable APIs for testing
    uploadFn?: (uri: string, name: string, type: string, token?: string) => Promise<UploadDocumentResponse>;
    getJobStatusFn?: (jobId: string, token?: string) => Promise<JobStatusResponse>;
    getDocumentStatusFn?: (documentId: string, token?: string) => Promise<DocumentStatusResponse>;
    delayFn?: (ms: number) => Promise<void>;
}

/**
 * High-level workflow that validates the file, uploads it to /api/upload/,
 * receives documentId and jobId, and initiates polling until completion or failure.
 */
export async function executeUploadWorkflow(
    options: ExecuteUploadOptions
): Promise<UploadWorkflowState> {
    const {
        file,
        token,
        signal,
        onStateChange,
        uploadFn = resolveDefaultUploadFn(),
        getJobStatusFn = resolveDefaultJobStatusFn(),
        getDocumentStatusFn = resolveDefaultDocStatusFn(),
        delayFn = defaultDelay,
    } = options;

    let state: UploadWorkflowState = {
        ...INITIAL_WORKFLOW_STATE,
        selectedFile: file,
        isProcessing: true,
    };

    const updateState = (partial: Partial<UploadWorkflowState>) => {
        state = { ...state, ...partial };
        onStateChange?.(state);
    };

    // 1. Validate File
    const validation = validateFileSelection(file);
    if (!validation.valid) {
        updateState({
            stage: 'failed',
            error: validation.error,
            isProcessing: false,
            progressMessage: validation.error || 'Invalid file.',
        });
        return state;
    }

    // 2. Uploading State
    updateState({
        stage: 'uploading',
        documentStatus: 'uploading',
        progressMessage: `Uploading ${file.name}...`,
    });

    if (signal?.aborted) {
        updateState({
            stage: 'idle',
            isProcessing: false,
            progressMessage: 'Upload cancelled.',
        });
        return state;
    }

    // 3. Perform Upload
    let uploadRes: UploadDocumentResponse;
    try {
        uploadRes = await uploadFn(file.uri, file.name, file.type, token);
    } catch (err: any) {
        updateState({
            stage: 'failed',
            error: err?.message || 'Failed to upload document.',
            isProcessing: false,
            progressMessage: 'Upload failed.',
        });
        return state;
    }

    const { documentId, jobId } = uploadRes;
    updateState({
        stage: 'queued',
        documentId,
        jobId,
        progressMessage: 'Upload successful. Queued for background processing...',
    });

    // 4. Poll Job Until Completion or Failure
    return await pollJobWorkflow(jobId, documentId, {
        token,
        signal,
        initialState: state,
        onStateChange: updateState,
        getJobStatusFn,
        getDocumentStatusFn,
        delayFn,
    });
}
