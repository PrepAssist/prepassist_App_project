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
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger("impactLight"), notificationAsync: () => ReactNativeHapticFeedback.trigger("notificationSuccess"), selectionAsync: () => ReactNativeHapticFeedback.trigger("selection") };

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
      Alert.alert("Authentication Required", "Please log in to use the Intelligence Engine.");
      return;
    }

    if (profile && profile.credits !== undefined && profile.credits < 4) {
      Alert.alert(
        "Insufficient AI Credits",
        "RAG Synthesis requires 4 AI Credits. Please upgrade to Pro to continue.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Upgrade", onPress: () => navigation.navigate("Pricing" as never) }
        ]
      );
      return;
    }

    const userQ = query;
    setMessages(prev => [...prev, { role: "user", content: userQ }]);
    setQuery("");
    setIsGenerating(true);

    try {
      Haptics.impactAsync();

      // Fetch cloud notes for RAG Context
      const vaultNotes = await fetchCloudNotes(user.uid);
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
      Alert.alert("Error", err.message || "Failed to generate RAG notes.");
      setMessages(prev => [...prev, { role: "assistant", content: `[RAG System Error: ${err.message}]` }]);
    } finally {
      setIsGenerating(false);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 200);
    }
  };

  const handleSeed = async () => {
    if (!ingestText.trim() || isSeeding) return;
    setIsSeeding(true);
    try {
      Haptics.impactAsync();
      await notesSeedAPI(ingestText, "Manual User Input Natively");
      setIngestText("");
      Alert.alert("Vector Embedded", "Committed and vectorized into your Neural Knowledge Vault successfully.");
      Haptics.notificationAsync();
    } catch (err: any) {
      Alert.alert("Embedding Error", err.message || "Failed to embed vector data.");
    } finally {
      setIsSeeding(false);
    }
  };

  const handleSaveToTracker = async (content: string, userQuery: string, sourceNotes: any[]) => {
    const subject = CORE_SUBJECTS.find(s => userQuery.toLowerCase().includes(s.toLowerCase())) || "Polity";
    
    const updatesList = sourceNotes.map(sn => ({
      id: sn.id || "src_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: sn.title,
      source: sn.isStaged ? "Raw Uploads Match" : "Core Notes Match",
      date: new Date().toISOString(),
      excerpt: sn.content ? (sn.content.substring(0, 300) + "...") : "No content",
      content: sn.content || ""
    }));

    const hasUpdates = updatesList.length > 0;

    // Match Core Notes by ID, and Raw Notes by exact Title
    const matchingNotesSet = new Map<string, any>();
    
    sourceNotes.forEach(sn => {
      let matchedNote: any;
      if (!sn.isStaged) {
         // Core Note match
         matchedNote = trackerNotes.find(n => n.cloudId === sn.id || n.id === sn.id);
      } else {
         // Raw Note match by Content Similarity (BM25)
         const queryContent = (sn.title + " " + (sn.content || "")).substring(0, 2000);
         const trackerChunks = trackerNotes.map(n => n.title + "\n" + (n.content || ""));
         const bestMatchChunk = bm25Retrieve(trackerChunks, queryContent, 1)[0];
         if (bestMatchChunk) {
            matchedNote = trackerNotes.find(n => (n.title + "\n" + (n.content || "")) === bestMatchChunk);
         }
      }
      
      if (matchedNote) {
         matchingNotesSet.set(matchedNote.id, matchedNote);
      }
    });

    const matchingNotes = Array.from(matchingNotesSet.values());

    if (matchingNotes.length > 0) {
      // Append the Raw Notes + the AI Synthesis as updates to all matched Core Notes
      const aiSynthesisUpdate = {
        id: "src_" + Date.now().toString(36),
        title: `AI Synthesis: ${userQuery}`,
        source: "RAG Pipeline",
        date: new Date().toISOString(),
        excerpt: content ? (content.substring(0, 300) + "...") : "No content",
        content: content
      };
      
      matchingNotes.forEach(matchingNote => {
        const newUpdates = [...(matchingNote.updatesList || []), aiSynthesisUpdate, ...updatesList.filter(u => u.source === "Raw Uploads Match")];
        
        updateTrackerNote(matchingNote.id, {
          hasUpdates: newUpdates.length > 0,
          updatesList: newUpdates
        });
        
        if (matchingNote.cloudId) {
          updateDoc(doc(db, "cloud_notes", matchingNote.cloudId), {
             hasUpdates: newUpdates.length > 0,
             updatesList: newUpdates
          }).catch(err => console.error("Failed to update cloud note:", err));
        }
      });
      // 1. Save locally to Mobile Notes Tracker UI
      addTrackerNote({
        title: `RAG: ${userQuery.substring(0, 30)}...`,
        subject: subject,
        content: content,
        tags: ["RAG", "AI Synthesis"],
        isStarred: true,
        hasUpdates,
        updatesList
      });

      // 2. Feed it back into the Cloud Matrix (Firestore) to trigger recursive Vectorization
      if (user) {
         saveCloudNote({
            userId: user.uid,
            title: `RAG: ${userQuery.substring(0, 30)}...`,
            subject: subject,
            categoryType: 'core',
            type: 'text',
            content: content,
            tags: ["RAG", "AI Synthesis"],
            isStaged: false,
            hasUpdates,
            updatesList
         }).catch(console.warn);
      }
    }
    
    Haptics.notificationAsync();
    Alert.alert("Matrix Mapped", "Successfully saved to your Core Study Notes Tracker & Neural Vector DB.");
  };

  return (
    <View style={[s.root, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      
      
      {/* Header */}
      <View style={[s.header, { borderBottomColor: colors.border, backgroundColor: colors.card }]}>
        <View style={s.headerTitleRow}>
          <View style={[s.iconBox, { backgroundColor: colors.primary }]}>
            <Feather name="database" size={20} color="#fff" />
          </View>
          <View>
            <Text style={[s.title, { color: colors.foreground }]}>Retrieval-Augmented Logic</Text>
            <Text style={[s.sub, { color: colors.mutedForeground }]}>Multi-Source Synthesis</Text>
          </View>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Instructions Box */}
          <View style={[s.instructionsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[s.instTitle, { color: colors.foreground }]}>Intelligent Synthesis Engine</Text>
            <Text style={[s.instDesc, { color: colors.mutedForeground }]}>
              Cross-references your Knowledge Vault and verified reference materials to generate comprehensive UPSC study notes.
            </Text>

            {/* Subject Selector */}
            <View style={{ marginTop: 12 }}>
              <Text style={{ fontSize: 11, color: colors.mutedForeground, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Target Subject Context</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {CORE_SUBJECTS.map(subj => {
                  const isSelected = selectedSubject === subj;
                  return (
                    <TouchableOpacity
                      key={subj}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 6,
                        borderRadius: 16,
                        borderWidth: 1,
                        backgroundColor: isSelected ? colors.primary : colors.background,
                        borderColor: isSelected ? colors.primary : colors.border
                      }}
                      onPress={() => setSelectedSubject(subj)}
                    >
                      <Text style={{ fontSize: 12, color: isSelected ? "#fff" : colors.foreground, fontWeight: isSelected ? "700" : "500" }}>{subj}</Text>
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
                          ? [s.bubbleUser, { backgroundColor: colors.foreground }]
                          : [s.bubbleModel, { backgroundColor: colors.card, borderColor: colors.border }],
                      ]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, borderBottomWidth: 1, borderBottomColor: isUser ? 'rgba(255,255,255,0.1)' : colors.border, paddingBottom: 6 }}>
                        <Feather name={isUser ? "user" : "zap"} size={12} color={isUser ? colors.background : colors.primary} />
                        <Text style={{ fontSize: 10, color: isUser ? colors.background : colors.primary, textTransform: 'uppercase', letterSpacing: 1 }}>
                          {isUser ? "User Sequence" : "Multi-Source Output"}
                        </Text>
                      </View>
                      
                      {isUser ? (
                        <Text style={[s.bubbleTextUser, { color: colors.background }]}>
                          {m.content}
                        </Text>
                      ) : (
                        <View>
                          <Markdown
                            style={{
                              body: { color: colors.foreground, fontSize: 15, lineHeight: 22 },
                              heading3: { fontSize: 18, marginTop: 10, marginBottom: 5 },
                            }}
                          >
                            {m.content}
                          </Markdown>
                          
                          {m.sources && m.sources.length > 0 && (
                            <View style={{ marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border }}>
                              <Text style={{ fontSize: 11, color: colors.primary, textTransform: "uppercase", marginBottom: 8 }}>Sources Integrated</Text>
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
                          <Feather name="book-open" size={14} color="#10B981" />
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
                      <Text style={{ color: colors.primary, fontSize: 13 }}>
                        Scanning Semantic Database...
                      </Text>
                    </View>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* Explicit Pre-Training Ingestion */}
          <View style={[s.ingestCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[s.ingestHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Feather name="upload-cloud" size={16} color={colors.primary} />
                <Text style={[s.ingestTitle, { color: colors.foreground }]}>Explicit Pre-Training Ingestion</Text>
              </View>
              <View style={s.activeBadge}>
                <Text style={s.activeBadgeText}>VECTOR ACTIVE</Text>
              </View>
            </View>
            <View style={s.ingestBody}>
              <TextInput
                style={[s.ingestInput, { backgroundColor: colors.background, color: colors.foreground, borderColor: colors.border }]}
                placeholder="Paste raw unstructured text natively here to aggressively fuse it into the internal Vector Embeddings array globally..."
                placeholderTextColor={colors.mutedForeground}
                multiline
                value={ingestText}
                onChangeText={setIngestText}
              />
              <TouchableOpacity 
                style={[s.ingestBtn, { backgroundColor: ingestText.trim() ? colors.foreground : colors.mutedForeground }]} 
                onPress={handleSeed}
                disabled={isSeeding || !ingestText.trim()}
              >
                {isSeeding ? <ActivityIndicator size="small" color={colors.background} /> : <Feather name="key" size={14} color={colors.background} />}
                <Text style={[s.ingestBtnText, { color: colors.background }]}>Commit to Neural Vector</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>

        {/* Bottom Generation Input */}
        <View style={[s.inputContainer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <View style={[s.inputRow, { backgroundColor: colors.muted }]}>
            <TextInput
              style={[s.input, { color: colors.foreground }]}
              placeholder="Enter Complex Query (e.g., Federalism)..."
              placeholderTextColor={colors.mutedForeground}
              value={query}
              onChangeText={setQuery}
              multiline
              maxLength={1000}
            />
            <TouchableOpacity
              style={[
                s.sendBtn,
                { backgroundColor: query.trim() ? colors.primary : colors.mutedForeground },
              ]}
              onPress={handleGenerate}
              disabled={!query.trim() || isGenerating}
            >
              <Feather name="zap" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
          <Text style={[s.creditText, { color: colors.mutedForeground }]}>
            COSTS EXACTLY <Text style={{ color: "#F59E0B" }}>4 AI CREDITS</Text> PER EXECUTION.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 18, },
  sub: { fontSize: 11, letterSpacing: 0.5, textTransform: "uppercase" },
  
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
  instTitle: { fontSize: 16, marginBottom: 6 },
  instDesc: { fontSize: 13, lineHeight: 20, marginBottom: 16 },
  sourceList: { gap: 8 },
  sourceItem: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sourceLabel: { fontSize: 11, textTransform: "uppercase", letterSpacing: 1 },
  sourceName: { fontSize: 14, },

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
    maxWidth: "90%",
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
    padding: 12,
    borderBottomWidth: 1,
  },
  ingestTitle: { fontSize: 13, },
  activeBadge: {
    backgroundColor: "rgba(16, 185, 129, 0.1)",
    borderColor: "rgba(16, 185, 129, 0.2)",
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  activeBadgeText: { color: "#10B981", fontSize: 9, letterSpacing: 0.5 },
  ingestBody: {
    padding: 12,
    gap: 12,
  },
  ingestInput: {
    height: 100,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    fontSize: 13,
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
  ingestBtnText: { fontSize: 13, },

  inputContainer: {
    padding: 12,
    borderTopWidth: 1,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 50,
  },
  input: {
    flex: 1,
    fontSize: 15,
    maxHeight: 100,
    paddingTop: 8,
    paddingBottom: 8,
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
    marginBottom: 2,
  },
  creditText: {
    textAlign: "center",
    fontSize: 10,
    marginTop: 12,
    marginBottom: 4,
    letterSpacing: 0.5,
  },
});
