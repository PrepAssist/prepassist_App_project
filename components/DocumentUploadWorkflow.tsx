import React from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ActivityIndicator,
} from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import { useColors } from '../hooks/useColors';
import { useDocumentUpload, UseDocumentUploadReturn } from '../hooks/useDocumentUpload';
import { UploadWorkflowState } from '../lib/upload-workflow';

interface DocumentUploadWorkflowProps {
    authToken?: string;
    onCompleted?: (state: UploadWorkflowState) => void;
    onViewInVault?: () => void;
    controller?: UseDocumentUploadReturn;
}

function formatBytes(bytes: number): string {
    if (bytes <= 0) {return '0 B';}
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export default function DocumentUploadWorkflow({
    authToken,
    onCompleted,
    onViewInVault,
    controller,
}: DocumentUploadWorkflowProps) {
    const internalController = useDocumentUpload(authToken);
    const {
        state,
        pickAndUploadDocument,
        retry,
        cancel,
        reset,
        isBusy,
    } = controller || internalController;

    const colors = useColors();

    React.useEffect(() => {
        if (state.stage === 'completed' && state.documentStatus === 'ready') {
            onCompleted?.(state);
        }
    }, [state.stage, state.documentStatus, onCompleted, state]);

    const getStageColor = () => {
        switch (state.stage) {
            case 'completed':
                return colors.success || '#10B981';
            case 'failed':
                return colors.destructive || '#EF4444';
            case 'queued':
                return colors.warning || '#F59E0B';
            case 'running':
            case 'uploading':
                return colors.primary || '#4F39F6';
            default:
                return colors.mutedForeground || '#64748B';
        }
    };

    return (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {/* Header */}
            <View style={styles.header}>
                <View style={styles.titleRow}>
                    <Feather name="upload-cloud" size={20} color={colors.primary} />
                    <Text style={[styles.title, { color: colors.foreground }]}>
                        Document Processing
                    </Text>
                </View>
                {state.stage !== 'idle' && (
                    <TouchableOpacity
                        onPress={reset}
                        disabled={isBusy}
                        style={[styles.resetBtn, isBusy && { opacity: 0.4 }]}
                    >
                        <Feather name="rotate-ccw" size={14} color={colors.mutedForeground} />
                        <Text style={[styles.resetText, { color: colors.mutedForeground }]}>Reset</Text>
                    </TouchableOpacity>
                )}
            </View>

            {/* Selected File Details */}
            {state.selectedFile ? (
                <View style={[styles.fileCard, { backgroundColor: colors.muted, borderColor: colors.border }]}>
                    <Feather name="file-text" size={24} color={colors.primary} />
                    <View style={styles.fileInfo}>
                        <Text style={[styles.fileName, { color: colors.foreground }]} numberOfLines={1}>
                            {state.selectedFile.name}
                        </Text>
                        <Text style={[styles.fileSize, { color: colors.mutedForeground }]}>
                            {formatBytes(state.selectedFile.size)} • {state.selectedFile.type || 'Document'}
                        </Text>
                    </View>
                </View>
            ) : (
                <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
                    Supports PDF, DOCX, TXT, MD, PNG, JPG/JPEG, WEBP (up to 100MB)
                </Text>
            )}

            {/* Processing States & Progress Display */}
            {state.stage !== 'idle' && (
                <View style={styles.statusSection}>
                    <View style={styles.badgeRow}>
                        {/* Primary Stage Badge */}
                        <View style={[styles.statusBadge, { backgroundColor: getStageColor() + '20', borderColor: getStageColor() }]}>
                            {isBusy && <ActivityIndicator size="small" color={getStageColor()} style={{ marginRight: 6 }} />}
                            <Text style={[styles.badgeText, { color: getStageColor() }]}>
                                {state.stage.toUpperCase()}
                            </Text>
                        </View>

                        {/* Document Sub-status Badge */}
                        {state.documentStatus && (
                            <View style={[styles.statusBadge, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
                                <Text style={[styles.badgeText, { color: colors.secondaryForeground }]}>
                                    {state.documentStatus === 'ready' ? 'READY' : state.documentStatus.toUpperCase()}
                                </Text>
                            </View>
                        )}

                        {/* Retry Count Badge (if > 0) */}
                        {state.retryCount > 0 && (
                            <View style={[styles.statusBadge, { backgroundColor: '#F59E0B20', borderColor: '#F59E0B' }]}>
                                <Text style={[styles.badgeText, { color: '#F59E0B' }]}>
                                    Retry #{state.retryCount}
                                </Text>
                            </View>
                        )}
                    </View>

                    {/* Progress Message */}
                    <Text style={[styles.progressMsg, { color: colors.foreground }]}>
                        {state.progressMessage}
                    </Text>

                    {/* Metrics Display (Pages & Chunks) */}
                    {(state.stage === 'completed' || state.chunks > 0 || state.pages > 0) && (
                        <View style={styles.metricsRow}>
                            <View style={[styles.metricBox, { backgroundColor: colors.muted, borderColor: colors.border }]}>
                                <Text style={[styles.metricLabel, { color: colors.mutedForeground }]}>Pages</Text>
                                <Text style={[styles.metricValue, { color: colors.foreground }]}>{state.pages}</Text>
                            </View>
                            <View style={[styles.metricBox, { backgroundColor: colors.muted, borderColor: colors.border }]}>
                                <Text style={[styles.metricLabel, { color: colors.mutedForeground }]}>Chunks</Text>
                                <Text style={[styles.metricValue, { color: colors.foreground }]}>{state.chunks}</Text>
                            </View>
                            <View style={[styles.metricBox, { backgroundColor: colors.muted, borderColor: colors.border }]}>
                                <Text style={[styles.metricLabel, { color: colors.mutedForeground }]}>Status</Text>
                                <Text style={[styles.metricValue, { color: colors.success }]}>
                                    {state.documentStatus === 'ready' ? 'Ready' : 'Completed'}
                                </Text>
                            </View>
                        </View>
                    )}

                    {/* Backend Error / Diagnostic Box */}
                    {state.stage === 'failed' && (
                        <View style={[styles.errorBox, { backgroundColor: '#EF444415', borderColor: colors.destructive }]}>
                            <View style={styles.errorHeader}>
                                <Feather name="alert-triangle" size={16} color={colors.destructive} />
                                <Text style={[styles.errorTitle, { color: colors.destructive }]}>
                                    Processing Error
                                </Text>
                            </View>
                            <Text style={[styles.errorDetail, { color: colors.foreground }]}>
                                {state.error || 'Unknown error occurred.'}
                            </Text>
                            {state.diagnostic && (
                                <Text style={[styles.errorDiagnostic, { color: colors.mutedForeground }]}>
                                    Diagnostic: {typeof state.diagnostic === 'string' ? state.diagnostic : JSON.stringify(state.diagnostic)}
                                </Text>
                            )}
                        </View>
                    )}
                </View>
            )}

            {/* Actions Bar */}
            <View style={styles.actionRow}>
                {state.stage === 'failed' ? (
                    <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                        onPress={retry}
                    >
                        <Feather name="refresh-cw" size={16} color="#FFFFFF" />
                        <Text style={styles.primaryBtnText}>Retry Upload</Text>
                    </TouchableOpacity>
                ) : state.stage === 'idle' ? (
                    <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                        onPress={pickAndUploadDocument}
                        disabled={isBusy}
                    >
                        <Feather name="plus-circle" size={16} color="#FFFFFF" />
                        <Text style={styles.primaryBtnText}>Select & Upload Document</Text>
                    </TouchableOpacity>
                ) : isBusy ? (
                    <TouchableOpacity
                        style={[styles.cancelBtn, { borderColor: colors.border }]}
                        onPress={cancel}
                    >
                        <Feather name="x" size={16} color={colors.mutedForeground} />
                        <Text style={[styles.cancelBtnText, { color: colors.mutedForeground }]}>Cancel</Text>
                    </TouchableOpacity>
                ) : (
                    <View style={{ gap: 10 }}>
                        <TouchableOpacity
                            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                            onPress={pickAndUploadDocument}
                        >
                            <Feather name="file-plus" size={16} color="#FFFFFF" />
                            <Text style={styles.primaryBtnText}>Upload Another Document</Text>
                        </TouchableOpacity>

                        {onViewInVault && (
                            <TouchableOpacity
                                style={[styles.vaultBtn, { borderColor: colors.primary }]}
                                onPress={onViewInVault}
                            >
                                <Feather name="database" size={16} color={colors.primary} />
                                <Text style={[styles.vaultBtnText, { color: colors.primary }]}>
                                    View in Cloud Vault
                                </Text>
                            </TouchableOpacity>
                        )}
                    </View>
                )}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        borderRadius: 16,
        borderWidth: 1,
        padding: 16,
        marginVertical: 10,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    title: {
        fontSize: 16,
        fontWeight: '700',
    },
    resetBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        padding: 4,
    },
    resetText: {
        fontSize: 12,
        fontWeight: '500',
    },
    subtitle: {
        fontSize: 13,
        marginBottom: 16,
    },
    fileCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        gap: 12,
        marginBottom: 14,
    },
    fileInfo: {
        flex: 1,
    },
    fileName: {
        fontSize: 14,
        fontWeight: '600',
    },
    fileSize: {
        fontSize: 12,
        marginTop: 2,
    },
    statusSection: {
        marginBottom: 16,
    },
    badgeRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginBottom: 10,
    },
    statusBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 20,
        borderWidth: 1,
    },
    badgeText: {
        fontSize: 11,
        fontWeight: '700',
        letterSpacing: 0.5,
    },
    progressMsg: {
        fontSize: 13,
        fontWeight: '500',
        marginBottom: 12,
    },
    metricsRow: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 6,
    },
    metricBox: {
        flex: 1,
        padding: 10,
        borderRadius: 10,
        borderWidth: 1,
        alignItems: 'center',
    },
    metricLabel: {
        fontSize: 11,
        fontWeight: '500',
        marginBottom: 2,
    },
    metricValue: {
        fontSize: 15,
        fontWeight: '700',
    },
    errorBox: {
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
        marginTop: 10,
    },
    errorHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginBottom: 4,
    },
    errorTitle: {
        fontSize: 13,
        fontWeight: '700',
    },
    errorDetail: {
        fontSize: 13,
        marginBottom: 4,
    },
    errorDiagnostic: {
        fontSize: 11,
        fontFamily: 'monospace',
    },
    actionRow: {
        marginTop: 4,
    },
    primaryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 12,
        borderRadius: 12,
    },
    primaryBtnText: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: '600',
    },
    cancelBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 10,
        borderRadius: 12,
        borderWidth: 1,
    },
    cancelBtnText: {
        fontSize: 13,
        fontWeight: '500',
    },
    vaultBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 12,
        borderRadius: 12,
        borderWidth: 1.5,
    },
    vaultBtnText: {
        fontSize: 14,
        fontWeight: '600',
    },
});
