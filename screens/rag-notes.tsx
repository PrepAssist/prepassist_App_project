import React, { useState, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from 'react-native-vector-icons/Feather';
import Markdown from "react-native-markdown-display";
import ReactNativeHapticFeedback from "react-native-haptic-feedback";
const Haptics = { 
  impactAsync: () => ReactNativeHapticFeedback.trigger("impactLight"), 
  notificationAsync: () => ReactNativeHapticFeedback.trigger("notificationSuccess"), 
  selectionAsync: () => ReactNativeHapticFeedback.trigger("selection") 
};

import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";
import { useApp, CORE_SUBJECTS } from "@/contexts/AppContext";
import { notesGenerateAPI, notesSeedAPI } from "@/lib/api";
import { saveCloudNote, fetchCloudNotes } from "@/lib/cloud_notes";
import { auth, db } from "@/lib/firebase";
import { doc, updateDoc, increment } from "firebase/firestore";
import { bm25Retrieve } from "@/lib/ai";

export default function RAGNotesScreen() {
  const navigation = useNavigation<any>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { addTrackerNote, trackerNotes, updateTrackerNote } = useApp();

  const [query, setQuery] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<string>("Polity");
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; content: string; sources?: string[]; sourceNotes?: any[] }[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);

  const [ingestText, setIngestText] = useState("");
  const [isSeeding, setIsSeeding] = useState(false);

  const scrollViewRef = useRef<ScrollView>(null);

  const handleGenerate = async () => {
    if (!query.trim() || isGenerating) return;

    if (!user || !user.uid) {
      Alert.alert("Authentication Required", "Please log in to generate study notes.");
      return;
    }

    if (profile && profile.credits !== undefined && profile.credits < 4) {
      Alert.alert(
        "Insufficient AI Credits",
        "Note Synthesis requires 4 AI Credits. Please upgrade to continue.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Upgrade", onPress: () => navigation.navigate("Pricing" as never) }
        ]
      );
      return;
    }

    const userQ = query.trim();
    setMessages(prev => [...prev, { role: "user", content: userQ }]);
    setQuery("");
    setIsGenerating(true);

    try {
      Haptics.impactAsync();

      // Fetch cloud notes for local reference matching
      const vaultNotes = await fetchCloudNotes(user.uid).catch(() => []);
      const allSearchableNotes = vaultNotes.filter(n => !n.content?.includes("AI Extraction Offline"));
      const chunks = allSearchableNotes.map(n => n.title + "\n" + (n.content || ""));
      const bestChunks = bm25Retrieve(chunks, userQ, 4);
      const matchedVaultNotes = allSearchableNotes.filter(n => bestChunks.includes(n.title + "\n" + (n.content || "")));
      const sourceTitles = matchedVaultNotes.map(n => n.title);

      // Call Extractor LangChain RAG Generation API
      const result = await notesGenerateAPI(userQ, selectedSubject, 5);
      let resultText = result.markdownContext || result.resultText || result.text || "";
      
      resultText = resultText.replace(/^```[a-z]*\n/i, "").replace(/\n```$/, "").trim();
      if (!resultText) throw new Error("AI Returned Null Output Mapping");

      if (auth.currentUser) {
        await updateDoc(doc(db, "users", auth.currentUser.uid), {
          credits: increment(-4)
        }).catch(() => {});
      }

      setMessages(prev => [...prev, { role: "assistant", content: resultText, sources: sourceTitles, sourceNotes: matchedVaultNotes }]);
      Haptics.notificationAsync();

    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to generate study notes.");
      setMessages(prev => [...prev, { role: "assistant", content: `[Generation Error: ${err.message}]` }]);
    } finally {
      setIsGenerating(false);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 250);
    }
  };

  const handleSeed = async () => {
    if (!ingestText.trim() || isSeeding) return;
    setIsSeeding(true);
    try {
      Haptics.impactAsync();
      await notesSeedAPI(ingestText.trim(), "Custom User Context");
      setIngestText("");
      Alert.alert("Success", "Knowledge added to your AI Knowledge Base successfully.");
      Haptics.notificationAsync();
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to add custom knowledge.");
    } finally {
      setIsSeeding(false);
    }
  };

  const handleSaveToTracker = async (content: string, userQuery: string, sourceNotes: any[]) => {
    const subject = selectedSubject || "Polity";
    const titleText = `RAG: ${userQuery.substring(0, 32)}...`;
    
    const updatesList = sourceNotes.map(sn => ({
      id: sn.id || "src_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: sn.title,
      source: sn.isStaged ? "Raw Uploads Match" : "Core Notes Match",
      date: new Date().toISOString(),
      excerpt: sn.content ? (sn.content.substring(0, 300) + "...") : "No content",
      content: sn.content || ""
    }));

    const hasUpdates = updatesList.length > 0;

    // Save locally
    addTrackerNote({
      title: titleText,
      subject: subject,
      content: content,
      tags: ["RAG", "AI Note"],
      isStarred: true,
      hasUpdates,
      updatesList
    });

    // Save to Cloud Vault
    if (user) {
      saveCloudNote({
        userId: user.uid,
        title: titleText,
        subject: subject,
        categoryType: 'core',
        type: 'text',
        content: content,
        tags: ["RAG", "AI Note"],
        isStaged: false,
        hasUpdates,
        updatesList
      }).catch(console.warn);
    }
    
    Haptics.notificationAsync();
    Alert.alert("Saved", "Successfully saved note to your Notes Tracker.");
  };

  return (
    <View style={[s.root, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      
      {/* Header */}
      <View style={[s.header, { borderBottomColor: colors.border, backgroundColor: colors.card }]}>
        <View style={s.headerTitleRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
            <Feather name="arrow-left" size={20} color={colors.foreground} />
          </TouchableOpacity>
          <View style={[s.iconBox, { backgroundColor: colors.primary }]}>
            <Feather name="book-open" size={20} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.title, { color: colors.foreground }]}>RAG Study Notes AI</Text>
            <Text style={[s.sub, { color: colors.mutedForeground }]}>Smart Knowledge Base Synthesis</Text>
          </View>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 50 : 0}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Instructions Box */}
          <View style={[s.instructionsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Feather name="cpu" size={16} color={colors.primary} />
              <Text style={[s.instTitle, { color: colors.foreground }]}>Knowledge Synthesis Engine</Text>
            </View>
            <Text style={[s.instDesc, { color: colors.mutedForeground }]}>
              Cross-references your Knowledge Vault and verified reference materials to generate comprehensive UPSC study notes.
            </Text>

            {/* Subject Selector */}
            <View style={{ marginTop: 8 }}>
              <Text style={{ fontSize: 11, color: colors.mutedForeground, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
                Select Subject Context
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {CORE_SUBJECTS.map(subj => {
                  const isSelected = selectedSubject === subj;
                  return (
                    <TouchableOpacity
                      key={subj}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 7,
                        borderRadius: 18,
                        borderWidth: 1,
                        backgroundColor: isSelected ? colors.primary : colors.background,
                        borderColor: isSelected ? colors.primary : colors.border
                      }}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setSelectedSubject(subj);
                      }}
                    >
                      <Text style={{ fontSize: 12, color: isSelected ? "#fff" : colors.foreground, fontWeight: isSelected ? "700" : "500" }}>
                        {subj}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>

          {/* RAG Chat Matrix */}
          {messages.length > 0 && (
            <View style={[s.chatMatrix, { backgroundColor: colors.background, borderColor: colors.border }]}>
              {messages.map((m, idx) => {
                const isUser = m.role === "user";
                return (
                  <View key={idx} style={[s.messageRow, isUser ? s.messageRowUser : s.messageRowModel]}>
                    <View
                      style={[
                        s.bubble,
                        isUser
                          ? [s.bubbleUser, { backgroundColor: colors.primary }]
                          : [s.bubbleModel, { backgroundColor: colors.card, borderColor: colors.border }],
                      ]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, borderBottomWidth: 1, borderBottomColor: isUser ? 'rgba(255,255,255,0.2)' : colors.border, paddingBottom: 6 }}>
                        <Feather name={isUser ? "user" : "zap"} size={12} color={isUser ? "#fff" : colors.primary} />
                        <Text style={{ fontSize: 10, color: isUser ? "#fff" : colors.primary, textTransform: 'uppercase', letterSpacing: 1, fontWeight: '700' }}>
                          {isUser ? "Your Query" : "AI Study Note"}
                        </Text>
                      </View>
                      
                      {isUser ? (
                        <Text style={[s.bubbleTextUser, { color: "#fff" }]}>
                          {m.content}
                        </Text>
                      ) : (
                        <View>
                          <Markdown
                            style={{
                              body: { color: colors.foreground, fontSize: 15, lineHeight: 22 },
                              heading1: { fontSize: 20, color: colors.foreground, marginTop: 12, marginBottom: 6 },
                              heading2: { fontSize: 18, color: colors.foreground, marginTop: 10, marginBottom: 6 },
                              heading3: { fontSize: 16, color: colors.foreground, marginTop: 8, marginBottom: 4 },
                            }}
                          >
                            {m.content}
                          </Markdown>
                          
                          {m.sources && m.sources.length > 0 && (
                            <View style={{ marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
                              <Text style={{ fontSize: 11, color: colors.primary, textTransform: "uppercase", fontWeight: "700", marginBottom: 8 }}>Sources Integrated</Text>
                              <View style={s.sourceList}>
                                {m.sources.map((src, i) => (
                                  <View key={i} style={[s.sourceItem, { backgroundColor: colors.background, borderColor: colors.border }]}>
                                    <Feather name="file-text" size={14} color={colors.primary} />
                                    <Text style={[s.sourceName, { color: colors.foreground, flex: 1 }]} numberOfLines={1}>{src}</Text>
                                  </View>
                                ))}
                              </View>
                            </View>
                          )}
                        </View>
                      )}
                      
                      {!isUser && !isGenerating && (
                        <TouchableOpacity 
                          style={[s.saveBtn, { borderColor: colors.border, backgroundColor: colors.background }]}
                          onPress={() => {
                             const userQ = messages[idx - 1]?.content || "Synthesis";
                             handleSaveToTracker(m.content, userQ, m.sourceNotes || []);
                          }}
                        >
                          <Feather name="plus-circle" size={14} color="#10B981" />
                          <Text style={[s.saveBtnText, { color: colors.foreground }]}>Save to Notes Tracker</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })}
              
              {isGenerating && (
                <View style={[s.messageRow, s.messageRowModel]}>
                  <View style={[s.bubble, s.bubbleModel, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={{ color: colors.primary, fontSize: 13, fontWeight: "600" }}>
                        Synthesizing Study Notes...
                      </Text>
                    </View>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* Add Custom Knowledge Card */}
          <View style={[s.ingestCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[s.ingestHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Feather name="file-plus" size={16} color={colors.primary} />
                <Text style={[s.ingestTitle, { color: colors.foreground }]}>Add Custom Knowledge</Text>
              </View>
              <View style={s.activeBadge}>
                <Text style={s.activeBadgeText}>KNOWLEDGE BASE ACTIVE</Text>
              </View>
            </View>
            <View style={s.ingestBody}>
              <TextInput
                style={[s.ingestInput, { backgroundColor: colors.background, color: colors.foreground, borderColor: colors.border }]}
                placeholder="Paste custom articles, notes, or research text here to add it to your AI Knowledge Base..."
                placeholderTextColor={colors.mutedForeground}
                multiline
                value={ingestText}
                onChangeText={setIngestText}
                onFocus={() => {
                  setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 300);
                }}
              />
              <TouchableOpacity 
                style={[s.ingestBtn, { backgroundColor: ingestText.trim() ? colors.primary : colors.mutedForeground }]} 
                onPress={handleSeed}
                disabled={isSeeding || !ingestText.trim()}
              >
                {isSeeding ? <ActivityIndicator size="small" color="#fff" /> : <Feather name="plus" size={15} color="#fff" />}
                <Text style={s.ingestBtnText}>Add to Knowledge Base</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>

        {/* Bottom Generation Input Bar */}
        <View style={[s.inputContainer, { backgroundColor: colors.card, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={[s.inputRow, { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1 }]}>
            <TextInput
              style={[s.input, { color: colors.foreground }]}
              placeholder="Ask AI to generate study notes (e.g., Federalism)..."
              placeholderTextColor={colors.mutedForeground}
              value={query}
              onChangeText={setQuery}
              multiline
              maxLength={1000}
              onFocus={() => {
                setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 300);
              }}
            />
            <TouchableOpacity
              style={[
                s.sendBtn,
                { backgroundColor: query.trim() ? colors.primary : colors.mutedForeground },
              ]}
              onPress={handleGenerate}
              disabled={!query.trim() || isGenerating}
            >
              <Feather name="arrow-up" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
          <Text style={[s.creditText, { color: colors.mutedForeground }]}>
            Uses <Text style={{ color: "#F59E0B", fontWeight: "700" }}>4 AI Credits</Text> per generation.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backBtn: {
    padding: 4,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 17, fontWeight: "700" },
  sub: { fontSize: 11, letterSpacing: 0.3, textTransform: "uppercase" },
  
  scrollContent: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  
  instructionsCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  instTitle: { fontSize: 15, fontWeight: "700" },
  instDesc: { fontSize: 13, lineHeight: 20 },
  sourceList: { gap: 8 },
  sourceItem: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sourceName: { fontSize: 13 },

  chatMatrix: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 12,
  },
  messageRow: {
    flexDirection: "row",
  },
  messageRowUser: {
    justifyContent: "flex-end",
  },
  messageRowModel: {
    justifyContent: "flex-start",
  },
  bubble: {
    maxWidth: "92%",
    padding: 14,
    borderRadius: 16,
  },
  bubbleUser: {
    borderBottomRightRadius: 4,
  },
  bubbleModel: {
    borderBottomLeftRadius: 4,
    borderWidth: 1,
  },
  bubbleTextUser: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "500",
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignSelf: 'flex-start',
    marginTop: 12,
  },
  saveBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },

  ingestCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  ingestHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  ingestTitle: { fontSize: 14, fontWeight: "700" },
  activeBadge: {
    backgroundColor: "rgba(16, 185, 129, 0.1)",
    borderColor: "rgba(16, 185, 129, 0.2)",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  activeBadgeText: { color: "#10B981", fontSize: 9, fontWeight: "700", letterSpacing: 0.5 },
  ingestBody: {
    padding: 14,
    gap: 12,
  },
  ingestInput: {
    height: 100,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    fontSize: 13,
    textAlignVertical: "top",
  },
  ingestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    alignSelf: 'flex-end',
    paddingHorizontal: 16,
  },
  ingestBtnText: { fontSize: 13, color: "#fff", fontWeight: "700" },

  inputContainer: {
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 4,
    minHeight: 48,
  },
  input: {
    flex: 1,
    fontSize: 14,
    maxHeight: 90,
    paddingVertical: 8,
  },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 6,
  },
  creditText: {
    textAlign: "center",
    fontSize: 10,
    marginTop: 8,
    marginBottom: 2,
    letterSpacing: 0.3,
  },
});
