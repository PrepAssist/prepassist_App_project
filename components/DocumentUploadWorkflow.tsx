import React from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ActivityIndicator,
    Platform,
} from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import LinearGradient from 'react-native-linear-gradient';
import { BlurView } from '@react-native-community/blur';
import { useColors } from '../hooks/useColors';
import { useDocumentUpload, UseDocumentUploadReturn } from '../hooks/useDocumentUpload';
import { UploadWorkflowState } from '../lib/upload-workflow';

interface DocumentUploadWorkflowProps {
    authToken?: string;
    onCompleted?: (state: UploadWorkflowState) => void;
    onViewInVault?: () => void;
    controller?: UseDocumentUploadReturn;
}

const FONTS = {
    heading: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    title: Platform.select({
        ios: 'System',
        android: 'sans-serif-medium',
        default: 'System',
    }),
    ui: Platform.OS === 'ios' ? 'System' : 'sans-serif',
};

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
                return '#10B981';
            case 'failed':
                return '#EF4444';
            case 'queued':
                return '#F59E0B';
            case 'running':
            case 'uploading':
                return '#0284C7';
            default:
                return '#64748B';
        }
    };

    return (
        <View style={styles.card}>
            {/* Frosted Glass Layer */}
            <BlurView
                style={StyleSheet.absoluteFill}
                blurType="light"
                blurAmount={25}
                reducedTransparencyFallbackColor="#FFFFFF"
            />
            <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.70)']}
                style={StyleSheet.absoluteFill}
            />
            {/* Specular Top Rim */}
            <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.specularSheen}
            />

            {/* Header */}
            <View style={styles.header}>
                <View style={styles.titleRow}>
                    <View style={styles.iconBadge}>
                        <Feather name="cpu" size={14} color="#0284C7" />
                    </View>
                    <Text style={styles.title}>
                        Vector RAG Pipeline
                    </Text>
                </View>
                {state.stage !== 'idle' && (
                    <TouchableOpacity
                        onPress={reset}
                        disabled={isBusy}
                        style={[styles.resetBtn, isBusy && { opacity: 0.4 }]}
                        hitSlop={6}
                    >
                        <Feather name="rotate-ccw" size={12} color="#64748B" />
                        <Text style={styles.resetText}>Reset</Text>
                    </TouchableOpacity>
                )}
            </View>

            {/* Selected File Details */}
            {state.selectedFile ? (
                <View style={styles.fileCard}>
                    <View style={styles.fileIconBox}>
                        <Feather name="file-text" size={20} color="#0284C7" />
                    </View>
                    <View style={styles.fileInfo}>
                        <Text style={styles.fileName} numberOfLines={1}>
                            {state.selectedFile.name}
                        </Text>
                        <Text style={styles.fileSize}>
                            {formatBytes(state.selectedFile.size)} • {state.selectedFile.type || 'Document'}
                        </Text>
                    </View>
                </View>
            ) : (
                <Text style={styles.subtitle}>
                    Supports PDF, DOCX, TXT, MD, PNG, JPG/JPEG, WEBP (up to 100MB) with auto chunking.
                </Text>
            )}

            {/* Processing States & Progress Display */}
            {state.stage !== 'idle' && (
                <View style={styles.statusSection}>
                    <View style={styles.badgeRow}>
                        {/* Primary Stage Badge */}
                        <View style={[styles.statusBadge, { backgroundColor: getStageColor() + '15', borderColor: getStageColor() + '40' }]}>
                            {isBusy && <ActivityIndicator size="small" color={getStageColor()} style={{ marginRight: 6 }} />}
                            <Text style={[styles.badgeText, { color: getStageColor() }]}>
                                {state.stage.toUpperCase()}
                            </Text>
                        </View>

                        {/* Document Sub-status Badge */}
                        {state.documentStatus && (
                            <View style={[styles.statusBadge, { backgroundColor: 'rgba(241, 245, 249, 0.85)', borderColor: 'rgba(203, 213, 225, 0.6)' }]}>
                                <Text style={[styles.badgeText, { color: '#334155' }]}>
                                    {state.documentStatus === 'ready' ? 'READY' : state.documentStatus.toUpperCase()}
                                </Text>
                            </View>
                        )}

                        {/* Retry Count Badge (if > 0) */}
                        {state.retryCount > 0 && (
                            <View style={[styles.statusBadge, { backgroundColor: 'rgba(245, 158, 11, 0.15)', borderColor: 'rgba(245, 158, 11, 0.4)' }]}>
                                <Text style={[styles.badgeText, { color: '#D97706' }]}>
                                    Retry #{state.retryCount}
                                </Text>
                            </View>
                        )}
                    </View>

                    {/* Progress Message */}
                    <Text style={styles.progressMsg}>
                        {state.progressMessage}
                    </Text>

                    {/* Metrics Display (Pages & Chunks) */}
                    {(state.stage === 'completed' || state.chunks > 0 || state.pages > 0) && (
                        <View style={styles.metricsRow}>
                            <View style={styles.metricBox}>
                                <Text style={styles.metricLabel}>Pages</Text>
                                <Text style={styles.metricValue}>{state.pages}</Text>
                            </View>
                            <View style={styles.metricBox}>
                                <Text style={styles.metricLabel}>Chunks</Text>
                                <Text style={styles.metricValue}>{state.chunks}</Text>
                            </View>
                            <View style={styles.metricBox}>
                                <Text style={styles.metricLabel}>Status</Text>
                                <Text style={[styles.metricValue, { color: '#059669' }]}>
                                    {state.documentStatus === 'ready' ? 'Ready' : 'Completed'}
                                </Text>
                            </View>
                        </View>
                    )}

                    {/* Backend Error / Diagnostic Box */}
                    {state.stage === 'failed' && (
                        <View style={styles.errorBox}>
                            <View style={styles.errorHeader}>
                                <Feather name="alert-triangle" size={15} color="#DC2626" />
                                <Text style={styles.errorTitle}>
                                    Processing Error
                                </Text>
                            </View>
                            <Text style={styles.errorDetail}>
                                {state.error || 'Unknown error occurred.'}
                            </Text>
                            {state.diagnostic && (
                                <Text style={styles.errorDiagnostic}>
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
                        style={styles.primaryBtn}
                        onPress={retry}
                        activeOpacity={0.85}
                    >
                        <LinearGradient
                            colors={['#0284C7', '#0369A1']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={StyleSheet.absoluteFill}
                        />
                        <LinearGradient
                            colors={['rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0.15)']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={styles.btnSpecular}
                        />
                        <Feather name="refresh-cw" size={15} color="#FFFFFF" />
                        <Text style={styles.primaryBtnText}>Retry Upload</Text>
                    </TouchableOpacity>
                ) : state.stage === 'idle' ? (
                    <TouchableOpacity
                        style={styles.primaryBtn}
                        onPress={pickAndUploadDocument}
                        disabled={isBusy}
                        activeOpacity={0.85}
                    >
                        <LinearGradient
                            colors={['#0284C7', '#0369A1']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={StyleSheet.absoluteFill}
                        />
                        <LinearGradient
                            colors={['rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0.15)']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={styles.btnSpecular}
                        />
                        <Feather name="plus-circle" size={16} color="#FFFFFF" />
                        <Text style={styles.primaryBtnText}>Select & Upload Document</Text>
                    </TouchableOpacity>
                ) : isBusy ? (
                    <TouchableOpacity
                        style={styles.cancelBtn}
                        onPress={cancel}
                        activeOpacity={0.8}
                    >
                        <Feather name="x" size={15} color="#64748B" />
                        <Text style={styles.cancelBtnText}>Cancel Processing</Text>
                    </TouchableOpacity>
                ) : (
                    <View style={{ gap: 10 }}>
                        <TouchableOpacity
                            style={styles.primaryBtn}
                            onPress={pickAndUploadDocument}
                            activeOpacity={0.85}
                        >
                            <LinearGradient
                                colors={['#0284C7', '#0369A1']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={StyleSheet.absoluteFill}
                            />
                            <LinearGradient
                                colors={['rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0.15)']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 0 }}
                                style={styles.btnSpecular}
                            />
                            <Feather name="file-plus" size={16} color="#FFFFFF" />
                            <Text style={styles.primaryBtnText}>Upload Another Document</Text>
                        </TouchableOpacity>

                        {onViewInVault && (
                            <TouchableOpacity
                                style={styles.vaultBtn}
                                onPress={onViewInVault}
                                activeOpacity={0.82}
                            >
                                <Feather name="database" size={15} color="#0284C7" />
                                <Text style={styles.vaultBtnText}>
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
        borderRadius: 24,
        borderWidth: 1.2,
        borderColor: 'rgba(255, 255, 255, 0.90)',
        padding: 20,
        marginVertical: 10,
        overflow: 'hidden',
        shadowColor: '#0284C7',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.08,
        shadowRadius: 20,
        elevation: 3,
    },
    specularSheen: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 1.5,
    },
    btnSpecular: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 1.2,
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
    iconBadge: {
        width: 26,
        height: 26,
        borderRadius: 8,
        backgroundColor: 'rgba(224, 242, 254, 0.9)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: {
        fontSize: 16,
        fontFamily: FONTS.heading,
        fontWeight: '700',
        color: '#0F172A',
        letterSpacing: -0.2,
    },
    resetBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        backgroundColor: 'rgba(255, 255, 255, 0.85)',
        borderWidth: 1,
        borderColor: 'rgba(226, 232, 240, 0.8)',
    },
    resetText: {
        fontSize: 11,
        fontFamily: FONTS.ui,
        fontWeight: '600',
        color: '#64748B',
    },
    subtitle: {
        fontSize: 13,
        fontFamily: FONTS.ui,
        color: '#64748B',
        lineHeight: 18,
        marginBottom: 16,
    },
    fileCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 14,
        borderRadius: 16,
        backgroundColor: 'rgba(255, 255, 255, 0.85)',
        borderWidth: 1.2,
        borderColor: 'rgba(186, 230, 253, 0.7)',
        gap: 12,
        marginBottom: 16,
    },
    fileIconBox: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: 'rgba(224, 242, 254, 0.9)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    fileInfo: {
        flex: 1,
    },
    fileName: {
        fontSize: 14,
        fontFamily: FONTS.title,
        fontWeight: '700',
        color: '#0F172A',
    },
    fileSize: {
        fontSize: 12,
        fontFamily: FONTS.title,
        color: '#64748B',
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
        fontFamily: FONTS.ui,
        fontWeight: '700',
        letterSpacing: 0.5,
    },
    progressMsg: {
        fontSize: 13,
        fontFamily: FONTS.ui,
        fontWeight: '500',
        color: '#334155',
        marginBottom: 12,
        lineHeight: 18,
    },
    metricsRow: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 6,
    },
    metricBox: {
        flex: 1,
        padding: 12,
        borderRadius: 14,
        backgroundColor: 'rgba(255, 255, 255, 0.85)',
        borderWidth: 1,
        borderColor: 'rgba(186, 230, 253, 0.6)',
        alignItems: 'center',
    },
    metricLabel: {
        fontSize: 11,
        fontFamily: FONTS.ui,
        fontWeight: '600',
        color: '#64748B',
        marginBottom: 3,
        textTransform: 'uppercase',
        letterSpacing: 0.4,
    },
    metricValue: {
        fontSize: 16,
        fontFamily: FONTS.title,
        fontWeight: '800',
        color: '#0F172A',
    },
    errorBox: {
        padding: 14,
        borderRadius: 14,
        backgroundColor: 'rgba(254, 242, 242, 0.85)',
        borderWidth: 1,
        borderColor: 'rgba(239, 68, 68, 0.3)',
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
        fontFamily: FONTS.title,
        fontWeight: '700',
        color: '#DC2626',
    },
    errorDetail: {
        fontSize: 13,
        fontFamily: FONTS.ui,
        color: '#991B1B',
        marginBottom: 4,
    },
    errorDiagnostic: {
        fontSize: 11,
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
        color: '#64748B',
    },
    actionRow: {
        marginTop: 4,
    },
    primaryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 14,
        borderRadius: 16,
        overflow: 'hidden',
        shadowColor: '#0284C7',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.18,
        shadowRadius: 10,
        elevation: 3,
    },
    primaryBtnText: {
        color: '#FFFFFF',
        fontSize: 14.5,
        fontFamily: FONTS.title,
        fontWeight: '700',
        letterSpacing: -0.1,
    },
    cancelBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 12,
        borderRadius: 14,
        backgroundColor: 'rgba(255, 255, 255, 0.85)',
        borderWidth: 1,
        borderColor: 'rgba(203, 213, 225, 0.8)',
    },
    cancelBtnText: {
        fontSize: 13,
        fontFamily: FONTS.ui,
        fontWeight: '600',
        color: '#64748B',
    },
    vaultBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 13,
        borderRadius: 14,
        backgroundColor: 'rgba(255, 255, 255, 0.85)',
        borderWidth: 1.2,
        borderColor: 'rgba(2, 132, 199, 0.35)',
    },
    vaultBtnText: {
        fontSize: 14,
        fontFamily: FONTS.title,
        fontWeight: '700',
        color: '#0284C7',
    },
});

