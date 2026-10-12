import React, { useState, useMemo, useEffect, useRef } from 'react';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = {
  notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'),
  selectionAsync: () => ReactNativeHapticFeedback.trigger('selection'),
  impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'),
};
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Pressable,
  StatusBar,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { BlurView } from '@react-native-community/blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from 'react-native-vector-icons/Feather';
import DocumentPicker from 'react-native-document-picker';
import { useNavigation, useRoute } from '@react-navigation/native';
import { launchImageLibrary } from 'react-native-image-picker';
import Markdown from 'react-native-markdown-display';
import { useAuth } from '@/contexts/AuthContext';
import { useApp } from '@/contexts/AppContext';
import StepExtractionCard from '@/components/StepExtractionCard';
import { uploadNoteStorage, saveCloudNote, formatBytes } from '@/lib/cloud_notes';
import { calculateStorageLimit } from '@/lib/credits';
import { notesExtractOcr } from '@/lib/ai';
import { prepareFileForUpload, API_BASE_URL, safeReadFileBase64 } from '@/lib/api';
import { getMarkdownContent, cleanRawFilenameToTitle, deriveAiNoteTitleFromContent } from '@/lib/normalize-content';
import { CORE_SUBJECTS, OPTIONAL_SUBJECTS } from '@/contexts/AppContext';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { useDocumentUpload } from '@/hooks/useDocumentUpload';
import { UploadWorkflowState } from '@/lib/upload-workflow';

interface StagedFile {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
  isManualText?: boolean;
  rawText?: string;
}

const FONTS = {
  title: Platform.select({
    ios: 'System',
    android: 'sans-serif-medium',
    default: 'System',
  }),
  ui: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: 'System',
  }),
};

export default function RawNotesStaging() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { user, profile, loading: authLoading } = useAuth();
  const { dataVolumeBytes } = useApp();

  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const route = useRoute<any>();
  const handledSharedUriRef = useRef<string | null>(null);

  // Authenticated user token
  const [authToken, setAuthToken] = useState<string | undefined>(undefined);

  useEffect(() => {
    let isMounted = true;
    if (user) {
      user.getIdToken().then((tok) => {
        if (isMounted) { setAuthToken(tok); }
      }).catch(console.error);
    }
    return () => { isMounted = false; };
  }, [user]);

  const uploadController = useDocumentUpload(authToken);

  const handleWorkflowCompleted = async (workflowState: UploadWorkflowState) => {
    if (!user || !workflowState.selectedFile) { return; }

    try {
      const title = cleanRawFilenameToTitle(workflowState.selectedFile.name);
      await saveCloudNote({
        userId: user.uid,
        title,
        subject: 'General Studies',
        categoryType: 'core',
        type: 'file',
        content: `Document processed and indexed into vector RAG repository.\n\n- **Document ID**: ${workflowState.documentId}\n- **Job ID**: ${workflowState.jobId}\n- **Pages**: ${workflowState.pages}\n- **Chunks Indexed**: ${workflowState.chunks}\n- **Status**: Ready`,
        tags: ['#Uploaded', '#Document'],
        fileSizeBytes: workflowState.selectedFile.size,
        isStaged: true,
        jobId: workflowState.jobId || undefined,
        isExtracting: false,
      } as any);

      Haptics.notificationAsync();
    } catch (err) {
      console.warn('Could not register completed upload in cloud_notes:', err);
    }
  };

  // Strict Authentication Guard — skip redirect during active upload
  useEffect(() => {
    if (!authLoading && !user && !uploadController.isBusy) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    }
  }, [user, authLoading, navigation, uploadController.isBusy]);

  useEffect(() => {
    if (route?.params?.sharedFile) {
      const file = route.params.sharedFile;
      const key = `${file?.uri}_${route?.params?.sharedAt || ''}`;
      if (file?.uri && handledSharedUriRef.current !== key) {
        handledSharedUriRef.current = key;
        navigation.setParams({ sharedFile: undefined, sharedAt: undefined });
        uploadController.uploadFile({
          name: file.name || 'shared_file',
          size: file.size || 0,
          type: file.mimeType || 'application/pdf',
          uri: file.uri,
        });
        Haptics.notificationAsync();
      }
    }
  }, [route?.params?.sharedFile, route?.params?.sharedAt, navigation, uploadController]);

  // Text Note State
  const [isTextNoteModalOpen, setIsTextNoteModalOpen] = useState(false);
  const [newTextNoteTitle, setNewTextNoteTitle] = useState('');
  const [newTextNoteContent, setNewTextNoteContent] = useState('');
  const [textNoteTab, setTextNoteTab] = useState<'write' | 'preview'>('write');

  // Feed Modal State
  const [activeFile, setActiveFile] = useState<StagedFile | null>(null);
  const [pageTitle, setPageTitle] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [selectedSubject, setSelectedSubject] = useState(CORE_SUBJECTS[0]);
  const [isFeeding, setIsFeeding] = useState(false);
  const [feedingStatus, setFeedingStatus] = useState('');
  const [feedSuccess, setFeedSuccess] = useState(false);
  const [extractingProgress, setExtractingProgress] = useState<number>(0);

  const rawNoteMdStyles = useMemo(() => ({
    body: { fontSize: 14.5, lineHeight: 22, color: '#334155', fontFamily: FONTS.ui },
    heading1: { fontSize: 20, fontFamily: FONTS.title, fontWeight: '700' as const, color: '#0F172A', marginTop: 12, marginBottom: 6 },
    heading2: { fontSize: 17, fontFamily: FONTS.title, fontWeight: '700' as const, color: '#0F172A', marginTop: 10, marginBottom: 4 },
    heading3: { fontSize: 15, fontFamily: FONTS.title, fontWeight: '700' as const, color: '#0284C7', marginTop: 8, marginBottom: 4 },
    strong: { fontFamily: FONTS.title, fontWeight: '700' as const, color: '#0F172A' },
    em: { fontStyle: 'italic' as const, color: '#475569' },
    bullet_list: { marginTop: 4, marginBottom: 6 },
    ordered_list: { marginTop: 4, marginBottom: 6 },
    list_item: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, marginVertical: 2 },
  }), []);

  const pickDocument = async () => {
    try {
      const res = await DocumentPicker.pick({
        type: [DocumentPicker.types.pdf, DocumentPicker.types.doc, DocumentPicker.types.docx],
        copyTo: 'cachesDirectory',
      });
      if (res && res[0]) {
        const file = res[0];
        const fileUri = file.fileCopyUri || file.uri;
        if (file.size && file.size > 4 * 1024 * 1024) {
          if (file.type === 'application/pdf' || (file.name && file.name.endsWith('.pdf'))) {
            if (file.size > 100 * 1024 * 1024) {
              Alert.alert('File Too Large', 'Please select PDFs under 100MB.');
              return;
            }
          } else {
            Alert.alert('File Too Large', 'Please select non-PDF files under 4MB for optimal AI processing.');
            return;
          }
        }
        setStagedFiles((prev) => [
          ...prev,
          { uri: fileUri, name: file.name || 'document.pdf', size: file.size || 0, mimeType: file.type || 'application/pdf' },
        ]);
        Haptics.notificationAsync();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const pickImage = async () => {
    try {
      const res = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 0,
        quality: 0.8,
      });
      if (!res.didCancel && res.assets && res.assets.length > 0) {
        const file = res.assets[0];
        if (file.fileSize && file.fileSize > 4 * 1024 * 1024) {
          Alert.alert('File Too Large', 'Please select files under 4MB for optimal AI processing.');
          return;
        }
        setStagedFiles((prev) => [
          ...prev,
          { uri: file.uri || '', name: file.fileName || 'Image_Note.jpg', size: file.fileSize || 0, mimeType: file.type || 'image/jpeg' },
        ]);
        Haptics.notificationAsync();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const createManualTextNote = () => {
    if (!newTextNoteTitle.trim() || !newTextNoteContent.trim()) {
      Alert.alert('Required', 'Title and Content are required.');
      return;
    }
    setStagedFiles((prev) => [
      ...prev,
      {
        uri: '',
        name: `${newTextNoteTitle}.txt`,
        size: newTextNoteContent.length,
        mimeType: 'text/plain',
        isManualText: true,
        rawText: newTextNoteContent,
      },
    ]);
    setNewTextNoteTitle('');
    setNewTextNoteContent('');
    setTextNoteTab('write');
    setIsTextNoteModalOpen(false);
    Haptics.notificationAsync();
  };

  const openIntegrationModal = (file: StagedFile) => {
    setActiveFile(file);
    setPageTitle(cleanRawFilenameToTitle(file.name));
    setHashtags('');
    setFeedSuccess(false);
    setFeedingStatus('');
  };

  const finalizeFeed = async (fileOverride?: StagedFile, titleOverride?: string) => {
    const targetFile = fileOverride || activeFile;
    if (!targetFile || !user) { return; }
    const resolvedTitle = (titleOverride || pageTitle || cleanRawFilenameToTitle(targetFile.name)).trim();
    if (!resolvedTitle) {
      Alert.alert('Required', 'Title is required.');
      return;
    }

    if (!targetFile.isManualText) {
      const storageLimitBytes = calculateStorageLimit(profile);
      const incomingSize = targetFile.size || 0;

      if ((dataVolumeBytes + incomingSize) > storageLimitBytes) {
        Alert.alert(
          'Storage Limit Exceeded',
          `Storage Limit Exceeded! You have used ${formatBytes(dataVolumeBytes)} of your ${formatBytes(storageLimitBytes)} capacity. Please extend your Cloud Vault storage to upload more.`
        );
        return;
      }
    }

    setIsFeeding(true);
    setExtractingProgress(10);
    setFeedingStatus('Authenticating Blob Data...');

    try {
      let extractedText = 'Media Object: Synchronized safely to Cloud Vault.';
      let secureUrl = '';
      let activeJobId: string | undefined;

      if (targetFile.isManualText) {
        extractedText = getMarkdownContent(targetFile.rawText || '');
        setFeedingStatus('Syncing Manual Text Nodes...');
      } else {
        const isImage = targetFile.mimeType.startsWith('image/');
        const isDocx = targetFile.name.toLowerCase().endsWith('.docx') || targetFile.name.toLowerCase().endsWith('.doc') || targetFile.mimeType.includes('wordprocessingml');
        const isPdf = targetFile.mimeType === 'application/pdf' || targetFile.name.toLowerCase().endsWith('.pdf');

        try {
          if (isImage) {
            setFeedingStatus('Reading Document with Vision AI...');
            setExtractingProgress(25);
            const b64 = await safeReadFileBase64(targetFile.uri);
            if (!b64 || b64.length < 50) {
              throw new Error('Could not read the selected image file.');
            }
            const ocrRes = await notesExtractOcr(`data:${targetFile.mimeType || 'image/jpeg'};base64,${b64}`, (msg, pct) => {
              setFeedingStatus(msg);
              setExtractingProgress(pct);
            });
            if (ocrRes) {
              extractedText = getMarkdownContent(ocrRes);
            }
            setExtractingProgress(70);
          } else if (isPdf || isDocx) {
            setFeedingStatus('Initializing Structural Analysis...');
            setExtractingProgress(15);
            const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(7)}`;
            activeJobId = jobId;

            const safeUri = await prepareFileForUpload(targetFile.uri, targetFile.name);
            const formData = new FormData();
            const fileKey = isDocx ? 'document' : 'pdf';
            formData.append(fileKey, {
              uri: safeUri,
              name: targetFile.name,
              type: targetFile.mimeType || (isDocx ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf'),
            } as any);
            formData.append('job_id', jobId);
            formData.append('note_id', '');

            const endpoint = isDocx ? '/api/extract/advanced/docx' : '/api/extract/advanced/pdf';
            const token = await auth.currentUser?.getIdToken();

            fetch(`${API_BASE_URL}${endpoint}`, {
              method: 'POST',
              headers: {
                ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
              },
              body: formData,
            }).catch((err) => console.warn('Background extraction trigger warning:', err));

            extractedText = await new Promise<string>((resolve, reject) => {
              let unsubscribe: () => void = () => {};
              const timeout = setTimeout(() => {
                unsubscribe();
                resolve('AI Extraction in progress. Notes will update automatically.');
              }, 180000);

              unsubscribe = onSnapshot(doc(db, 'extraction_jobs', jobId), (docSnap) => {
                if (docSnap.exists()) {
                  const jobData = docSnap.data();
                  if (typeof jobData.progress === 'number') {
                    setExtractingProgress(jobData.progress);
                  }
                  if (jobData.status) {
                    setFeedingStatus(jobData.status);
                  }
                  if (jobData.state === 'Completed') {
                    clearTimeout(timeout);
                    unsubscribe();
                    const cleanMd = getMarkdownContent(jobData.extracted_text || '');
                    const aiTitle = deriveAiNoteTitleFromContent(cleanMd, cleanRawFilenameToTitle(targetFile.name));
                    if (aiTitle) {
                      setPageTitle(aiTitle);
                    }
                    resolve(cleanMd);
                  } else if (jobData.state === 'Failed') {
                    clearTimeout(timeout);
                    unsubscribe();
                    reject(new Error(jobData.status || 'Extraction failed in processing engine'));
                  }
                }
              });
            });
          }
        } catch (extractErr) {
          console.warn('AI Extraction error, falling back to safe note save:', extractErr);
          extractedText = 'AI Extraction in background: Content will be available shortly.';
        }

        setFeedingStatus('Pushing Bytes to Vault Storage...');
        setExtractingProgress(90);
        secureUrl = await uploadNoteStorage(targetFile.uri, user.uid, targetFile.name);
      }

      setFeedingStatus('Synchronizing Cloud Matrices...');
      setExtractingProgress(98);
      const processedTags = hashtags.split(',').map((t) => t.trim()).filter(Boolean);

      const categoryType = CORE_SUBJECTS.includes(selectedSubject)
        ? 'core'
        : OPTIONAL_SUBJECTS.includes(selectedSubject)
          ? 'optional'
          : 'other';

      const isStillExtracting = extractedText.includes('in progress') || extractedText.includes('background');
      await saveCloudNote({
        userId: user.uid,
        title: resolvedTitle,
        subject: selectedSubject,
        categoryType,
        type: targetFile.isManualText ? 'text' : 'file',
        content: getMarkdownContent(extractedText),
        fileUrl: secureUrl || undefined,
        tags: processedTags,
        fileSizeBytes: targetFile.size,
        isStaged: true,
        jobId: activeJobId,
        isExtracting: isStillExtracting,
      } as any);

      setExtractingProgress(100);
      setFeedSuccess(true);
      setStagedFiles((prev) => prev.filter((f) => f.name !== targetFile.name));
      Haptics.notificationAsync();

      setTimeout(() => {
        setActiveFile(null);
        setIsFeeding(false);
        setExtractingProgress(0);
      }, 2000);
    } catch (err: any) {
      Alert.alert('Feeding Failed', err.message);
      setIsFeeding(false);
      setExtractingProgress(0);
    }
  };

  const storageLimit = calculateStorageLimit(profile);
  const usedBytes = dataVolumeBytes || 0;
  const limitBytes = storageLimit > 0 ? storageLimit : 3 * 1024 * 1024 * 1024;
  const usedPercent = Math.min(100, Math.round((usedBytes / limitBytes) * 1000) / 10);
  const remainingBytes = Math.max(0, limitBytes - usedBytes);

  const filteredStagedFiles = useMemo(() => {
    if (!searchQuery.trim()) { return stagedFiles; }
    const q = searchQuery.toLowerCase();
    return stagedFiles.filter((f) => f.name.toLowerCase().includes(q));
  }, [stagedFiles, searchQuery]);

  return (
    <View style={s.safeArea}>
      {/* ─── PRISTINE AMBIENT LIGHTING CANVAS ─── */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient
          colors={['#FFFFFF', '#F8FAFC', '#F0F9FF', '#FFFFFF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={{ position: 'absolute', top: -60, left: -40, width: 340, height: 340, borderRadius: 170, backgroundColor: '#38BDF8', opacity: 0.12 }} />
        <View style={{ position: 'absolute', top: 220, right: -60, width: 360, height: 360, borderRadius: 180, backgroundColor: '#60A5FA', opacity: 0.10 }} />
        <View style={{ position: 'absolute', top: 560, left: -60, width: 320, height: 320, borderRadius: 160, backgroundColor: '#0284C7', opacity: 0.08 }} />
        <BlurView
          style={StyleSheet.absoluteFill}
          blurType="light"
          blurAmount={Platform.OS === 'ios' ? 25 : 20}
          reducedTransparencyFallbackColor="#FFFFFF"
        />
      </View>

      <View style={{ flex: 1, paddingTop: insets.top }}>
        <StatusBar translucent={true} backgroundColor="transparent" barStyle="dark-content" />

        {/* ─── ELEGANT APPLE-GRADE HEADER ─── */}
        <View style={s.header}>
          <View style={s.headerLeft}>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                if (navigation?.canGoBack && navigation.canGoBack()) {
                  navigation.goBack();
                } else {
                  navigation.navigate('Tabs');
                }
              }}
              style={s.backBtn}
              hitSlop={8}
            >
              <Feather name="arrow-left" size={20} color="#0F172A" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={s.headerTitle} numberOfLines={1}>
                Upload to Cloud
              </Text>
              <Text style={s.headerSubtitle} numberOfLines={1}>
                Sync notes, books & scans
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={s.vaultHeaderPill}
            activeOpacity={0.8}
            onPress={() => {
              Haptics.selectionAsync();
              navigation.navigate('CloudVault');
            }}
          >
            <Feather name="folder" size={13} color="#0284C7" />
            <Text style={s.vaultHeaderPillText}>Cloud Vault</Text>
            <Feather name="arrow-up-right" size={11} color="#0284C7" />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          {/* ─── CLOUD VAULT STORAGE BENTO CARD ─── */}
          <View style={s.storageCard}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.65)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.specularSheen}
            />

            <View style={s.storageHeaderRow}>
              <View style={s.storageHeaderLeft}>
                <View style={s.storageIconBadge}>
                  <Feather name="cloud" size={15} color="#0284C7" />
                </View>
                <View>
                  <Text style={s.storageTitle}>Cloud Storage</Text>
                  <Text style={s.storageSubtitle}>
                    {formatBytes(remainingBytes)} remaining
                  </Text>
                </View>
              </View>

              <View style={s.storageHeaderRight}>
                <Text style={s.storageCapacityNumbers}>
                  {formatBytes(usedBytes)} <Text style={s.storageCapacityTotal}>/ {formatBytes(limitBytes)}</Text>
                </Text>
                <View style={s.storagePercentBadge}>
                  <Text style={s.storagePercentText}>{usedPercent}%</Text>
                </View>
              </View>
            </View>

            {/* Storage Progress Track */}
            <View style={s.progressTrack}>
              <LinearGradient
                colors={['#38BDF8', '#0284C7']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[s.progressBar, { width: `${Math.min(100, Math.max(4, usedPercent))}%` }]}
              />
            </View>

            <View style={s.storageFooterRow}>
              <View style={s.storageFeaturePill}>
                <Feather name="zap" size={11} color="#0284C7" />
                <Text style={s.storageFeatureText}>AI Smart Search Ready</Text>
              </View>
              <Text style={s.storageLimitHint}>Max 100 MB per document</Text>
            </View>
          </View>

          {/* ─── ACTIVE EXTRACTION PIPELINE CARD ─── */}
          {(uploadController.isBusy || isFeeding) && (
            <View style={{ marginBottom: 20 }}>
              <StepExtractionCard
                fileName={
                  activeFile?.name ||
                  uploadController.state.selectedFile?.name ||
                  'Study Document'
                }
                progress={
                  isFeeding
                    ? extractingProgress
                    : uploadController.state.stage === 'completed'
                    ? 100
                    : uploadController.state.stage === 'running'
                    ? 70
                    : uploadController.state.stage === 'uploading'
                    ? 35
                    : 15
                }
                isCompleting={uploadController.state.stage === 'completed' || feedSuccess}
                statusText={
                  feedingStatus ||
                  uploadController.state.progressMessage ||
                  'Processing document & synchronizing Cloud matrices...'
                }
                mode="single"
              />
            </View>
          )}

          {/* ─── HERO UPLOAD CENTER (PRIMARY ACTION) ─── */}
          <View style={s.heroCard}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={30} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={[
                'rgba(255, 255, 255, 0.98)',
                'rgba(240, 249, 255, 0.85)',
                'rgba(224, 242, 254, 0.60)',
              ]}
              start={{ x: 0, y: 0 }}
              end={{ x: 0.3, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.specularSheen}
            />

            {/* Glowing Icon Badge */}
            <View style={s.heroIconOuter}>
              <LinearGradient
                colors={['#0284C7', '#0369A1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.heroIconInner}
              >
                <Feather name="upload-cloud" size={26} color="#FFFFFF" />
              </LinearGradient>
            </View>

            <Text style={s.heroTitle}>Select Study Documents</Text>
            <Text style={s.heroSubtitle}>
              Upload PDFs, DOCX or books. AI automatically indexes text into your knowledge vault for fast vector search.
            </Text>

            {/* Primary Action Button */}
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                Haptics.selectionAsync();
                uploadController.pickAndUploadDocument();
              }}
              style={s.primaryUploadBtn}
            >
              <LinearGradient
                colors={['#0284C7', '#0369A1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.35)', 'rgba(255, 255, 255, 0.0)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '50%' }}
              />
              <View style={s.primaryUploadBtnContent}>
                <Feather name="file-plus" size={18} color="#FFFFFF" />
                <Text style={s.primaryUploadBtnText}>Choose Document or PDF</Text>
                <Feather name="arrow-right" size={16} color="rgba(255, 255, 255, 0.75)" />
              </View>
            </TouchableOpacity>

            {/* Format Pills Row */}
            <View style={s.formatPillsRow}>
              <View style={s.formatBadge}>
                <Text style={s.formatBadgeText}>PDF</Text>
              </View>
              <Text style={s.formatDot}>•</Text>
              <View style={s.formatBadge}>
                <Text style={s.formatBadgeText}>DOCX</Text>
              </View>
              <Text style={s.formatDot}>•</Text>
              <View style={s.formatBadge}>
                <Text style={s.formatBadgeText}>TXT</Text>
              </View>
              <Text style={s.formatDot}>•</Text>
              <Text style={s.formatHintText}>Up to 100 MB</Text>
            </View>

            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                pickDocument();
              }}
              hitSlop={6}
              style={s.stageManualLink}
            >
              <Text style={s.stageManualLinkText}>Or stage file manually without AI indexing ↗</Text>
            </TouchableOpacity>
          </View>

          {/* ─── QUICK CAPTURE MODES (COMPANION BENTO ROW) ─── */}
          <View style={s.companionRow}>
            {/* Card 1: Photo & Scan OCR */}
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                pickImage();
              }}
              style={({ pressed }) => [
                s.companionCard,
                pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 },
              ]}
            >
              <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.70)']}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={s.specularSheen}
              />

              <View style={s.companionTopRow}>
                <View style={[s.companionIconBadge, { backgroundColor: 'rgba(99, 102, 241, 0.10)' }]}>
                  <Feather name="camera" size={17} color="#6366F1" />
                </View>
                <View style={s.companionTag}>
                  <Text style={[s.companionTagText, { color: '#6366F1' }]}>Vision AI</Text>
                </View>
              </View>

              <Text style={s.companionTitle}>Scan / Photo OCR</Text>
              <Text style={s.companionSubtitle}>Extract notes from camera or gallery</Text>

              <View style={s.companionActionPill}>
                <Text style={s.companionActionText}>Scan Photo</Text>
                <Feather name="arrow-up-right" size={12} color="#0284C7" />
              </View>
            </Pressable>

            {/* Card 2: Manual Markdown Note */}
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                setIsTextNoteModalOpen(true);
              }}
              style={({ pressed }) => [
                s.companionCard,
                pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 },
              ]}
            >
              <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.70)']}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={s.specularSheen}
              />

              <View style={s.companionTopRow}>
                <View style={[s.companionIconBadge, { backgroundColor: 'rgba(2, 132, 199, 0.10)' }]}>
                  <Feather name="edit-3" size={17} color="#0284C7" />
                </View>
                <View style={s.companionTag}>
                  <Text style={[s.companionTagText, { color: '#0284C7' }]}>Markdown</Text>
                </View>
              </View>

              <Text style={s.companionTitle}>Write Note</Text>
              <Text style={s.companionSubtitle}>Draft or paste study notes directly</Text>

              <View style={s.companionActionPill}>
                <Text style={s.companionActionText}>New Note</Text>
                <Feather name="plus" size={12} color="#0284C7" />
              </View>
            </Pressable>
          </View>

          {/* ─── STAGED DOCUMENTS QUEUE (IF FILES EXIST) ─── */}
          {stagedFiles.length > 0 && (
            <View style={s.stagedSection}>
              <View style={s.sectionHeaderRow}>
                <View>
                  <Text style={s.sectionTitle}>
                    Staged Documents ({filteredStagedFiles.length})
                  </Text>
                  <Text style={s.sectionSubtitle}>
                    Files ready to be categorized and fed into Cloud Vault
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    setStagedFiles([]);
                  }}
                  hitSlop={8}
                >
                  <Text style={s.clearAllText}>CLEAR ALL</Text>
                </TouchableOpacity>
              </View>

              {stagedFiles.length > 3 && (
                <View style={s.miniSearchRow}>
                  <Feather name="search" size={14} color="#0284C7" style={{ marginRight: 8 }} />
                  <TextInput
                    style={s.miniSearchInput}
                    placeholder="Filter staged files..."
                    placeholderTextColor="rgba(100, 116, 139, 0.65)"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                  />
                  {searchQuery.length > 0 && (
                    <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={6}>
                      <Feather name="x-circle" size={14} color="#64748B" />
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {filteredStagedFiles.map((file, idx) => {
                const isImage = file.mimeType.startsWith('image/');
                const isText = file.isManualText;
                const iconName = isImage ? 'image' : isText ? 'edit-2' : 'file-text';
                const badgeColor = isImage ? '#6366F1' : isText ? '#10B981' : '#0284C7';

                return (
                  <Pressable
                    key={idx}
                    style={({ pressed }) => [
                      s.noteCard,
                      pressed && { opacity: 0.94, transform: [{ scale: 0.985 }] },
                    ]}
                    onPress={() => openIntegrationModal(file)}
                  >
                    <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
                    <LinearGradient
                      colors={[
                        'rgba(255, 255, 255, 0.97)',
                        'rgba(240, 249, 255, 0.75)',
                      ]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    <LinearGradient
                      colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={s.specularSheen}
                    />

                    <View style={s.noteCardContent}>
                      <View style={s.noteCardTop}>
                        <View style={[s.fileTypeIconBox, { backgroundColor: badgeColor + '15' }]}>
                          <Feather name={iconName} size={18} color={badgeColor} />
                        </View>

                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <Text style={s.noteTitle} numberOfLines={1}>
                            {file.name}
                          </Text>
                          <Text style={s.noteSnippet}>
                            {formatBytes(file.size)} • {file.isManualText ? 'Manual Text' : file.mimeType}
                          </Text>
                        </View>

                        <TouchableOpacity
                          onPress={() => {
                            Haptics.selectionAsync();
                            setStagedFiles((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          hitSlop={8}
                          style={s.deleteBtn}
                        >
                          <Feather name="trash-2" size={14} color="#94A3B8" />
                        </TouchableOpacity>
                      </View>

                      <View style={s.noteCardFooter}>
                        <View style={s.noteStatusPill}>
                          <View style={[s.dotIndicator, { backgroundColor: '#F59E0B' }]} />
                          <Text style={s.noteStatusText}>Ready to Feed</Text>
                        </View>

                        <TouchableOpacity
                          style={s.feedActionPill}
                          onPress={() => {
                            Haptics.selectionAsync();
                            openIntegrationModal(file);
                          }}
                          activeOpacity={0.8}
                        >
                          <Text style={s.feedActionPillText}>Feed to Vault</Text>
                          <Feather name="arrow-up-right" size={13} color="#0284C7" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* ─── SECURITY & REASSURANCE BANNER ─── */}
          <View style={s.securityBanner}>
            <Feather name="shield" size={15} color="#0284C7" />
            <Text style={s.securityBannerText}>
              All uploaded study notes are encrypted & synchronized in your private Cloud Vault.
            </Text>
          </View>
        </ScrollView>
      </View>

      {/* ─── MANUAL NOTE MODAL ─── */}
      <Modal
        visible={isTextNoteModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsTextNoteModalOpen(false)}
      >
        <View style={s.modalOverlay}>
          <BlurView style={StyleSheet.absoluteFill} blurType="dark" blurAmount={20} reducedTransparencyFallbackColor="rgba(15,23,42,0.6)" />
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.modalWrap}>
            <View style={s.modalGlassCard}>
              <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={30} reducedTransparencyFallbackColor="#FFFFFF" />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.98)', 'rgba(240, 249, 255, 0.85)']}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={s.specularSheen}
              />

              <View style={s.modalHeader}>
                <View style={s.modalTitleRow}>
                  <View style={s.modalIconCircle}>
                    <Feather name="edit-3" size={16} color="#0284C7" />
                  </View>
                  <Text style={s.modalTitleText}>New Manual Note</Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    setIsTextNoteModalOpen(false);
                  }}
                  style={s.modalCloseBtn}
                >
                  <Feather name="x" size={18} color="#64748B" />
                </TouchableOpacity>
              </View>

              <ScrollView style={s.modalBody} showsVerticalScrollIndicator={false}>
                <Text style={s.inputLabel}>NOTE TITLE</Text>
                <TextInput
                  style={s.textInput}
                  placeholder="e.g. Constitutional Amendments Overview"
                  value={newTextNoteTitle}
                  onChangeText={setNewTextNoteTitle}
                  placeholderTextColor="#94A3B8"
                />

                <View style={s.tabSegmentTrack}>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      setTextNoteTab('write');
                    }}
                    style={[s.tabSegmentBtn, textNoteTab === 'write' && s.tabSegmentBtnActive]}
                  >
                    <Feather name="edit-2" size={13} color={textNoteTab === 'write' ? '#0284C7' : '#64748B'} />
                    <Text style={[s.tabSegmentText, textNoteTab === 'write' && s.tabSegmentTextActive]}>Write</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      setTextNoteTab('preview');
                    }}
                    style={[s.tabSegmentBtn, textNoteTab === 'preview' && s.tabSegmentBtnActive]}
                  >
                    <Feather name="eye" size={13} color={textNoteTab === 'preview' ? '#0284C7' : '#64748B'} />
                    <Text style={[s.tabSegmentText, textNoteTab === 'preview' && s.tabSegmentTextActive]}>Preview Markdown</Text>
                  </TouchableOpacity>
                </View>

                {textNoteTab === 'write' ? (
                  <>
                    <Text style={s.inputLabel}>NOTE CONTENT (MARKDOWN SUPPORTED)</Text>
                    <TextInput
                      style={[s.textInput, s.textArea]}
                      placeholder="Type your notes here in Markdown...&#10;&#10;# Key Headings&#10;**Bold concepts**&#10;- Bullet lists"
                      value={newTextNoteContent}
                      onChangeText={setNewTextNoteContent}
                      multiline
                      textAlignVertical="top"
                      placeholderTextColor="#94A3B8"
                    />
                  </>
                ) : (
                  <View style={s.previewBox}>
                    <Markdown style={rawNoteMdStyles}>
                      {getMarkdownContent(newTextNoteContent || '*No content entered yet. Switch to the Write tab to begin.*')}
                    </Markdown>
                  </View>
                )}

                <View style={s.modalActions}>
                  <TouchableOpacity
                    style={s.cancelModalBtn}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setIsTextNoteModalOpen(false);
                    }}
                  >
                    <Text style={s.cancelModalBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={s.actionModalBtn}
                    onPress={createManualTextNote}
                    activeOpacity={0.85}
                  >
                    <LinearGradient
                      colors={['#0284C7', '#0369A1']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    <Text style={s.actionModalBtnText}>Add to Staging</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* ─── FEED INTEGRATION MODAL ─── */}
      <Modal
        visible={!!activeFile}
        transparent
        animationType="fade"
        onRequestClose={() => !isFeeding && setActiveFile(null)}
      >
        <View style={s.modalOverlay}>
          <BlurView style={StyleSheet.absoluteFill} blurType="dark" blurAmount={20} reducedTransparencyFallbackColor="rgba(15,23,42,0.6)" />
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.modalWrap}>
            <View style={s.modalGlassCard}>
              <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={30} reducedTransparencyFallbackColor="#FFFFFF" />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.98)', 'rgba(240, 249, 255, 0.85)']}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={s.specularSheen}
              />

              <View style={s.modalHeader}>
                <View style={s.modalTitleRow}>
                  <View style={s.modalIconCircle}>
                    <Feather name="cloud" size={16} color="#0284C7" />
                  </View>
                  <Text style={s.modalTitleText}>Feed to Cloud Vault</Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    if (!isFeeding) {
                      Haptics.selectionAsync();
                      setActiveFile(null);
                    }
                  }}
                  disabled={isFeeding}
                  style={[s.modalCloseBtn, isFeeding && { opacity: 0.3 }]}
                >
                  <Feather name="x" size={18} color="#64748B" />
                </TouchableOpacity>
              </View>

              {!feedSuccess ? (
                <ScrollView style={s.modalBody} showsVerticalScrollIndicator={false}>
                  {activeFile && (
                    <View style={s.activeFileBadge}>
                      <View style={s.activeFileIconBox}>
                        <Feather name="file-text" size={16} color="#0284C7" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.activeFileName} numberOfLines={1}>{activeFile.name}</Text>
                        <Text style={s.activeFileSize}>{(activeFile.size / 1024 / 1024).toFixed(2)} MB • Ready to feed</Text>
                      </View>
                    </View>
                  )}

                  <Text style={s.inputLabel}>NOTE TITLE IN CLOUD VAULT</Text>
                  <TextInput
                    style={s.textInput}
                    value={pageTitle}
                    onChangeText={setPageTitle}
                    placeholder="Document Title in Cloud Vault"
                    placeholderTextColor="#94A3B8"
                  />

                  <Text style={s.inputLabel}>HASHTAGS (OPTIONAL)</Text>
                  <TextInput
                    style={s.textInput}
                    value={hashtags}
                    onChangeText={setHashtags}
                    placeholder="#UPSC, #History, #Prelims..."
                    placeholderTextColor="#94A3B8"
                  />
                  <Text style={s.helperText}>Separate tags with commas for subject clustering.</Text>

                  <Text style={s.inputLabel}>SUBJECT CATEGORY</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.subjectScroll} contentContainerStyle={{ gap: 8 }}>
                    {CORE_SUBJECTS.map((sub) => {
                      const active = selectedSubject === sub;
                      return (
                        <TouchableOpacity
                          key={sub}
                          style={[s.subjectPill, active && s.subjectPillActive]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setSelectedSubject(sub);
                          }}
                          activeOpacity={0.8}
                        >
                          {active && (
                            <LinearGradient
                              colors={['#0284C7', '#0369A1']}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 1 }}
                              style={StyleSheet.absoluteFill}
                            />
                          )}
                          <Text style={[s.subjectPillText, active && s.subjectPillTextActive]}>{sub}</Text>
                        </TouchableOpacity>
                      );
                    })}
                    {OPTIONAL_SUBJECTS.map((sub) => {
                      const active = selectedSubject === sub;
                      return (
                        <TouchableOpacity
                          key={sub}
                          style={[s.subjectPill, active && s.subjectPillActive]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setSelectedSubject(sub);
                          }}
                          activeOpacity={0.8}
                        >
                          {active && (
                            <LinearGradient
                              colors={['#0284C7', '#0369A1']}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 1 }}
                              style={StyleSheet.absoluteFill}
                            />
                          )}
                          <Text style={[s.subjectPillText, active && s.subjectPillTextActive]}>{sub}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <View style={[s.modalActions, { marginTop: 20 }]}>
                    <TouchableOpacity
                      style={s.cancelModalBtn}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setActiveFile(null);
                      }}
                      disabled={isFeeding}
                    >
                      <Text style={s.cancelModalBtnText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        s.actionModalBtn,
                        (isFeeding || !pageTitle.trim()) && { opacity: 0.65 },
                      ]}
                      onPress={() => finalizeFeed()}
                      disabled={isFeeding || !pageTitle.trim()}
                      activeOpacity={0.85}
                    >
                      <LinearGradient
                        colors={['#0284C7', '#0369A1']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      <Text style={s.actionModalBtnText}>Feed into Vault</Text>
                    </TouchableOpacity>
                  </View>
                </ScrollView>
              ) : (
                <View style={s.successBox}>
                  <View style={s.successIconBox}>
                    <LinearGradient
                      colors={['#10B981', '#059669']}
                      style={StyleSheet.absoluteFill}
                    />
                    <Feather name="check" size={32} color="#FFFFFF" />
                  </View>
                  <Text style={s.successTitle}>Note Fed Successfully!</Text>
                  <Text style={s.successSubtitle}>Target explicitly secured and vectorized in your Cloud Vault.</Text>
                </View>
              )}
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: 'transparent' },
  specularSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 10,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  headerTitle: {
    fontSize: 21,
    fontWeight: '700',
    fontFamily: FONTS.title,
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: '400',
    fontFamily: FONTS.ui,
    color: '#64748B',
    marginTop: 2,
  },
  vaultHeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.8)',
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 20,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },
  vaultHeaderPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#0284C7',
    letterSpacing: -0.2,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },

  // ─── STORAGE CARD ───
  storageCard: {
    borderRadius: 24,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    overflow: 'hidden',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.10,
    shadowRadius: 16,
    elevation: 3,
  },
  storageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  storageHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  storageIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(2, 132, 199, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storageTitle: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: FONTS.title,
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  storageSubtitle: {
    fontSize: 11.5,
    fontWeight: '500',
    fontFamily: FONTS.ui,
    color: '#64748B',
    marginTop: 1,
  },
  storageHeaderRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  storageCapacityNumbers: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#0284C7',
    fontVariant: ['tabular-nums'],
  },
  storageCapacityTotal: {
    fontSize: 12,
    fontWeight: '500',
    color: '#64748B',
  },
  storagePercentBadge: {
    backgroundColor: 'rgba(2, 132, 199, 0.10)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  storagePercentText: {
    fontSize: 10.5,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#0284C7',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(226, 232, 240, 0.8)',
    overflow: 'hidden',
    marginBottom: 10,
  },
  progressBar: {
    height: '100%',
    borderRadius: 3,
  },
  storageFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storageFeaturePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  storageFeatureText: {
    fontSize: 11,
    fontWeight: '600',
    fontFamily: FONTS.ui,
    color: '#0284C7',
  },
  storageLimitHint: {
    fontSize: 11,
    fontWeight: '500',
    fontFamily: FONTS.ui,
    color: '#94A3B8',
  },

  // ─── HERO UPLOAD CENTER ───
  heroCard: {
    borderRadius: 28,
    padding: 22,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    overflow: 'hidden',
    alignItems: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.12,
    shadowRadius: 22,
    elevation: 4,
  },
  heroIconOuter: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: 'rgba(2, 132, 199, 0.08)',
    borderWidth: 1.2,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  heroIconInner: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: '700',
    fontFamily: FONTS.title,
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 6,
    textAlign: 'center',
  },
  heroSubtitle: {
    fontSize: 13,
    lineHeight: 18.5,
    fontWeight: '400',
    fontFamily: FONTS.ui,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 18,
    paddingHorizontal: 8,
  },
  primaryUploadBtn: {
    width: '100%',
    height: 50,
    borderRadius: 25,
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 4,
    marginBottom: 14,
  },
  primaryUploadBtnContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
  },
  primaryUploadBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  formatPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  formatBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.7)',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  formatBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#0284C7',
  },
  formatDot: {
    fontSize: 10,
    color: '#94A3B8',
  },
  formatHintText: {
    fontSize: 11,
    fontWeight: '500',
    fontFamily: FONTS.ui,
    color: '#64748B',
  },
  stageManualLink: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  stageManualLinkText: {
    fontSize: 11.5,
    fontWeight: '600',
    fontFamily: FONTS.ui,
    color: '#0284C7',
  },

  // ─── COMPANION BENTO ROW ───
  companionRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 18,
  },
  companionCard: {
    flex: 1,
    borderRadius: 22,
    padding: 16,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    overflow: 'hidden',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.10,
    shadowRadius: 14,
    elevation: 2,
    justifyContent: 'space-between',
    minHeight: 140,
  },
  companionTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  companionIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  companionTag: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 8,
  },
  companionTagText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: FONTS.ui,
  },
  companionTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    fontFamily: FONTS.title,
    color: '#0F172A',
    letterSpacing: -0.3,
    marginBottom: 2,
  },
  companionSubtitle: {
    fontSize: 11.5,
    fontWeight: '400',
    fontFamily: FONTS.ui,
    color: '#64748B',
    lineHeight: 15,
    marginBottom: 10,
  },
  companionActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.7)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  companionActionText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#0284C7',
  },

  // ─── STAGED DOCUMENTS QUEUE ───
  stagedSection: {
    marginTop: 6,
    marginBottom: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    fontFamily: FONTS.title,
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  sectionSubtitle: {
    fontSize: 12,
    fontWeight: '400',
    fontFamily: FONTS.ui,
    color: '#64748B',
    marginTop: 1,
  },
  clearAllText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#DC2626',
    letterSpacing: 0.5,
  },
  miniSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.7)',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 38,
    marginBottom: 12,
  },
  miniSearchInput: {
    flex: 1,
    fontSize: 13,
    fontFamily: FONTS.ui,
    color: '#0F172A',
  },
  noteCard: {
    borderRadius: 20,
    marginBottom: 12,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    overflow: 'hidden',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 2,
  },
  noteCardContent: {
    padding: 14,
  },
  noteCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  fileTypeIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteTitle: {
    fontFamily: FONTS.title,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  noteSnippet: {
    fontFamily: FONTS.ui,
    fontSize: 11.5,
    color: '#64748B',
  },
  deleteBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(226, 232, 240, 0.65)',
  },
  noteStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dotIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  noteStatusText: {
    fontSize: 11,
    fontWeight: '600',
    fontFamily: FONTS.ui,
    color: '#64748B',
  },
  feedActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.8)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  feedActionPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#0284C7',
  },

  // ─── SECURITY BANNER ───
  securityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(240, 249, 255, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.6)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    marginTop: 4,
  },
  securityBannerText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
    fontFamily: FONTS.ui,
    color: '#475569',
  },

  // ─── MODALS ───
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    zIndex: 99,
  },
  modalWrap: {
    width: '100%',
    maxHeight: '85%',
  },
  modalGlassCard: {
    borderRadius: 24,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(226, 232, 240, 0.7)',
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(224, 242, 254, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitleText: {
    fontSize: 17,
    fontFamily: FONTS.title,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(241, 245, 249, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    padding: 18,
  },
  inputLabel: {
    fontSize: 11,
    fontFamily: FONTS.ui,
    fontWeight: '700',
    color: '#0284C7',
    letterSpacing: 0.5,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  textInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1.2,
    borderColor: 'rgba(203, 213, 225, 0.8)',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    fontFamily: FONTS.ui,
    color: '#0F172A',
    marginBottom: 16,
  },
  textArea: {
    height: 150,
    textAlignVertical: 'top',
  },
  previewBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1.2,
    borderColor: 'rgba(203, 213, 225, 0.8)',
    borderRadius: 14,
    padding: 16,
    minHeight: 150,
    maxHeight: 220,
    marginBottom: 16,
  },
  tabSegmentTrack: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
    backgroundColor: 'rgba(241, 245, 249, 0.85)',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
  },
  tabSegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
  },
  tabSegmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  tabSegmentText: {
    fontSize: 12.5,
    fontFamily: FONTS.ui,
    fontWeight: '600',
    color: '#64748B',
  },
  tabSegmentTextActive: {
    color: '#0284C7',
    fontWeight: '700',
  },
  helperText: {
    fontSize: 11,
    fontFamily: FONTS.ui,
    color: '#64748B',
    marginTop: -10,
    marginBottom: 16,
  },
  activeFileBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.8)',
    padding: 14,
    borderRadius: 16,
    marginBottom: 16,
  },
  activeFileIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(224, 242, 254, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeFileName: {
    fontSize: 13.5,
    fontFamily: FONTS.ui,
    fontWeight: '700',
    color: '#0F172A',
  },
  activeFileSize: {
    fontSize: 11.5,
    fontFamily: FONTS.ui,
    color: '#64748B',
    marginTop: 2,
  },
  subjectScroll: {
    flexDirection: 'row',
    marginBottom: 20,
  },
  subjectPill: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(203, 213, 225, 0.8)',
    overflow: 'hidden',
  },
  subjectPillActive: {
    borderColor: '#0284C7',
  },
  subjectPillText: {
    fontSize: 12.5,
    fontFamily: FONTS.ui,
    fontWeight: '600',
    color: '#334155',
  },
  subjectPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
    marginBottom: 10,
  },
  cancelModalBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1.2,
    borderColor: 'rgba(203, 213, 225, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelModalBtnText: {
    fontSize: 13.5,
    fontFamily: FONTS.ui,
    fontWeight: '700',
    color: '#64748B',
  },
  actionModalBtn: {
    flex: 2,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 3,
  },
  actionModalBtnText: {
    fontSize: 13.5,
    fontFamily: FONTS.ui,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  successBox: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successIconBox: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    overflow: 'hidden',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
  },
  successTitle: {
    fontSize: 19,
    fontFamily: FONTS.title,
    fontWeight: '700',
    color: '#065F46',
    marginBottom: 6,
    letterSpacing: -0.3,
  },
  successSubtitle: {
    fontSize: 13,
    fontFamily: FONTS.ui,
    color: '#047857',
    textAlign: 'center',
    lineHeight: 18,
  },
});
