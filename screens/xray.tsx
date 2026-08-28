import { useState, useEffect } from "react";
import {
  Platform, View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  ScrollView,
  Modal,
  Alert,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import Feather from 'react-native-vector-icons/Feather';

import { LinearGradient } from 'react-native-linear-gradient';
import DocumentPicker from 'react-native-document-picker';
import { launchImageLibrary } from 'react-native-image-picker';
import * as FileSystem from 'react-native-fs';
import Markdown from "react-native-markdown-display";
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = {
  impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'),
  selectionAsync: () => ReactNativeHapticFeedback.trigger('selection'),
  notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess')
};

import { useColors } from "@/hooks/useColors";

function formatPrelimsPractice(practice: any): string {
  if (!practice) return "";
  if (typeof practice === "string") return practice;
  if (Array.isArray(practice)) {
    return practice.map((mcq: any, idx: number) => {
      if (typeof mcq === "string") return mcq;
      const q = mcq.question || mcq.title || "";
      const opts = mcq.options || {};
      const optStr = typeof opts === "object" && opts !== null
        ? Object.entries(opts).map(([k, v]) => `**(${k.toUpperCase()})** ${v}`).join("\n")
        : String(opts);
      const ans = mcq.answer ? `\n\n**Answer:** (${String(mcq.answer).toUpperCase()})` : "";
      const exp = mcq.explanation ? `\n**Explanation:** ${mcq.explanation}` : "";
      return `**Q${idx + 1}. ${q}**\n\n${optStr}${ans}${exp}`;
    }).join("\n\n---\n\n");
  }
  return String(practice);
}

function formatReferences(refs: any): string {
  if (!refs) return "";
  if (typeof refs === "string") return refs;
  if (Array.isArray(refs)) {
    return refs.map((r: any) => `- ${r}`).join("\n");
  }
  return String(refs);
}
import { CircularProgress } from "@/components/ui";
import { auth, db } from "@/lib/firebase";
import { getStorage, ref, uploadBytes } from "firebase/storage";
import { doc, onSnapshot } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { uploadDocumentAPI, xrayProcessFileAPI } from "@/lib/api";
import cacheManager from "@/lib/cacheManager";

export default function XRayScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  const [selectedFile, setSelectedFile] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [simulatedProgress, setSimulatedProgress] = useState(0);

  useEffect(() => {
    let interval: any;
    if (isUploading) {
      setSimulatedProgress(0);
      interval = setInterval(() => {
        setSimulatedProgress((p) => {
          if (p >= 95) return 95;
          return p + Math.random() * 5;
        });
      }, 500);
    } else {
      setSimulatedProgress(100);
    }
    return () => clearInterval(interval);
  }, [isUploading]);
  const [parsedData, setParsedData] = useState<any | null>(null);
  const [textReadyData, setTextReadyData] = useState<any | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [explainModalVisible, setExplainModalVisible] = useState(false);
  const [explainingSentence, setExplainingSentence] = useState<string | null>(null);
  const [explanation, setExplanation] = useState<string | null>(null);

  const CORE_SUBJECTS = ["Polity", "History", "Economy", "Geography", "Environment", "Science"];
  const [subject, setSubject] = useState(CORE_SUBJECTS[0]);

  const getSubjectHistoryLabel = () => {
    const s = (subject || "History").toLowerCase();
    if (s === "polity") return "Constitutional Evolution";
    if (s === "economy") return "Economic Background";
    if (s === "geography") return "Geographical Context";
    if (s === "environment") return "Environmental Context";
    if (s === "science") return "Scientific Background";
    return "Historical Context";
  };

  async function handlePickImage() {
    try {
      const result = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        quality: 1,
        presentationStyle: 'fullScreen',
      });

      if (!result.didCancel && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        let finalName = asset.fileName || "scan.jpg";
        if (!finalName.includes(".")) {
          finalName = `${finalName}.jpg`;
        }

        setSelectedFile({
          uri: asset.uri || '',
          name: finalName,
          type: "image/jpeg",
        });
        Haptics.notificationAsync();
      }
    } catch (err) {
      Alert.alert("Error", "Could not pick image.");
    }
  }

  async function handlePickDocument() {
    try {
      const res = await DocumentPicker.pick({
        type: [DocumentPicker.types.pdf],
        copyTo: 'cachesDirectory',
      });
      if (res && res[0]) {
        const file = res[0];
        setSelectedFile({
          uri: file.fileCopyUri || file.uri,
          name: file.name || "document.pdf",
          type: file.type || "application/pdf",
        });
        Haptics.notificationAsync();
      }
    } catch (err) {
      Alert.alert("Error", "Could not pick document.");
    }
  }

  async function triggerAnalysis() {
    if (!selectedFile) return;

    try {
      Haptics.impactAsync();
      setIsUploading(true);

      const user = auth.currentUser;
      if (!user) {
        Alert.alert("Error", "You must be logged in to use the X-Ray Reader.");
        setIsUploading(false);
        return;
      }

      // Check File-Level X-Ray Cache
      const fileCacheKey = `xray_file_analysis_v4_${user.uid}_${selectedFile.name}_${subject || 'gen'}`;
      let apiResponse = await cacheManager.get<any>(fileCacheKey);

      if (apiResponse && apiResponse.deep_dive && apiResponse.deep_dive.includes("I couldn't find relevant information")) {
        apiResponse = null;
        await cacheManager.remove(fileCacheKey);
      }

      if (!apiResponse) {
        // Cloud Analysis: Upload to FastAPI Backend
        apiResponse = await xrayProcessFileAPI(
          selectedFile.uri,
          selectedFile.name,
          selectedFile.type,
          subject
        );
        if (apiResponse) {
          await cacheManager.set(fileCacheKey, apiResponse, 7 * 24 * 60 * 60 * 1000);
        }
      }

      setParsedData(apiResponse);
      setTextReadyData({ extractedSentences: [apiResponse.extracted_text || apiResponse.sentenceExtracted] });
      setModalVisible(true);
      setIsUploading(false);
      Haptics.notificationAsync();

    } catch (err: any) {
      Alert.alert("Upload Failed", err.message || "Could not upload file to X-Ray Cloud Engine.");
      setIsUploading(false);
    }
  }

  async function explainSentence(sentence: string) {
    Haptics.selectionAsync();
    setExplainingSentence(sentence);
    setExplanation(null);
    setExplainModalVisible(true);

    try {
      const functions = getFunctions();
      const explainCall = httpsCallable(functions, 'xraySentenceExplain');
      const result = await explainCall({
        sentence,
        subject,
        surroundingContext: textReadyData?.extractedText?.substring(0, 500)
      }) as any;
      setExplanation(result.data.explanation);
      Haptics.notificationAsync();
    } catch (e: any) {
      setExplanation("Failed to load explanation: " + e.message);
    }
  }

  return (
    <View style={[s.root, { backgroundColor: colors.background, paddingTop: insets.top }]}>

      <ScrollView contentContainerStyle={s.scroll}>
        {/* Header */}
        <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
          {Platform.OS !== 'ios' && (
            <TouchableOpacity
              onPress={() => {
                if (navigation?.canGoBack && navigation.canGoBack()) {
                  navigation.goBack();
                } else {
                  navigation.navigate('Tabs');
                }
              }}
              style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, marginBottom: 16 }}
            >
              <Feather name="arrow-left" size={20} color={colors.foreground} />
            </TouchableOpacity>
          )}
          <View style={s.header}>
            <View style={[s.iconBox, { backgroundColor: colors.primary }]}>
              <Feather name="aperture" size={24} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <View style={s.badgeWrap}>
                <Text style={s.badgeText}>SMART SCANNER TOOL</Text>
              </View>
              <Text style={[s.title, { color: colors.foreground }]}>X-Ray Matrix</Text>
              <Text style={[s.sub, { color: colors.mutedForeground }]}>
                Upload a snapshot of any textbook page to receive an instant mentorship analysis.
              </Text>
            </View>
          </View>
        </View>

        {/* Subject Selector */}
        <View style={{ paddingHorizontal: 20, marginBottom: 20 }}>
          <Text style={{ fontSize: 14, color: colors.foreground, marginBottom: 10 }}>Select Agent</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {CORE_SUBJECTS.map(subj => {
              const isSelected = subject === subj;
              return (
                <TouchableOpacity
                  key={subj}
                  style={[
                    s.subjectChip,
                    {
                      backgroundColor: isSelected ? colors.primary : colors.card,
                      borderColor: isSelected ? colors.primary : colors.border
                    }
                  ]}
                  onPress={() => setSubject(subj)}
                >
                  <Text style={[s.subjectChipText, { color: isSelected ? "#fff" : colors.mutedForeground }]}>{subj}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Upload Card */}
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.cardIconWrap}>
            <Feather name="upload-cloud" size={32} color={colors.primary} />
          </View>
          <Text style={[s.cardTitle, { color: colors.foreground }]}>Deploy Source Material</Text>
          <Text style={[s.cardSub, { color: colors.mutedForeground }]}>
            Accepts PDF references or Camera Snippets
          </Text>

          <View style={s.btnRow}>
            <TouchableOpacity style={[s.actionBtn, { backgroundColor: colors.primary }]} onPress={handlePickImage}>
              <Feather name="image" size={16} color="#fff" />
              <Text style={s.actionBtnText}>Pick Image</Text>
            </TouchableOpacity>

            <TouchableOpacity style={[s.actionBtn, { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }]} onPress={handlePickDocument}>
              <Feather name="file-text" size={16} color={colors.foreground} />
              <Text style={[s.actionBtnText, { color: colors.foreground }]}>Pick PDF</Text>
            </TouchableOpacity>
          </View>

          {selectedFile && (
            <View style={[s.previewBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Feather name="check-circle" size={20} color="#10B981" />
              <Text style={[s.fileName, { color: colors.foreground }]} numberOfLines={1}>
                {selectedFile.name}
              </Text>
            </View>
          )}

          {selectedFile && (
            <TouchableOpacity
              style={[s.analyzeBtn, { backgroundColor: colors.primary }]}
              onPress={triggerAnalysis}
              disabled={isUploading}
            >
              {isUploading ? (
                <View style={{ marginVertical: 10, alignItems: 'center' }}>
                  <CircularProgress progress={simulatedProgress} size={35} />
                </View>
              ) : (
                <Feather name="cpu" size={18} color="#fff" />
              )}
              <Text style={s.analyzeBtnText}>
                {isUploading ? "Constructing Matrix... (this takes a moment)" : "Execute Analysis"}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Info */}
        <View style={[s.infoCard, { overflow: 'hidden' }]}>
          <LinearGradient
            colors={["#312E81", "#1E1B4B"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={s.infoRow}>
            <Feather name="info" size={18} color="#A5B4FC" />
            <Text style={s.infoTitle}>How to Use</Text>
          </View>
          <Text style={s.infoDesc}>
            Take a clear photo of your NCERT or UPSC textbook. Our semantic engine will read the text, find context in current affairs, and generate actionable prelims questions!
          </Text>
        </View>
      </ScrollView>

      {/* Result Modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          setModalVisible(false);
          setParsedData(null);
          setTextReadyData(null);
        }}
      >
        <SafeAreaView style={[s.modalRoot, { backgroundColor: colors.background }]} edges={["top"]}>
          <View style={[s.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[s.modalTitle, { color: colors.foreground }]}>Matrix Analysis</Text>
            <TouchableOpacity onPress={() => setModalVisible(false)} style={s.closeBtn}>
              <Feather name="x" size={24} color={colors.foreground} />
            </TouchableOpacity>
          </View>
          <ScrollView style={s.modalScroll} contentContainerStyle={s.modalContent}>

            {/* 1. Show Target Sequence */}
            {textReadyData?.extractedSentences && textReadyData.extractedSentences[0] && (
              <View style={s.targetSequenceBox}>
                <Text style={s.targetSequenceTitle}>TARGET SEQUENCE</Text>
                <Text style={s.targetSequenceText} numberOfLines={3} ellipsizeMode="tail">
                  "{textReadyData.extractedSentences[0]}"
                </Text>
              </View>
            )}

            {/* 2. Show spinner if waiting for FULL ANALYSIS */}
            {!parsedData && textReadyData && (
              <View style={s.waitingBox}>
                <ActivityIndicator color={colors.primary} size="small" />
                <Text style={[s.waitingText, { color: colors.primary }]}>Synthesizing Deep Dive Analysis...</Text>
              </View>
            )}

            {/* 3. Show Final Analysis once available */}
            {parsedData && (
              <View style={s.analysisContainer}>
                <Text style={[s.sectionTitle, { color: colors.foreground, marginTop: 24, marginBottom: 12 }]}>Analysis Results</Text>
                <Markdown style={{ body: { color: colors.foreground, fontSize: 16, lineHeight: 24 } }}>
                  {parsedData.content || parsedData.analysis ||
                    [
                      parsedData.deep_dive && `## 🔍 Deep Depth\n${parsedData.deep_dive}`,
                      parsedData.current_affairs && `## 📰 Context\n${parsedData.current_affairs}`,
                      parsedData.prelims_practice && `## 📝 Prelims Practice MCQs\n${formatPrelimsPractice(parsedData.prelims_practice)}`,
                      parsedData.history && `## ⏳ ${getSubjectHistoryLabel()}\n${parsedData.history}`,
                      parsedData.references && `## 📚 References\n${formatReferences(parsedData.references)}`
                    ].filter(Boolean).join('\n\n---\n\n') || "Analysis completed, but no detailed insights were returned by the engine."}
                </Markdown>
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Sentence Explanation Modal */}
      <Modal
        visible={explainModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setExplainModalVisible(false)}
      >
        <View style={s.explainOverlay}>
          <View style={[s.explainCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <View style={s.explainHeader}>
              <Feather name="book-open" size={20} color={colors.primary} />
              <Text style={[s.explainTitle, { color: colors.foreground }]}>Sentence Mentorship</Text>
              <TouchableOpacity onPress={() => setExplainModalVisible(false)} style={s.closeBtn}>
                <Feather name="x" size={20} color={colors.foreground} />
              </TouchableOpacity>
            </View>

            <View style={s.explainQuoteBox}>
              <Text style={[s.explainQuote, { color: colors.mutedForeground }]}>"{explainingSentence}"</Text>
            </View>

            <ScrollView style={s.explainContentScroll}>
              {!explanation ? (
                <View style={s.explainLoading}>
                  <ActivityIndicator color={colors.primary} size="large" />
                  <Text style={[s.explainLoadingText, { color: colors.primary }]}>Fetching mentorship breakdown...</Text>
                </View>
              ) : (
                <Markdown style={{ body: { color: colors.foreground, fontSize: 15, lineHeight: 24 } }}>
                  {explanation}
                </Markdown>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 20, gap: 24, paddingBottom: 40 },
  header: { flexDirection: "row", gap: 16, alignItems: "center" },
  iconBox: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#4F46E5",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
  },
  badgeWrap: {
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    alignSelf: "flex-start",
    marginBottom: 6,
    borderWidth: 1,
    borderColor: "#C7D2FE",
  },
  badgeText: { fontSize: 10, color: "#4338CA", letterSpacing: 0.5 },
  title: { fontSize: 26, letterSpacing: -0.5 },
  sub: { fontSize: 13, marginTop: 4, maxWidth: "90%", lineHeight: 20 },

  card: {
    borderWidth: 1,
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
  },
  cardIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#F1F5F9",
  },
  cardTitle: { fontSize: 20, marginBottom: 4 },
  cardSub: { fontSize: 13, textAlign: "center", marginBottom: 24 },
  btnRow: { flexDirection: "row", gap: 12, width: "100%" },
  actionBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  actionBtnText: { color: "#fff", fontSize: 15, },
  previewBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: 12,
    borderRadius: 12,
    marginTop: 24,
    borderWidth: 1,
  },
  fileName: {
    fontSize: 14,
    lineHeight: 22,
  },
  subjectChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  subjectChipText: {
    fontSize: 13,
  },
  analyzeBtn: {
    width: "100%",
    height: 54,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 16,
  },
  analyzeBtnText: { color: "#fff", fontSize: 16, },

  infoCard: {
    borderRadius: 20,
    padding: 20,
  },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  infoTitle: { color: "#A5B4FC", fontSize: 13, textTransform: "uppercase", letterSpacing: 1 },
  infoDesc: { color: "#E0E7FF", fontSize: 14, lineHeight: 22 },

  modalRoot: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 18, },
  closeBtn: { padding: 4 },
  modalScroll: { flex: 1 },
  modalContent: { padding: 20, paddingBottom: 60 },

  targetSequenceBox: {
    backgroundColor: "#312E81",
    padding: 16,
    borderRadius: 12,
    marginBottom: 20,
    marginTop: 8,
  },
  sectionTitle: { fontSize: 20, },
  sectionSub: { fontSize: 13, marginBottom: 16, marginTop: 4 },
  targetSequenceTitle: {
    color: "#A5B4FC",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 8,
  },
  targetSequenceText: {
    color: "#E0E7FF",
    fontSize: 15,
    fontStyle: "italic",
    lineHeight: 24,
  },
  waitingBox: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, backgroundColor: "rgba(79, 70, 229, 0.1)", borderRadius: 12, marginTop: 12 },
  waitingText: { fontSize: 14, },
  analysisContainer: { marginTop: 12 },

  explainOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: 20 },
  explainCard: { borderRadius: 24, padding: 20, borderWidth: 1, maxHeight: "80%", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  explainHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 },
  explainTitle: { flex: 1, fontSize: 18, },
  explainQuoteBox: { backgroundColor: "rgba(0,0,0,0.03)", padding: 12, borderRadius: 12, borderLeftWidth: 4, borderLeftColor: "#4F46E5", marginBottom: 16 },
  explainQuote: { fontSize: 14, fontStyle: "italic", lineHeight: 20 },
  explainContentScroll: { flexGrow: 0 },
  explainLoading: { alignItems: "center", justifyContent: "center", paddingVertical: 40, gap: 16 },
  explainLoadingText: { fontSize: 14, },
});
