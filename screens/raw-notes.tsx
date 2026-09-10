import React, { useState, useMemo, useEffect, useRef } from "react";
import ReactNativeHapticFeedback from "react-native-haptic-feedback";
const Haptics = { notificationAsync: () => ReactNativeHapticFeedback.trigger("notificationSuccess") };
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from 'react-native-vector-icons/Feather';
import DocumentPicker from 'react-native-document-picker';
import { useNavigation, useRoute } from '@react-navigation/native';
import { launchImageLibrary } from 'react-native-image-picker';
import * as FileSystem from 'react-native-fs';
import Markdown from "react-native-markdown-display";
import { useAuth } from "@/contexts/AuthContext";
import ExtractionLoader from "@/components/ExtractionLoader";
import { uploadNoteStorage, saveCloudNote } from "@/lib/cloud_notes";
import { calculateStorageLimit } from "@/lib/credits";
import { notesExtractOcr } from "@/lib/ai";
import { prepareFileForUpload, API_BASE_URL } from "@/lib/api";
import { getMarkdownContent, cleanRawFilenameToTitle, deriveAiNoteTitleFromContent } from "@/lib/normalize-content";
import { CORE_SUBJECTS, OPTIONAL_SUBJECTS } from "@/contexts/AppContext";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import DocumentUploadWorkflow from "@/components/DocumentUploadWorkflow";
import { useDocumentUpload } from "@/hooks/useDocumentUpload";
import { UploadWorkflowState } from "@/lib/upload-workflow";

interface StagedFile {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
  isManualText?: boolean;
  rawText?: string;
}

export default function RawNotesStaging() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { user, profile, loading: authLoading } = useAuth();

  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const route = useRoute<any>();
  const handledSharedUriRef = useRef<string | null>(null);

  // Authenticated user token
  const [authToken, setAuthToken] = useState<string | undefined>(undefined);

  useEffect(() => {
    let isMounted = true;
    if (user) {
      user.getIdToken().then((tok) => {
        if (isMounted) setAuthToken(tok);
      }).catch(console.error);
    }
    return () => { isMounted = false; };
  }, [user]);

  const uploadController = useDocumentUpload(authToken);

  const handleWorkflowCompleted = async (workflowState: UploadWorkflowState) => {
    if (!user || !workflowState.selectedFile) return;

    try {
      const title = cleanRawFilenameToTitle(workflowState.selectedFile.name);
      await saveCloudNote({
        userId: user.uid,
        title,
        subject: "General Studies",
        categoryType: "core",
        type: "file",
        content: `Document processed and indexed into vector RAG repository.\n\n- **Document ID**: ${workflowState.documentId}\n- **Job ID**: ${workflowState.jobId}\n- **Pages**: ${workflowState.pages}\n- **Chunks Indexed**: ${workflowState.chunks}\n- **Status**: Ready`,
        tags: ["#Uploaded", "#Document"],
        fileSizeBytes: workflowState.selectedFile.size,
        isStaged: true,
        jobId: workflowState.jobId || undefined,
        isExtracting: false,
      } as any);

      Haptics.notificationAsync();
    } catch (err) {
      console.warn("Could not register completed upload in cloud_notes:", err);
    }
  };

  // Strict Authentication Guard — skip redirect during active upload
  useEffect(() => {
    if (!authLoading && !user && !uploadController.isBusy) {
      navigation.reset({
        index: 0,
        routes: [{ name: "Login" }],
      });
    }
  }, [user, authLoading, navigation, uploadController.isBusy]);

  useEffect(() => {
    if (route?.params?.sharedFile) {
      const file = route.params.sharedFile;
      if (file?.uri && handledSharedUriRef.current !== file.uri) {
        handledSharedUriRef.current = file.uri;
        uploadController.uploadFile({
          name: file.name || "shared_file",
          size: file.size || 0,
          type: file.mimeType || "application/pdf",
          uri: file.uri,
        });
        Haptics.notificationAsync();
      }
    }
  }, [route?.params?.sharedFile, uploadController]);

  // Text Note State
  const [isTextNoteModalOpen, setIsTextNoteModalOpen] = useState(false);
  const [newTextNoteTitle, setNewTextNoteTitle] = useState("");
  const [newTextNoteContent, setNewTextNoteContent] = useState("");
  const [textNoteTab, setTextNoteTab] = useState<"write" | "preview">("write");

  // Feed Modal State
  const [activeFile, setActiveFile] = useState<StagedFile | null>(null);
  const [pageTitle, setPageTitle] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [selectedSubject, setSelectedSubject] = useState(CORE_SUBJECTS[0]);
  const [isFeeding, setIsFeeding] = useState(false);
  const [feedingStatus, setFeedingStatus] = useState("");
  const [feedSuccess, setFeedSuccess] = useState(false);
  const [extractingProgress, setExtractingProgress] = useState<number>(0);

  const rawNoteMdStyles = useMemo(() => ({
    body: { fontSize: 14, lineHeight: 22, color: "#2A2A2A", fontFamily: "Inter_400Regular" },
    heading1: { fontSize: 20, fontFamily: "Inter_800ExtraBold", color: "#2A2A2A", marginTop: 12, marginBottom: 6 },
    heading2: { fontSize: 17, fontFamily: "Inter_700Bold", color: "#2A2A2A", marginTop: 10, marginBottom: 4 },
    heading3: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#F97316", marginTop: 8, marginBottom: 4 },
    strong: { fontFamily: "Inter_700Bold", color: "#2A2A2A" },
    em: { fontStyle: "italic" as const },
    bullet_list: { marginTop: 4, marginBottom: 6 },
    ordered_list: { marginTop: 4, marginBottom: 6 },
    list_item: { flexDirection: "row" as const, alignItems: "flex-start" as const, marginVertical: 2 },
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
          if (file.type === "application/pdf" || (file.name && file.name.endsWith(".pdf"))) {
            if (file.size > 100 * 1024 * 1024) {
              Alert.alert("File Too Large", "Please select PDFs under 100MB.");
              return;
            }
          } else {
            Alert.alert("File Too Large", "Please select non-PDF files under 4MB for optimal AI processing.");
            return;
          }
        }
        setStagedFiles((prev) => [
          ...prev,
          { uri: fileUri, name: file.name || 'document.pdf', size: file.size || 0, mimeType: file.type || "application/pdf" },
        ]);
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
          Alert.alert("File Too Large", "Please select files under 4MB for optimal AI processing.");
          return;
        }
        setStagedFiles((prev) => [
          ...prev,
          { uri: file.uri || '', name: file.fileName || "Image_Note.jpg", size: file.fileSize || 0, mimeType: file.type || "image/jpeg" },
        ]);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const createManualTextNote = () => {
    if (!newTextNoteTitle.trim() || !newTextNoteContent.trim()) {
      Alert.alert("Required", "Title and Content are required.");
      return;
    }
    setStagedFiles((prev) => [
      ...prev,
      {
        uri: "",
        name: `${newTextNoteTitle}.txt`,
        size: newTextNoteContent.length,
        mimeType: "text/plain",
        isManualText: true,
        rawText: newTextNoteContent,
      },
    ]);
    setNewTextNoteTitle("");
    setNewTextNoteContent("");
    setTextNoteTab("write");
    setIsTextNoteModalOpen(false);
  };

  const openIntegrationModal = (file: StagedFile) => {
    setActiveFile(file);
    setPageTitle(cleanRawFilenameToTitle(file.name));
    setHashtags("");
    setFeedSuccess(false);
    setFeedingStatus("");
  };

  const finalizeFeed = async (fileOverride?: StagedFile, titleOverride?: string) => {
    const targetFile = fileOverride || activeFile;
    if (!targetFile || !user) return;
    const resolvedTitle = (titleOverride || pageTitle || cleanRawFilenameToTitle(targetFile.name)).trim();
    if (!resolvedTitle) {
      Alert.alert("Required", "Title map required securely.");
      return;
    }

    if (!targetFile.isManualText) {
      const storageLimitBytes = calculateStorageLimit(profile, user.email);
      const usedStorageBytes = profile?.storageUsedBytes || 0;

      if (user.email !== "business8281@gmail.com" && (usedStorageBytes + (targetFile.size || 0)) > storageLimitBytes) {
        Alert.alert("Storage Limit Exceeded", "You have exceeded your Cloud Vault storage capacity. Please upgrade your subscription.");
        return;
      }
    }

    setIsFeeding(true);
    setExtractingProgress(10);
    setFeedingStatus("Authenticating Blob Data...");

    try {
      let extractedText = "Media Object: Synchronized safely to Cloud Vault.";
      let secureUrl = "";
      let activeJobId: string | undefined = undefined;

      if (targetFile.isManualText) {
        extractedText = getMarkdownContent(targetFile.rawText || "");
        setFeedingStatus("Syncing Manual Text Nodes...");
      } else {
        const isImage = targetFile.mimeType.startsWith("image/");
        const isDocx = targetFile.name.toLowerCase().endsWith(".docx") || targetFile.name.toLowerCase().endsWith(".doc") || targetFile.mimeType.includes("wordprocessingml");
        const isPdf = targetFile.mimeType === "application/pdf" || targetFile.name.toLowerCase().endsWith(".pdf");

        // 1. Extract AI Text & Markdown Notes
        try {
          if (isImage) {
            setFeedingStatus("Reading Document with Vision AI...");
            setExtractingProgress(25);
            const b64 = await FileSystem.readFile(targetFile.uri.replace("file://", ""), 'base64');
            const ocrRes = await notesExtractOcr(`data:${targetFile.mimeType};base64,${b64}`);
            if (ocrRes) {
              extractedText = getMarkdownContent(ocrRes);
            }
            setExtractingProgress(70);
          } else if (isPdf || isDocx) {
            setFeedingStatus("Initializing Structural Analysis...");
            setExtractingProgress(15);
            const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(7)}`;
            activeJobId = jobId;

            const safeUri = await prepareFileForUpload(targetFile.uri, targetFile.name);
            const formData = new FormData();
            const fileKey = isDocx ? "document" : "pdf";
            formData.append(fileKey, {
              uri: safeUri,
              name: targetFile.name,
              type: targetFile.mimeType || (isDocx ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf")
            } as any);
            formData.append("job_id", jobId);
            formData.append("note_id", "");

            const endpoint = isDocx ? "/api/extract/advanced/docx" : "/api/extract/advanced/pdf";
            const token = await auth.currentUser?.getIdToken();

            // Fire background extraction request to FastAPI
            fetch(`${API_BASE_URL}${endpoint}`, {
              method: "POST",
              headers: {
                ...(token ? { "Authorization": `Bearer ${token}` } : {})
              },
              body: formData
            }).catch((err) => console.warn("Background extraction trigger warning:", err));

            // Await extraction job completion via Firestore real-time listener (matching Website)
            extractedText = await new Promise<string>((resolve, reject) => {
              let unsubscribe: () => void = () => {};
              const timeout = setTimeout(() => {
                unsubscribe();
                resolve("AI Extraction in progress. Notes will update automatically.");
              }, 180000);

              unsubscribe = onSnapshot(doc(db, "extraction_jobs", jobId), (docSnap) => {
                if (docSnap.exists()) {
                  const jobData = docSnap.data();
                  if (typeof jobData.progress === "number") {
                    setExtractingProgress(jobData.progress);
                  }
                  if (jobData.status) {
                    setFeedingStatus(jobData.status);
                  }
                  if (jobData.state === "Completed") {
                    clearTimeout(timeout);
                    unsubscribe();
                    const cleanMd = getMarkdownContent(jobData.extracted_text || "");
                    const aiTitle = deriveAiNoteTitleFromContent(cleanMd, cleanRawFilenameToTitle(targetFile.name));
                    if (aiTitle) {
                      setPageTitle(aiTitle);
                    }
                    resolve(cleanMd);
                  } else if (jobData.state === "Failed") {
                    clearTimeout(timeout);
                    unsubscribe();
                    reject(new Error(jobData.status || "Extraction failed in processing engine"));
                  }
                }
              });
            });
          }
        } catch (extractErr) {
          console.warn("AI Extraction error, falling back to safe note save:", extractErr);
          extractedText = "AI Extraction in background: Content will be available shortly.";
        }

        // Upload Physical Blob to Storage
        setFeedingStatus("Pushing Bytes to Vault Storage...");
        setExtractingProgress(90);
        secureUrl = await uploadNoteStorage(targetFile.uri, user.uid, targetFile.name);
      }

      setFeedingStatus("Synchronizing Cloud Matrices...");
      setExtractingProgress(98);
      const processedTags = hashtags.split(",").map((t) => t.trim()).filter(Boolean);

      const categoryType = CORE_SUBJECTS.includes(selectedSubject)
        ? "core"
        : OPTIONAL_SUBJECTS.includes(selectedSubject)
          ? "optional"
          : "other";

      const isStillExtracting = extractedText.includes("in progress") || extractedText.includes("background");
      await saveCloudNote({
        userId: user.uid,
        title: resolvedTitle,
        subject: selectedSubject,
        categoryType,
        type: targetFile.isManualText ? "text" : "file",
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

      setTimeout(() => {
        setActiveFile(null);
        setIsFeeding(false);
        setExtractingProgress(0);
      }, 2000);
    } catch (err: any) {
      Alert.alert("Feeding Failed", err.message);
      setIsFeeding(false);
      setExtractingProgress(0);
    }
  };

  const storageLimitBytes = calculateStorageLimit(profile, user?.email);
  const hasAccess = storageLimitBytes > 0;

  if (!hasAccess) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          {Platform.OS !== 'ios' && (
            <TouchableOpacity
              onPress={() => {
                if (navigation?.canGoBack && navigation.canGoBack()) {
                  navigation.goBack();
                } else {
                  navigation.navigate('Tabs');
                }
              }}
              style={styles.backBtn}
            >
              <Feather name="arrow-left" size={24} color="#2A2A2A" />
            </TouchableOpacity>
          )}
        </View>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, marginTop: -40 }}>
          <View style={{ backgroundColor: '#ffffff', padding: 30, borderRadius: 24, alignItems: 'center', width: '100%', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 8, elevation: 3, borderWidth: 1, borderColor: '#e2e8f0' }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#f8fafc', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
              <Feather name="lock" size={28} color="#64748b" />
            </View>
            <Text style={{ fontSize: 24, fontWeight: '800', color: '#1e293b', marginBottom: 12, textAlign: 'center' }}>Cloud Vault Locked</Text>
            <Text style={{ fontSize: 16, color: '#64748b', textAlign: 'center', marginBottom: 24, lineHeight: 22 }}>
              Free tier accounts do not receive Cloud Vault access. Unlock the Vault to extract PDFs and store your notes natively in the cloud.
            </Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('Upgrade')}
              style={{ backgroundColor: '#4f46e5', paddingVertical: 14, paddingHorizontal: 24, borderRadius: 12, width: '100%', alignItems: 'center' }}
            >
              <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 16 }}>Unlock for ₹199</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        {Platform.OS !== 'ios' && (
          <TouchableOpacity
            onPress={() => {
              if (navigation?.canGoBack && navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.navigate('Tabs');
              }
            }}
            style={styles.backBtn}
          >
            <Feather name="arrow-left" size={24} color="#2A2A2A" />
          </TouchableOpacity>
        )}
        <Text style={styles.headerTitle}>
          Upload to <Text style={{ color: "#F97316" }}>Cloud</Text>
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.subtitle}>
          Drop PDFs, Docs, or Images here to feed them directly into your assigned Cloud database using explicit dynamic hashtags and structural folders.
        </Text>

        {/* Primary Document Upload Workflow */}
        <DocumentUploadWorkflow
          authToken={authToken}
          controller={uploadController}
          onCompleted={handleWorkflowCompleted}
          onViewInVault={() => navigation.navigate("CloudVault")}
        />

        <View style={styles.uploadBox}>
          <View style={styles.uploadIconWrap}>
            <Feather name="upload-cloud" size={32} color="#8B5A2B" />
          </View>
          <Text style={styles.uploadTitle}>Stage Resources to Matrix</Text>
          <Text style={styles.uploadSubtitle}>Secure universal vault. Drag any resource or create text notes manually below.</Text>

          <View style={styles.uploadBtnRow}>
            <TouchableOpacity style={styles.browseBtn} onPress={pickDocument}>
              <Feather name="file" size={16} color="#2A2A2A" />
              <Text style={styles.browseBtnText}>Browse Files</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.browseBtn} onPress={pickImage}>
              <Feather name="image" size={16} color="#2A2A2A" />
              <Text style={styles.browseBtnText}>Gallery</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.textNoteBtn} onPress={() => setIsTextNoteModalOpen(true)}>
            <Feather name="edit-3" size={16} color="#fff" />
            <Text style={styles.textNoteBtnText}>Create Text Note</Text>
          </TouchableOpacity>
        </View>

        {stagedFiles.length > 0 && (
          <View style={styles.stagedSection}>
            <View style={styles.stagedHeader}>
              <View style={styles.stagedTitleRow}>
                <Feather name="folder-plus" size={18} color="#F97316" />
                <Text style={styles.stagedTitle}>Staged Nodes ({stagedFiles.length})</Text>
              </View>
              <TouchableOpacity onPress={() => setStagedFiles([])}>
                <Text style={styles.clearAllText}>CLEAR ALL</Text>
              </TouchableOpacity>
            </View>

            {stagedFiles.map((file, idx) => {
              const isImage = file.mimeType.startsWith("image/");
              return (
                <View key={idx} style={styles.fileCard}>
                  <View style={styles.fileCardTop}>
                    <View style={styles.fileInfoRow}>
                      <View style={[styles.fileIconBox, isImage ? { backgroundColor: "#EEF2FF", borderColor: "#C7D2FE" } : { backgroundColor: "#FDF4ED", borderColor: "rgba(249,115,22,0.2)" }]}>
                        <Feather name={isImage ? "image" : "file-text"} size={20} color={isImage ? "#6366F1" : "#F97316"} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.fileName} numberOfLines={1}>{file.name}</Text>
                        <Text style={styles.fileSize}>{(file.size / 1024 / 1024).toFixed(2)} MB</Text>
                      </View>
                    </View>
                    <TouchableOpacity onPress={() => setStagedFiles((prev) => prev.filter((_, i) => i !== idx))}>
                      <Feather name="x" size={20} color="#A89F91" />
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity style={styles.feedBtn} onPress={() => openIntegrationModal(file)}>
                    <Text style={styles.feedBtnText}>Feed To Cloud Target</Text>
                    <Feather name="book-open" size={16} color="#2E4A35" />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Manual Note Modal */}
      {isTextNoteModalOpen && (
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalWrap}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <Feather name="pen-tool" size={20} color="#F97316" />
                <Text style={styles.modalTitleText}>Create Manual Note</Text>
              </View>
              <TouchableOpacity onPress={() => setIsTextNoteModalOpen(false)}>
                <Feather name="x" size={24} color="#A89F91" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              <Text style={styles.inputLabel}>NOTE TITLE</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Personal Summary on Polity"
                value={newTextNoteTitle}
                onChangeText={setNewTextNoteTitle}
                placeholderTextColor="#A89F91"
              />

              <View style={styles.tabRow}>
                <TouchableOpacity
                  onPress={() => setTextNoteTab("write")}
                  style={[styles.tabBtn, textNoteTab === "write" && styles.tabBtnActive]}
                >
                  <Feather name="edit-2" size={13} color={textNoteTab === "write" ? "#F97316" : "#8B5A2B"} />
                  <Text style={[styles.tabBtnText, textNoteTab === "write" && styles.tabBtnTextActive]}>Write</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setTextNoteTab("preview")}
                  style={[styles.tabBtn, textNoteTab === "preview" && styles.tabBtnActive]}
                >
                  <Feather name="eye" size={13} color={textNoteTab === "preview" ? "#F97316" : "#8B5A2B"} />
                  <Text style={[styles.tabBtnText, textNoteTab === "preview" && styles.tabBtnTextActive]}>Preview Markdown</Text>
                </TouchableOpacity>
              </View>

              {textNoteTab === "write" ? (
                <>
                  <Text style={styles.inputLabel}>CONTENT MATRIX (MARKDOWN SUPPORTED)</Text>
                  <TextInput
                    style={[styles.textInput, styles.textArea]}
                    placeholder="Type your notes here in Markdown...\n\n# Key Headings\n**Bold concepts**\n- Bullet lists"
                    value={newTextNoteContent}
                    onChangeText={setNewTextNoteContent}
                    multiline
                    textAlignVertical="top"
                    placeholderTextColor="#A89F91"
                  />
                </>
              ) : (
                <View style={styles.previewBox}>
                  <Markdown style={rawNoteMdStyles}>
                    {getMarkdownContent(newTextNoteContent || "*No content entered yet. Switch to the Write tab to begin.*")}
                  </Markdown>
                </View>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsTextNoteModalOpen(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.actionBtn, { backgroundColor: "#F97316" }]} onPress={createManualTextNote}>
                  <Text style={styles.actionBtnText}>Add to Staging Array</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </View>
      )}

      {/* Feed Integration Modal */}
      {activeFile && (
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalWrap}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitleText}>Configure Cloud Node Metadata</Text>
              <TouchableOpacity onPress={() => !isFeeding && setActiveFile(null)}>
                <Feather name="x" size={24} color="#A89F91" />
              </TouchableOpacity>
            </View>

            {!feedSuccess ? (
              <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
                <View style={styles.activeFileBadge}>
                  <Feather name="file" size={16} color="#F97316" />
                  <Text style={styles.activeFileName} numberOfLines={1}>{activeFile.name}</Text>
                </View>

                <Text style={styles.inputLabel}>IDENTIFIER MAP</Text>
                <TextInput
                  style={styles.textInput}
                  value={pageTitle}
                  onChangeText={setPageTitle}
                  placeholderTextColor="#A89F91"
                />

                <Text style={styles.inputLabel}>HASHTAG VECTORS (OPTIONAL)</Text>
                <TextInput
                  style={styles.textInput}
                  value={hashtags}
                  onChangeText={setHashtags}
                  placeholder="#UPSC, #History, #Exam..."
                  placeholderTextColor="#A89F91"
                />
                <Text style={styles.helperText}>Tracking tags strictly separated by commas.</Text>

                <Text style={styles.inputLabel}>SUBJECT FOLDER PIPELINE</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.subjectScroll}>
                  {CORE_SUBJECTS.map((sub) => (
                    <TouchableOpacity
                      key={sub}
                      style={[styles.subjectPill, selectedSubject === sub && styles.subjectPillActive]}
                      onPress={() => setSelectedSubject(sub)}
                    >
                      <Text style={[styles.subjectPillText, selectedSubject === sub && styles.subjectPillTextActive]}>{sub}</Text>
                    </TouchableOpacity>
                  ))}
                  {OPTIONAL_SUBJECTS.map((sub) => (
                    <TouchableOpacity
                      key={sub}
                      style={[styles.subjectPill, selectedSubject === sub && styles.subjectPillActive, { borderColor: "#6366F1" }]}
                      onPress={() => setSelectedSubject(sub)}
                    >
                      <Text style={[styles.subjectPillText, selectedSubject === sub && { color: "#fff" }]}>{sub}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <View style={[styles.modalActions, { marginTop: 20 }]}>
                  <TouchableOpacity style={styles.cancelBtn} onPress={() => setActiveFile(null)} disabled={isFeeding}>
                    <Text style={styles.cancelBtnText}>Abort Sequence</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.actionBtn,
                      { backgroundColor: "#F97316" },
                      (isFeeding || !pageTitle.trim()) && { opacity: 0.55 },
                    ]}
                    onPress={() => finalizeFeed()}
                    disabled={isFeeding || !pageTitle.trim()}
                  >
                    {isFeeding ? (
                      <ExtractionLoader statusText={feedingStatus || "Uploading to Cloud Vault... Please wait"} progress={extractingProgress} color="#fff" size={24} />
                    ) : (
                      <Text style={styles.actionBtnText}>Initialize Cloud Feeding</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </ScrollView>
            ) : (
              <View style={styles.successBox}>
                <View style={styles.successIconBox}>
                  <Feather name="check-circle" size={32} color="#2E4A35" />
                </View>
                <Text style={styles.successTitle}>Nodes Feed Successfully!</Text>
                <Text style={styles.successSubtitle}>Target explicitly secured in Cloud Arrays.</Text>
              </View>
            )}
          </KeyboardAvoidingView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FDFCFB" },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingBottom: 16 },
  backBtn: { marginRight: 12 },
  headerTitle: { fontSize: 28, fontFamily: "Inter_900Black", color: "#2A2A2A" },
  scroll: { paddingHorizontal: 20, paddingBottom: 40 },
  subtitle: { fontSize: 13, fontFamily: "Inter_500Medium", color: "rgba(139,90,43,0.8)", marginBottom: 24, lineHeight: 20 },
  uploadBox: {
    backgroundColor: "rgba(243,239,233,0.4)",
    borderWidth: 2,
    borderColor: "#D1C8B8",
    borderStyle: "dashed",
    borderRadius: 24,
    padding: 32,
    alignItems: "center",
    marginBottom: 32,
  },
  uploadIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E5E0D8",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  uploadTitle: { fontSize: 18, fontFamily: "Inter_900Black", color: "#2A2A2A", marginBottom: 8 },
  uploadSubtitle: { fontSize: 13, fontFamily: "Inter_500Medium", color: "#8B5A2B", textAlign: "center", marginBottom: 24 },
  uploadBtnRow: { flexDirection: "row", gap: 12, marginBottom: 12 },
  browseBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#D1C8B8",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  browseBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#2A2A2A" },
  textNoteBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F97316",
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  textNoteBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },
  stagedSection: { marginTop: 8 },
  stagedHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  stagedTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  stagedTitle: { fontSize: 18, fontFamily: "Inter_900Black", color: "#2A2A2A" },
  clearAllText: { fontSize: 11, fontFamily: "Inter_700Bold", color: "#A89F91", letterSpacing: 0.5 },
  fileCard: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E5E0D8",
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
  },
  fileCardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  fileInfoRow: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1, paddingRight: 8 },
  fileIconBox: { width: 42, height: 42, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  fileName: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#2A2A2A" },
  fileSize: { fontSize: 11, fontFamily: "Inter_500Medium", color: "rgba(139,90,43,0.6)", marginTop: 2 },
  feedBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#EEF9F0",
    borderWidth: 1,
    borderColor: "#D1E8D5",
    paddingVertical: 12,
    borderRadius: 12,
  },
  feedBtnText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#2E4A35" },
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    zIndex: 99,
  },
  modalWrap: {
    backgroundColor: "#fff",
    borderRadius: 24,
    width: "100%",
    maxHeight: "85%",
    borderWidth: 1,
    borderColor: "#D1C8B8",
    overflow: "hidden",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E0D8",
    backgroundColor: "#FDFCFB",
  },
  modalTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  modalTitleText: { fontSize: 18, fontFamily: "Inter_900Black", color: "#2A2A2A" },
  modalBody: { padding: 20 },
  inputLabel: { fontSize: 11, fontFamily: "Inter_900Black", color: "#8B5A2B", letterSpacing: 0.5, marginBottom: 8 },
  textInput: {
    backgroundColor: "#F3EFE9",
    borderWidth: 1,
    borderColor: "#E5E0D8",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    color: "#2A2A2A",
    marginBottom: 16,
  },
  textArea: { height: 160, textAlignVertical: "top" },
  previewBox: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E5E0D8",
    borderRadius: 14,
    padding: 16,
    minHeight: 160,
    maxHeight: 240,
    marginBottom: 16,
  },
  tabRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
    backgroundColor: "#F3EFE9",
    padding: 4,
    borderRadius: 12,
  },
  tabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
  },
  tabBtnActive: {
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  tabBtnText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    color: "#8B5A2B",
  },
  tabBtnTextActive: {
    fontFamily: "Inter_700Bold",
    color: "#F97316",
  },
  helperText: { fontSize: 11, fontFamily: "Inter_500Medium", color: "#A89F91", marginTop: -10, marginBottom: 16 },
  activeFileBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FDF4ED",
    borderWidth: 1,
    borderColor: "rgba(249,115,22,0.2)",
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  activeFileName: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#8B5A2B", flex: 1 },
  subjectScroll: { flexDirection: "row", marginBottom: 20 },
  subjectPill: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#F3EFE9",
    borderWidth: 1,
    borderColor: "#E5E0D8",
    marginRight: 8,
  },
  subjectPillActive: { backgroundColor: "#F97316", borderColor: "#F97316" },
  subjectPillText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: "#2A2A2A" },
  subjectPillTextActive: { color: "#fff", fontFamily: "Inter_700Bold" },
  modalActions: { flexDirection: "row", gap: 12, marginTop: 8 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#64748B" },
  actionBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  actionBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },
  successBox: { padding: 32, alignItems: "center", justifyContent: "center" },
  successIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#EEF9F0",
    borderWidth: 4,
    borderColor: "#D1E8D5",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  successTitle: { fontSize: 20, fontFamily: "Inter_900Black", color: "#2E4A35", marginBottom: 6 },
  successSubtitle: { fontSize: 13, fontFamily: "Inter_500Medium", color: "#4E7658" },
});
