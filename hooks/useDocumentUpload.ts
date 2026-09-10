import { useState, useRef, useCallback, useEffect } from 'react';
import { Alert, Platform } from 'react-native';
import DocumentPicker, { types } from 'react-native-document-picker';
import {
    UploadWorkflowState,
    INITIAL_WORKFLOW_STATE,
    SelectedFileInfo,
    executeUploadWorkflow,
    validateFileSelection,
} from '../lib/upload-workflow';

export interface UseDocumentUploadReturn {
    state: UploadWorkflowState;
    pickAndUploadDocument: () => Promise<UploadWorkflowState | null>;
    uploadFile: (file: SelectedFileInfo) => Promise<UploadWorkflowState>;
    retry: () => Promise<UploadWorkflowState | null>;
    cancel: () => void;
    reset: () => void;
    isBusy: boolean;
}

export function useDocumentUpload(authToken?: string): UseDocumentUploadReturn {
    const [state, setState] = useState<UploadWorkflowState>(INITIAL_WORKFLOW_STATE);
    const abortControllerRef = useRef<AbortController | null>(null);
    const lastSelectedFileRef = useRef<SelectedFileInfo | null>(null);

    // Cancel on unmount to prevent leaks
    useEffect(() => {
        return () => {
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
        };
    }, []);

    const cancel = useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
        }
        setState((prev) => ({
            ...prev,
            isPolling: false,
            isProcessing: false,
            progressMessage: 'Operation cancelled by user.',
        }));
    }, []);

    const reset = useCallback(() => {
        cancel();
        lastSelectedFileRef.current = null;
        setState(INITIAL_WORKFLOW_STATE);
    }, [cancel]);

    const uploadFile = useCallback(async (file: SelectedFileInfo): Promise<UploadWorkflowState> => {
        // Prevent duplicate concurrent submission
        if (state.isProcessing) {
            console.warn('[useDocumentUpload] Upload already in progress. Ignoring duplicate call.');
            return state;
        }

        const validation = validateFileSelection(file);
        if (!validation.valid) {
            const errState: UploadWorkflowState = {
                ...INITIAL_WORKFLOW_STATE,
                selectedFile: file,
                stage: 'failed',
                error: validation.error || 'Invalid file',
                progressMessage: validation.error || 'Invalid file',
            };
            setState(errState);
            Alert.alert('Invalid File', validation.error);
            return errState;
        }

        lastSelectedFileRef.current = file;
        abortControllerRef.current = new AbortController();

        try {
            let tokenToUse = authToken;
            if (!tokenToUse) {
                try {
                    const { auth } = require('../lib/firebase');
                    tokenToUse = await auth.currentUser?.getIdToken();
                } catch {
                    // Safe fallback if firebase not initialized in isolated test environment
                }
            }

            const finalState = await executeUploadWorkflow({
                file,
                token: tokenToUse,
                signal: abortControllerRef.current.signal,
                onStateChange: (updated) => setState(updated),
            });
            return finalState;
        } catch (err: any) {
            const errState: UploadWorkflowState = {
                ...state,
                stage: 'failed',
                error: err?.message || 'Upload workflow encountered an unexpected error.',
                isPolling: false,
                isProcessing: false,
                progressMessage: 'Processing failed.',
            };
            setState(errState);
            return errState;
        } finally {
            abortControllerRef.current = null;
        }
    }, [state.isProcessing, authToken]);

    const pickAndUploadDocument = useCallback(async (): Promise<UploadWorkflowState | null> => {
        if (state.isProcessing) {
            Alert.alert('Processing In Progress', 'Please wait for the current upload to complete.');
            return null;
        }

        try {
            // Supported types across PDF, DOCX, TXT, MD, Images
            const pickerTypes = [
                types.pdf,
                types.doc,
                types.docx,
                types.plainText,
                types.images,
                types.allFiles,
            ];

            const res = await DocumentPicker.pickSingle({
                type: pickerTypes,
                copyTo: 'cachesDirectory',
            });

            const rawUri = res.fileCopyUri || res.uri;
            const fileInfo: SelectedFileInfo = {
                name: res.name || 'document',
                size: res.size ?? 0,
                type: res.type || 'application/octet-stream',
                uri: rawUri,
            };

            return await uploadFile(fileInfo);
        } catch (err: any) {
            if (DocumentPicker.isCancel(err)) {
                // User cancelled file selection
                return null;
            }
            console.error('[useDocumentUpload] Document picker error:', err);
            Alert.alert('File Selection Failed', err?.message || 'Could not access the selected file.');
            return null;
        }
    }, [state.isProcessing, uploadFile]);

    const retry = useCallback(async (): Promise<UploadWorkflowState | null> => {
        const fileToRetry = lastSelectedFileRef.current || state.selectedFile;
        if (!fileToRetry) {
            Alert.alert('No Document', 'Please select a document to upload.');
            return null;
        }
        return await uploadFile(fileToRetry);
    }, [state.selectedFile, uploadFile]);

    return {
        state,
        pickAndUploadDocument,
        uploadFile,
        retry,
        cancel,
        reset,
        isBusy: state.isProcessing || state.isPolling,
    };
}
