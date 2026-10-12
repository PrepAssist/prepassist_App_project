import React, { useState, useEffect, useRef, useMemo } from 'react';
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
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from 'react-native-vector-icons/Feather';
import LinearGradient from 'react-native-linear-gradient';
import { BlurView } from '@react-native-community/blur';
import Markdown from 'react-native-markdown-display';
import Clipboard from '@react-native-clipboard/clipboard';
import { getMarkdownContent } from '@/lib/normalize-content';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';

const FONTS = {
  heading: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  title: Platform.select({
    ios: 'System',
    android: 'sans-serif-medium',
    default: 'System',
  }),
  ui: Platform.OS === 'ios' ? 'System' : 'sans-serif',
};

const Haptics = {
  impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'),
  notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'),
  selectionAsync: () => ReactNativeHapticFeedback.trigger('selection'),
};

import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';
import { useApp, CORE_SUBJECTS } from '@/contexts/AppContext';
import { notesGenerateAPI, notesSeedAPI } from '@/lib/api';
import { saveCloudNote, fetchCloudNotes } from '@/lib/cloud_notes';
import { deductCredit } from '@/lib/credits';
import { bm25Retrieve } from '@/lib/ai';
import {
  saveRagHistory,
  fetchRagHistory,
  saveCustomKnowledge,
  fetchCustomKnowledge,
  deleteCustomKnowledge,
  RAGHistoryEntry,
  RAGKnowledgeEntry,
} from '@/lib/rag_history';

// Curated high-yield UPSC topics by subject for 1-tap query execution
const SUGGESTED_TOPICS: Record<string, string[]> = {
  Polity: [
    'Evolution of Federalism in India',
    'Basic Structure Doctrine & Judicial Review',
    'Governor Discretionary Powers under Article 163',
    'Constitutional Status of Finance Commission',
  ],
  History: [
    'Socio-Religious Reform Movements Impact',
    'Tribal and Peasant Uprisings in 19th Century',
    'Economic Critique of British Colonialism',
    'Cabinet Mission Plan & Partition Debates',
  ],
  Economy: [
    'Monetary Policy Transmission in India',
    'Fiscal Deficit vs Primary Deficit Dynamics',
    'Direct Benefit Transfer & Subsidy Reforms',
    'Insolvency and Bankruptcy Code (IBC) Outcomes',
  ],
  Geography: [
    'El Niño & Indian Monsoon Teleconnections',
    'Western Ghats Ecologically Sensitive Zones',
    'Urban Flooding Causes & Sponge City Concept',
    'Plate Tectonics & Himalayan Seismicity',
  ],
  Environment: [
    'Kunming-Montreal Biodiversity Framework',
    'Carbon Markets & Article 6 of Paris Agreement',
    'Groundwater Depletion & CGWA Norms',
    'Wetland Conservation Rules 2017 & Ramsar',
  ],
  Science: [
    'CRISPR-Cas9 Gene Editing in India',
    'Generative AI Ethics & DPDP Act 2023',
    'Small Modular Reactors for Clean Energy',
    'NavIC Satellite Constellation Status',
  ],
};

const VECTORS_INFO = [
  { icon: 'folder', title: 'Vault Uploads', subtitle: 'Your Personal Notes & Docs', color: '#0284C7' },
  { icon: 'globe', title: 'Current Affairs', subtitle: 'Daily Events & PIB Matches', color: '#0284C7' },
  { icon: 'cpu', title: 'Core UPSC AI', subtitle: 'Standard Textbook Weights', color: '#0284C7' },
];

export default function RAGNotesScreen() {
  const navigation = useNavigation<any>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { addTrackerNote } = useApp();

  // Mode: 'QUERY' (Search & Synthesize) or 'KNOWLEDGE' (Manage Custom Embeddings)
  const [activeMode, setActiveMode] = useState<'QUERY' | 'KNOWLEDGE'>('QUERY');

  const [query, setQuery] = useState('');
  const [selectedSubject, setSelectedSubject] = useState<string>('Polity');
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string; sources?: string[]; sourceNotes?: any[] }[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);

  const [ingestText, setIngestText] = useState('');
  const [isSeeding, setIsSeeding] = useState(false);

  // Persistence State
  const [historyEntries, setHistoryEntries] = useState<RAGHistoryEntry[]>([]);
  const [knowledgeItems, setKnowledgeItems] = useState<RAGKnowledgeEntry[]>([]);
  const [expandedKnowledgeId, setExpandedKnowledgeId] = useState<string | null>(null);

  // Saved note indicators map
  const [savedNotesMap, setSavedNotesMap] = useState<Record<number, boolean>>({});
  const [copiedNoteIdx, setCopiedNoteIdx] = useState<number | null>(null);

  const scrollViewRef = useRef<ScrollView>(null);

  // Load history & knowledge on mount
  useEffect(() => {
    if (user?.uid) {
      loadData(user.uid);
    }
  }, [user?.uid]);

  const loadData = async (uid: string) => {
    try {
      const [hist, knowledge] = await Promise.all([
        fetchRagHistory(uid).catch(() => []),
        fetchCustomKnowledge(uid).catch(() => []),
      ]);
      setHistoryEntries(hist);
      setKnowledgeItems(knowledge);
    } catch (e) {
      console.warn('Error loading RAG persistence data:', e);
    }
  };

  // Access gating: Strict parity with Website (Pro/Ultimate/Premium or hasCloudNotes/isUnlimitedStorage)
  const userTier = (profile?.tier || 'free').toLowerCase();
  const hasAccess =
    userTier === 'pro' ||
    userTier === 'ultimate' ||
    userTier === 'premium' ||
    !!profile?.hasCloudNotes ||
    !!profile?.isUnlimitedStorage;

  const handleGenerate = async (customQuery?: string) => {
    const userQ = (typeof customQuery === 'string' ? customQuery : query).trim();
    if (!userQ || isGenerating) {return;}

    if (!user || !user.uid) {
      Alert.alert('Authentication Required', 'Please log in to generate study notes.');
      return;
    }

    if (!hasAccess) {
      Alert.alert(
        'Database Query Engine Locked',
        'Query Database is locked for Free/Starter accounts. Please upgrade to UPSC Pro or Ultimate.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Upgrade', onPress: () => navigation.navigate('Pricing' as never) },
        ]
      );
      return;
    }

    if (profile && profile.credits !== undefined && profile.credits < 4) {
      Alert.alert(
        'Insufficient AI Credits',
        'Note Synthesis requires 4 AI Credits. Please upgrade to continue.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Upgrade', onPress: () => navigation.navigate('Pricing' as never) },
        ]
      );
      return;
    }

    try {
      await deductCredit(user.uid, 4, 'RAG Knowledge Synthesis');
    } catch (credErr: any) {
      if (credErr.message === 'INSUFFICIENT_CREDITS') {
        Alert.alert(
          'Insufficient AI Credits',
          'Note Synthesis requires 4 AI Credits. Please upgrade to continue.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Upgrade', onPress: () => navigation.navigate('Pricing' as never) },
          ]
        );
      } else {
        Alert.alert('Credit Ledger Error', credErr?.message || 'Could not process AI credits.');
      }
      return;
    }

    setMessages(prev => [...prev, { role: 'user', content: userQ }]);
    setQuery('');
    setIsGenerating(true);

    try {
      Haptics.impactAsync();

      // Fetch cloud notes for local reference matching
      const vaultNotes = await fetchCloudNotes(user.uid).catch(() => []);
      const allSearchableNotes = vaultNotes.filter(n => !n.content?.includes('AI Extraction Offline'));
      const chunks = allSearchableNotes.map(n => n.title + '\n' + (n.content || ''));
      const bestChunks = bm25Retrieve(chunks, userQ, 4);
      const matchedVaultNotes = allSearchableNotes.filter(n => bestChunks.includes(n.title + '\n' + (n.content || '')));
      const sourceTitles = matchedVaultNotes.map(n => n.title);

      // Call Extractor LangChain RAG Generation API
      const result = await notesGenerateAPI(userQ, selectedSubject, 5);
      let resultText = getMarkdownContent(result.markdownContext || result.resultText || result.text || '');

      resultText = resultText.replace(/^```[a-z]*\n/i, '').replace(/\n```$/, '').trim();
      if (!resultText) {throw new Error('AI Returned Null Output Mapping');}

      // Save to RAG History
      saveRagHistory(user.uid, userQ, resultText)
        .then(() => loadData(user.uid))
        .catch(() => {});

      setMessages(prev => [...prev, { role: 'assistant', content: resultText, sources: sourceTitles, sourceNotes: matchedVaultNotes }]);
      Haptics.notificationAsync();

    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to generate study notes.');
      setMessages(prev => [...prev, { role: 'assistant', content: `[Generation Error: ${err.message}]` }]);
    } finally {
      setIsGenerating(false);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 250);
    }
  };

  const handleSeed = async () => {
    if (!ingestText.trim() || isSeeding) {return;}
    if (!user?.uid) {return Alert.alert('Authentication Required', 'Please log in.');}

    if (!hasAccess) {
      Alert.alert(
        'Database Ingestion Locked',
        'Vector Ingestion is locked for Free/Starter accounts. Please upgrade to UPSC Pro or Ultimate.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Upgrade', onPress: () => navigation.navigate('Pricing' as never) },
        ]
      );
      return;
    }

    const textToSave = ingestText.trim();
    setIsSeeding(true);
    try {
      Haptics.impactAsync();

      // 1. Embed in Pinecone vector database
      await notesSeedAPI(textToSave, 'Custom User Context');

      // 2. Persist in user's Knowledge Base list in Firestore
      await saveCustomKnowledge(user.uid, textToSave, 'Custom Context');

      setIngestText('');
      Haptics.notificationAsync();
      Alert.alert('Knowledge Saved', 'Your custom text has been added to your Knowledge Base.');

      // Refresh Knowledge list
      await loadData(user.uid);

    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to add custom knowledge.');
    } finally {
      setIsSeeding(false);
    }
  };

  const handleDeleteKnowledge = async (docId?: string) => {
    if (!docId || !user?.uid) {return;}
    Alert.alert(
      'Remove Knowledge Item',
      'Are you sure you want to remove this item from your Knowledge Base view?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            await deleteCustomKnowledge(user.uid, docId);
            loadData(user.uid);
          },
        },
      ]
    );
  };

  const handleLoadHistory = (item: RAGHistoryEntry) => {
    Haptics.selectionAsync();
    setActiveMode('QUERY');
    setMessages([
      { role: 'user', content: item.query },
      { role: 'assistant', content: item.answer },
    ]);
    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    });
    setTimeout(() => {
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    }, 150);
  };

  const handleSaveToTracker = async (content: string, userQuery: string, sourceNotes: any[], msgIdx: number) => {
    const subject = selectedSubject || 'Polity';
    const titleText = `RAG: ${userQuery.substring(0, 32)}...`;

    const updatesList = (sourceNotes || []).map(sn => ({
      id: sn.id || 'src_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: sn.title,
      source: sn.isStaged ? 'Raw Uploads Match' : 'Core Notes Match',
      date: new Date().toISOString(),
      excerpt: sn.content ? (sn.content.substring(0, 300) + '...') : 'No content',
      content: sn.content || '',
    }));

    const hasUpdates = updatesList.length > 0;

    // Save locally
    addTrackerNote({
      title: titleText,
      subject: subject,
      content: content,
      tags: ['RAG', 'AI Note'],
      isStarred: true,
      hasUpdates,
      updatesList,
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
        tags: ['RAG', 'AI Note'],
        isStaged: false,
        hasUpdates,
        updatesList,
      }).catch(console.warn);
    }

    setSavedNotesMap(prev => ({ ...prev, [msgIdx]: true }));
    Haptics.notificationAsync();
    Alert.alert('Saved to Tracker', 'Note successfully committed to your Notes Tracker & Cloud Vault.');
  };

  const handleCopyNote = (content: string, msgIdx: number) => {
    Clipboard.setString(content);
    setCopiedNoteIdx(msgIdx);
    Haptics.notificationAsync();
    setTimeout(() => setCopiedNoteIdx(null), 2000);
  };

  const mdStyles = useMemo(() => ({
    body: { color: '#334155', fontSize: 15.5, lineHeight: 25, fontFamily: FONTS.ui, letterSpacing: -0.1 },
    heading1: { fontSize: 21, color: '#0F172A', fontFamily: FONTS.title, fontWeight: '700' as const, marginTop: 18, marginBottom: 8, letterSpacing: -0.4 },
    heading2: { fontSize: 17.5, color: '#0F172A', fontFamily: FONTS.title, fontWeight: '700' as const, marginTop: 16, marginBottom: 6, letterSpacing: -0.3 },
    heading3: { fontSize: 15.5, color: '#0F172A', fontFamily: FONTS.title, fontWeight: '700' as const, marginTop: 12, marginBottom: 4 },
    strong: { fontWeight: '700' as const, color: '#0F172A' },
    em: { fontStyle: 'italic' as const, color: '#64748B' },
    paragraph: { color: '#334155', fontSize: 15.5, lineHeight: 25, marginBottom: 12 },
    blockquote: {
      backgroundColor: 'rgba(240, 249, 255, 0.65)',
      borderLeftColor: '#0284C7',
      borderLeftWidth: 3.5,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginVertical: 10,
      borderRadius: 8,
    },
    bullet_list: { marginVertical: 8 },
    bullet_list_icon: { color: '#0284C7', fontSize: 10, marginRight: 8, top: 4 },
    ordered_list: { marginVertical: 8 },
    list_item: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, marginVertical: 4 },
    code_inline: {
      backgroundColor: 'rgba(224, 242, 254, 0.85)',
      color: '#0284C7',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 5,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 13,
      fontWeight: '600' as const,
    },
    code_block: {
      backgroundColor: 'rgba(240, 249, 255, 0.85)',
      color: '#0F172A',
      padding: 12,
      borderRadius: 12,
      marginVertical: 10,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 13,
    },
    fence: {
      backgroundColor: 'rgba(240, 249, 255, 0.85)',
      color: '#0F172A',
      padding: 12,
      borderRadius: 12,
      marginVertical: 10,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 13,
    },
    hr: {
      backgroundColor: 'rgba(186, 230, 253, 0.60)',
      height: 1,
      marginVertical: 16,
    },
    link: { color: '#0284C7', textDecorationLine: 'underline' as const },
    table: { borderWidth: 1, borderColor: 'rgba(186, 230, 253, 0.60)', borderRadius: 8, marginVertical: 8 },
    th: { backgroundColor: 'rgba(240, 249, 255, 0.70)', fontFamily: FONTS.heading, padding: 8, fontWeight: '700' as const },
    td: { padding: 8, borderTopWidth: 1, borderTopColor: 'rgba(186, 230, 253, 0.60)' },
  }), []);

  const activeSuggestedTopics = SUGGESTED_TOPICS[selectedSubject] || SUGGESTED_TOPICS.Polity;

  return (
    <View style={s.root}>
      {/* ─── LUMINOUS AMBIENT CANVAS ─── */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient
          colors={['#FFFFFF', '#F0F9FF', '#E0F2FE', '#BAE6FD', '#F0F9FF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.6, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {/* Soft Luminous Refraction Orbs */}
        <View style={{ position: 'absolute', top: -50, right: -40, width: 380, height: 380, borderRadius: 190, backgroundColor: '#38BDF8', opacity: 0.22 }} />
        <View style={{ position: 'absolute', top: 280, left: -60, width: 340, height: 340, borderRadius: 170, backgroundColor: '#60A5FA', opacity: 0.18 }} />
        <View style={{ position: 'absolute', top: 620, right: -50, width: 340, height: 340, borderRadius: 170, backgroundColor: '#38BDF8', opacity: 0.16 }} />
        <View style={{ position: 'absolute', bottom: -40, left: -40, width: 360, height: 360, borderRadius: 180, backgroundColor: '#0284C7', opacity: 0.14 }} />
        <BlurView
          style={StyleSheet.absoluteFill}
          blurType="light"
          blurAmount={Platform.OS === 'ios' ? 30 : 20}
          reducedTransparencyFallbackColor="#FFFFFF"
        />
      </View>

      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        {/* ─── TOP BAR ─── */}
        <View style={s.topBar}>
          {/* Frosted Circular Back Button */}
          <TouchableOpacity
            onPress={() => {
              if (navigation?.canGoBack && navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.navigate('Tabs');
              }
            }}
            style={s.backBtn}
            activeOpacity={0.8}
            hitSlop={8}
          >
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
            <Feather name="arrow-left" size={19} color="#0F172A" />
          </TouchableOpacity>

          {/* Credits Balance Indicator */}
          <View style={s.creditsPill}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
            <Feather name="zap" size={12} color="#0284C7" />
            <Text style={s.creditsPillText}>
              {profile?.credits !== undefined ? `${profile.credits} Credits` : '4 Credits / Note'}
            </Text>
          </View>
        </View>

        {/* ─── HERO HEADER ─── */}
        <View style={s.heroSection}>
          <Text style={s.heroTitle}>Query your Database</Text>
          <Text style={s.heroSubtitle}>
            Cross-reference your Knowledge Vault, Current Affairs & Core AI
          </Text>
        </View>

        {/* ─── SEGMENTED CONTROL: QUERY vs KNOWLEDGE BASE ─── */}
        <View style={s.segmentContainer}>
          <View style={s.segmentTrack}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
            <TouchableOpacity
              style={[s.segmentBtn, activeMode === 'QUERY' && s.segmentBtnActive]}
              activeOpacity={0.8}
              onPress={() => {
                Haptics.selectionAsync();
                setActiveMode('QUERY');
              }}
            >
              {activeMode === 'QUERY' && (
                <LinearGradient
                  colors={['#0284C7', '#0369A1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              )}
              <Feather
                name="search"
                size={14}
                color={activeMode === 'QUERY' ? '#FFFFFF' : '#64748B'}
              />
              <Text style={[s.segmentText, activeMode === 'QUERY' ? s.segmentTextActive : s.segmentTextInactive]}>
                Query & Synthesize
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.segmentBtn, activeMode === 'KNOWLEDGE' && s.segmentBtnActive]}
              activeOpacity={0.8}
              onPress={() => {
                Haptics.selectionAsync();
                setActiveMode('KNOWLEDGE');
              }}
            >
              {activeMode === 'KNOWLEDGE' && (
                <LinearGradient
                  colors={['#0284C7', '#0369A1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              )}
              <Feather
                name="database"
                size={14}
                color={activeMode === 'KNOWLEDGE' ? '#FFFFFF' : '#64748B'}
              />
              <Text style={[s.segmentText, activeMode === 'KNOWLEDGE' ? s.segmentTextActive : s.segmentTextInactive]}>
                Knowledge Base {knowledgeItems.length > 0 ? `(${knowledgeItems.length})` : ''}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={s.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* ─── LOCKED BANNER FOR FREE TIER USERS ─── */}
            {!hasAccess && (
              <View style={s.lockedCard}>
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(254, 243, 199, 0.70)']}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                />
                <View style={s.floatingIconLock}>
                  <Feather name="lock" size={26} color="#D97706" />
                </View>
                <Text style={s.lockedTitle}>Database Query Engine Locked</Text>
                <Text style={s.lockedDesc}>
                  Free tier accounts do not receive Query Database access. Unlock the engine to synthesize study notes across your Vault documents, real-time Current Affairs, and AI knowledge.
                </Text>
                <TouchableOpacity
                  style={s.lockedUnlockBtn}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('Pricing' as never)}
                >
                  <LinearGradient
                    colors={['#0284C7', '#0369A1']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Feather name="zap" size={15} color="#FFFFFF" />
                  <Text style={s.lockedUnlockText}>Unlock with UPSC Pro or Ultimate</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* ─── TAB 1: QUERY & SYNTHESIZE ASSISTANT ─── */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {activeMode === 'QUERY' && (
              <>
                {/* Subject Selector Pills */}
                <View style={s.subjectSection}>
                  <Text style={s.subjectLabel}>SUBJECT CONTEXT</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={s.subjectList}
                  >
                    {CORE_SUBJECTS.map((subj) => {
                      const isSelected = selectedSubject === subj;
                      return (
                        <TouchableOpacity
                          key={subj}
                          style={[s.subjectPill, isSelected && s.subjectPillActive]}
                          activeOpacity={0.75}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setSelectedSubject(subj);
                          }}
                        >
                          {isSelected && (
                            <LinearGradient
                              colors={['#0284C7', '#0369A1']}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 1 }}
                              style={StyleSheet.absoluteFill}
                            />
                          )}
                          <Text
                            style={[
                              s.subjectPillText,
                              isSelected ? s.subjectPillTextActive : s.subjectPillTextInactive,
                            ]}
                          >
                            {subj}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Prominent Hero Query Bento Card */}
                <View style={s.heroQueryCard}>
                  <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
                  <LinearGradient
                    colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.70)', 'rgba(224, 242, 254, 0.35)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <LinearGradient
                    colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                  />

                  <View style={s.queryHeaderRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                      <Feather name="cpu" size={16} color="#0284C7" />
                      <Text style={s.queryHeaderTitle}>Ask your Unified Database</Text>
                    </View>
                    <View style={s.queryCostBadge}>
                      <Text style={s.queryCostBadgeText}>Costs 4 Credits</Text>
                    </View>
                  </View>

                  <TextInput
                    style={s.queryInput}
                    placeholder={`Enter ${selectedSubject} question or topic (e.g. ${activeSuggestedTopics[0]})...`}
                    placeholderTextColor="#94A3B8"
                    value={query}
                    onChangeText={setQuery}
                    multiline
                    maxLength={1000}
                  />

                  <View style={s.queryActionRow}>
                    {query.trim().length > 0 && (
                      <TouchableOpacity
                        style={s.clearBtn}
                        onPress={() => setQuery('')}
                        hitSlop={8}
                      >
                        <Feather name="x-circle" size={16} color="#94A3B8" />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={[s.synthesizeBtn, (!query.trim() || isGenerating) && s.synthesizeBtnDisabled]}
                      activeOpacity={0.85}
                      onPress={() => handleGenerate()}
                      disabled={!query.trim() || isGenerating}
                    >
                      <LinearGradient
                        colors={query.trim() ? ['#0284C7', '#0369A1'] : ['#94A3B8', '#64748B']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      {isGenerating ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Feather name="zap" size={16} color="#FFFFFF" />
                      )}
                      <Text style={s.synthesizeBtnText}>
                        {isGenerating ? 'Synthesizing...' : 'Synthesize Study Note'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* 1-Tap Suggested High-Yield Topic Chips */}
                <View style={s.suggestionsSection}>
                  <View style={s.suggestionsHeaderRow}>
                    <Feather name="compass" size={13} color="#0284C7" />
                    <Text style={s.suggestionsTitle}>
                      SUGGESTED HIGH-YIELD {selectedSubject.toUpperCase()} TOPICS
                    </Text>
                  </View>
                  <View style={s.chipsWrap}>
                    {activeSuggestedTopics.map((topic, idx) => (
                      <TouchableOpacity
                        key={idx}
                        style={s.topicChip}
                        activeOpacity={0.75}
                        onPress={() => {
                          Haptics.selectionAsync();
                          setQuery(topic);
                          handleGenerate(topic);
                        }}
                      >
                        <Text style={s.topicChipText}>{topic}</Text>
                        <Feather name="arrow-up-right" size={13} color="#0284C7" />
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* 3-Vector Intelligence System Explainer Strip */}
                <View style={s.vectorsSection}>
                  <Text style={s.vectorsSectionLabel}>3-VECTOR INTELLIGENCE ENGINE</Text>
                  <View style={s.vectorsGrid}>
                    {VECTORS_INFO.map((vec, i) => (
                      <View key={i} style={s.vectorCard}>
                        <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
                        <LinearGradient
                          colors={['rgba(255, 255, 255, 0.85)', 'rgba(240, 249, 255, 0.55)']}
                          style={StyleSheet.absoluteFill}
                        />
                        <View style={s.vectorIconRow}>
                          <Feather name={vec.icon as any} size={15} color={vec.color} />
                          <Text style={s.vectorNumber}>Vector {i + 1}</Text>
                        </View>
                        <Text style={s.vectorTitle}>{vec.title}</Text>
                        <Text style={s.vectorSub}>{vec.subtitle}</Text>
                      </View>
                    ))}
                  </View>
                </View>

                {/* RAG Chat Matrix / Note Output Feed */}
                {messages.length > 0 && (
                  <View style={s.chatMatrix}>
                    {messages.map((m, idx) => {
                      const isUser = m.role === 'user';
                      const isSaved = !!savedNotesMap[idx];
                      const isCopied = copiedNoteIdx === idx;
                      return (
                        <View key={idx} style={[s.messageRow, isUser ? s.messageRowUser : s.messageRowModel]}>
                          {isUser ? (
                            <View style={s.userBubble}>
                              <LinearGradient
                                colors={['#0284C7', '#0369A1']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={StyleSheet.absoluteFill}
                              />
                              <View style={s.userBubbleHeader}>
                                <Feather name="user" size={12} color="#FFFFFF" />
                                <Text style={s.userBubbleTag}>QUERY SEQUENCE</Text>
                              </View>
                              <Text style={s.userBubbleText}>{m.content}</Text>
                            </View>
                          ) : (
                            <View style={s.modelCard}>
                              <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
                              <LinearGradient
                                colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.70)', 'rgba(224, 242, 254, 0.30)']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={StyleSheet.absoluteFill}
                              />
                              <LinearGradient
                                colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 0 }}
                                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                              />

                              <View style={s.modelHeader}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                  <Feather name="zap" size={14} color="#0284C7" />
                                  <Text style={s.modelHeaderTitle}>SYNTHESIZED UPSC STUDY NOTE</Text>
                                </View>
                                <View style={s.modelSubjectPill}>
                                  <Text style={s.modelSubjectPillText}>{selectedSubject}</Text>
                                </View>
                              </View>

                              {/* Seamless Luxury Editorial Reading Flow */}
                              <View style={s.markdownContainer}>
                                <Markdown style={mdStyles}>
                                  {getMarkdownContent(m.content)}
                                </Markdown>
                              </View>

                              {/* Sources Integrated */}
                              {m.sources && m.sources.length > 0 && (
                                <View style={s.sourcesSection}>
                                  <Text style={s.sourcesLabel}>SOURCES INTEGRATED</Text>
                                  <View style={s.sourceList}>
                                    {m.sources.map((src, i) => (
                                      <View key={i} style={s.sourceItem}>
                                        <Feather name="file-text" size={13} color="#0284C7" />
                                        <Text style={s.sourceName} numberOfLines={1}>{src}</Text>
                                      </View>
                                    ))}
                                  </View>
                                </View>
                              )}

                              {/* Action Row */}
                              {!isGenerating && (
                                <View style={s.noteActionRow}>
                                  <TouchableOpacity
                                    style={[s.saveBtn, isSaved && s.saveBtnDone]}
                                    activeOpacity={0.8}
                                    onPress={() => {
                                      const userQ = messages[idx - 1]?.content || 'Synthesis';
                                      handleSaveToTracker(m.content, userQ, m.sourceNotes || [], idx);
                                    }}
                                  >
                                    <Feather
                                      name={isSaved ? 'check' : 'plus-circle'}
                                      size={14}
                                      color={isSaved ? '#059669' : '#0284C7'}
                                    />
                                    <Text style={[s.saveBtnText, isSaved && s.saveBtnTextDone]}>
                                      {isSaved ? 'Saved to Tracker' : 'Save to Notes Tracker'}
                                    </Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    style={s.copyBtn}
                                    activeOpacity={0.8}
                                    onPress={() => handleCopyNote(m.content, idx)}
                                  >
                                    <Feather
                                      name={isCopied ? 'check' : 'copy'}
                                      size={14}
                                      color="#64748B"
                                    />
                                    <Text style={s.copyBtnText}>
                                      {isCopied ? 'Copied' : 'Copy'}
                                    </Text>
                                  </TouchableOpacity>
                                </View>
                              )}
                            </View>
                          )}
                        </View>
                      );
                    })}

                    {/* Synthesis Loading Indicator */}
                    {isGenerating && (
                      <View style={s.generatingCard}>
                        <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
                        <LinearGradient
                          colors={['rgba(240, 249, 255, 0.90)', 'rgba(224, 242, 254, 0.75)']}
                          style={StyleSheet.absoluteFill}
                        />
                        <ActivityIndicator size="small" color="#0284C7" />
                        <View style={{ flex: 1, marginLeft: 10 }}>
                          <Text style={s.generatingTitle}>Synthesizing UPSC Study Notes...</Text>
                          <Text style={s.generatingSub}>Scanning Vault documents & Pinecone vectors</Text>
                        </View>
                      </View>
                    )}
                  </View>
                )}

                {/* Recent Extractions Section */}
                {historyEntries.length > 0 && (
                  <View style={s.historySection}>
                    <View style={s.historyHeaderRow}>
                      <Feather name="clock" size={16} color="#0284C7" />
                      <Text style={s.historySectionTitle}>Recent Extractions</Text>
                    </View>

                    <View style={{ gap: 10 }}>
                      {historyEntries.slice(0, 6).map((hist) => (
                        <TouchableOpacity
                          key={hist.id}
                          style={s.historyCard}
                          activeOpacity={0.75}
                          onPress={() => handleLoadHistory(hist)}
                        >
                          <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
                          <LinearGradient
                            colors={['rgba(255, 255, 255, 0.88)', 'rgba(240, 249, 255, 0.60)']}
                            style={StyleSheet.absoluteFill}
                          />
                          <LinearGradient
                            colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.2 }}
                          />
                          <View style={{ flex: 1, marginRight: 12 }}>
                            <Text style={s.historyQuery} numberOfLines={2}>
                              {hist.query}
                            </Text>
                            <Text style={s.historyDate}>
                              {hist.createdAt?.seconds ? new Date(hist.createdAt.seconds * 1000).toLocaleDateString() : 'Saved Extraction'}
                            </Text>
                          </View>
                          <Feather name="chevron-right" size={18} color="#0284C7" />
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}
              </>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* ─── TAB 2: KNOWLEDGE BASE MANAGER (VECTOR INGESTION) ─── */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {activeMode === 'KNOWLEDGE' && (
              <View style={s.knowledgeModeWrapper}>
                {/* Add Custom Knowledge Bento Card */}
                <View style={s.ingestCard}>
                  <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
                  <LinearGradient
                    colors={['rgba(255, 255, 255, 0.90)', 'rgba(240, 249, 255, 0.65)', 'rgba(224, 242, 254, 0.35)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <LinearGradient
                    colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                  />

                  <View style={s.ingestHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Feather name="file-plus" size={18} color="#0284C7" />
                      <Text style={s.ingestTitle}>Add Custom Knowledge</Text>
                    </View>
                    <View style={s.activeBadge}>
                      <Text style={s.activeBadgeText}>VECTOR ACTIVE</Text>
                    </View>
                  </View>

                  <View style={s.ingestBody}>
                    <Text style={s.ingestHelpText}>
                      Paste coaching snippets, textbook paragraphs, or research articles. Our neural pipeline will vectorize and index this content so future queries draw from it.
                    </Text>

                    <TextInput
                      style={s.ingestInput}
                      placeholder="Paste raw custom text here to embed into your AI Knowledge Base..."
                      placeholderTextColor="#94A3B8"
                      multiline
                      value={ingestText}
                      onChangeText={setIngestText}
                    />

                    <TouchableOpacity
                      style={[s.ingestBtn, !ingestText.trim() && s.ingestBtnDisabled]}
                      onPress={handleSeed}
                      disabled={isSeeding || !ingestText.trim()}
                      activeOpacity={0.85}
                    >
                      <LinearGradient
                        colors={ingestText.trim() ? ['#0284C7', '#0369A1'] : ['#94A3B8', '#64748B']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      {isSeeding ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Feather name="plus" size={16} color="#FFFFFF" />
                      )}
                      <Text style={s.ingestBtnText}>
                        {isSeeding ? 'Embedding...' : 'Add to Knowledge Base'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Added Knowledge Items Display */}
                <View style={s.knowledgeItemsSection}>
                  <View style={s.knowledgeItemsHeaderRow}>
                    <Feather name="layers" size={16} color="#0284C7" />
                    <Text style={s.knowledgeItemsLabel}>
                      MY ADDED KNOWLEDGE ENTRIES ({knowledgeItems.length})
                    </Text>
                  </View>

                  {knowledgeItems.length === 0 ? (
                    <View style={s.emptyKnowledgeBox}>
                      <Feather name="inbox" size={32} color="#94A3B8" style={{ marginBottom: 8 }} />
                      <Text style={s.emptyKnowledgeTitle}>No Custom Knowledge Added Yet</Text>
                      <Text style={s.emptyKnowledgeText}>
                        Paste textbook paragraphs or coaching materials above to make them instantly searchable.
                      </Text>
                    </View>
                  ) : (
                    <View style={{ gap: 10 }}>
                      {knowledgeItems.map((item) => (
                        <View key={item.id} style={s.knowledgeItemCard}>
                          <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
                          <LinearGradient
                            colors={['rgba(255, 255, 255, 0.88)', 'rgba(240, 249, 255, 0.60)']}
                            style={StyleSheet.absoluteFill}
                          />
                          <TouchableOpacity
                            style={{ flex: 1, marginRight: 8 }}
                            activeOpacity={0.7}
                            onPress={() => {
                              Haptics.selectionAsync();
                              setExpandedKnowledgeId(prev => prev === item.id ? null : (item.id || null));
                            }}
                          >
                            <Text
                              style={s.knowledgeItemText}
                              numberOfLines={expandedKnowledgeId === item.id ? undefined : 3}
                            >
                              {item.text}
                            </Text>
                            <View style={s.knowledgeItemMetaRow}>
                              <Feather name="clock" size={11} color="#64748B" />
                              <Text style={s.knowledgeItemDate}>
                                Added {item.createdAt?.seconds ? new Date(item.createdAt.seconds * 1000).toLocaleDateString() : 'Active'}
                              </Text>
                            </View>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handleDeleteKnowledge(item.id)}
                            style={s.deleteKnowledgeBtn}
                            hitSlop={8}
                          >
                            <Feather name="trash-2" size={16} color="#EF4444" />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            )}
          </ScrollView>

          {/* ─── FLOATING FROSTED FOLLOW-UP DOCK (Shown when in Query mode with messages) ─── */}
          {activeMode === 'QUERY' && messages.length > 0 && (
            <View style={[s.inputDock, { paddingBottom: Math.max(insets.bottom, 12) }]}>
              <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.88)']}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.2 }}
              />

              <View style={s.inputPill}>
                <TextInput
                  style={s.input}
                  placeholder="Ask follow-up query (e.g., Judicial review)..."
                  placeholderTextColor="#94A3B8"
                  value={query}
                  onChangeText={setQuery}
                  multiline
                  maxLength={1000}
                />
                <TouchableOpacity
                  style={s.sendBtn}
                  onPress={() => handleGenerate()}
                  disabled={!query.trim() || isGenerating}
                  activeOpacity={0.8}
                >
                  {query.trim() ? (
                    <LinearGradient
                      colors={['#0284C7', '#0369A1']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={s.sendBtnGradient}
                    >
                      <Feather name="arrow-up" size={18} color="#FFFFFF" />
                    </LinearGradient>
                  ) : (
                    <View style={s.sendBtnDisabled}>
                      <Feather name="arrow-up" size={18} color="#94A3B8" />
                    </View>
                  )}
                </TouchableOpacity>
              </View>

              <Text style={s.creditText}>
                Uses <Text style={{ color: '#0284C7', fontWeight: '700' }}>4 AI Credits</Text> per generation.
              </Text>
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 6,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.70)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  creditsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.70)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 6,
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  creditsPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.4,
  },
  heroSection: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 10,
  },
  heroTitle: {
    fontFamily: FONTS.heading,
    fontSize: 28,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    fontFamily: FONTS.ui,
    fontSize: 13,
    color: '#475569',
    marginTop: 4,
    lineHeight: 18,
  },

  // Segmented Mode Switcher
  segmentContainer: {
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  segmentTrack: {
    flexDirection: 'row',
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.80)',
    backgroundColor: 'rgba(255, 255, 255, 0.70)',
    padding: 4,
    overflow: 'hidden',
    position: 'relative',
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    overflow: 'hidden',
    gap: 6,
  },
  segmentBtnActive: {
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.20,
    shadowRadius: 6,
    elevation: 2,
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  segmentTextInactive: {
    color: '#64748B',
  },

  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 40,
    gap: 16,
  },

  // Subject Selector
  subjectSection: {
    marginBottom: 2,
  },
  subjectLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  subjectList: {
    gap: 8,
    paddingVertical: 2,
  },
  subjectPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.70)',
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
  },
  subjectPillActive: {
    borderColor: 'transparent',
    shadowColor: '#0284C7',
    shadowOpacity: 0.20,
    shadowRadius: 8,
  },
  subjectPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  subjectPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  subjectPillTextInactive: {
    color: '#64748B',
  },

  // Prominent Hero Query Bento Card
  heroQueryCard: {
    borderRadius: 22,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.85)',
    padding: 18,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.10,
    shadowRadius: 18,
    elevation: 4,
  },
  queryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  queryHeaderTitle: {
    fontFamily: FONTS.heading,
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  queryCostBadge: {
    backgroundColor: 'rgba(224, 242, 254, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.85)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  queryCostBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0284C7',
  },
  queryInput: {
    minHeight: 80,
    borderRadius: 14,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.85)',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    padding: 14,
    fontSize: 14.5,
    lineHeight: 21,
    color: '#0F172A',
    textAlignVertical: 'top',
    marginBottom: 14,
  },
  queryActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
  },
  clearBtn: {
    padding: 8,
  },
  synthesizeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    paddingHorizontal: 22,
    borderRadius: 14,
    overflow: 'hidden',
    gap: 8,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  synthesizeBtnDisabled: {
    shadowOpacity: 0,
  },
  synthesizeBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },

  // 1-Tap Suggested Topics
  suggestionsSection: {
    marginTop: 2,
  },
  suggestionsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  suggestionsTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.7,
  },
  chipsWrap: {
    gap: 8,
  },
  topicChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.80)',
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
  },
  topicChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    flex: 1,
    marginRight: 8,
  },

  // 3-Vector Strip
  vectorsSection: {
    marginTop: 4,
  },
  vectorsSectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  vectorsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  vectorCard: {
    flex: 1,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.70)',
    overflow: 'hidden',
    position: 'relative',
  },
  vectorIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  vectorNumber: {
    fontSize: 9,
    fontWeight: '800',
    color: '#0284C7',
    textTransform: 'uppercase',
  },
  vectorTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  vectorSub: {
    fontSize: 10,
    color: '#64748B',
    lineHeight: 13,
  },

  // Locked Banner
  lockedCard: {
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: 'rgba(253, 230, 138, 0.85)',
    padding: 20,
    alignItems: 'center',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 4,
  },
  floatingIconLock: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  lockedTitle: {
    fontFamily: FONTS.heading,
    fontSize: 18,
    fontWeight: '700',
    color: '#78350F',
    textAlign: 'center',
    marginBottom: 6,
  },
  lockedDesc: {
    fontSize: 13,
    lineHeight: 18,
    color: '#92400E',
    textAlign: 'center',
    marginBottom: 16,
  },
  lockedUnlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 12,
    overflow: 'hidden',
    gap: 8,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  lockedUnlockText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },

  // Chat Matrix & Output
  chatMatrix: {
    gap: 16,
    marginTop: 6,
  },
  messageRow: {
    flexDirection: 'row',
    width: '100%',
  },
  messageRowUser: {
    justifyContent: 'flex-end',
  },
  messageRowModel: {
    justifyContent: 'flex-start',
  },
  userBubble: {
    maxWidth: '85%',
    padding: 14,
    borderRadius: 18,
    borderBottomRightRadius: 4,
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.20,
    shadowRadius: 6,
  },
  userBubbleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  userBubbleTag: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  userBubbleText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    lineHeight: 21,
    fontWeight: '600',
  },
  modelCard: {
    width: '100%',
    borderRadius: 22,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.85)',
    padding: 18,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 3,
  },
  modelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(186, 230, 253, 0.50)',
    marginBottom: 14,
  },
  modelHeaderTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.8,
  },
  modelSubjectPill: {
    backgroundColor: 'rgba(224, 242, 254, 0.80)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  modelSubjectPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0284C7',
  },
  markdownContainer: {
    marginBottom: 10,
  },
  sourcesSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(186, 230, 253, 0.50)',
  },
  sourcesLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  sourceList: {
    gap: 6,
  },
  sourceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.65)',
  },
  sourceName: {
    fontSize: 12,
    fontWeight: '500',
    color: '#0F172A',
    flex: 1,
  },
  noteActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(240, 249, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.80)',
  },
  saveBtnDone: {
    backgroundColor: 'rgba(236, 253, 245, 0.90)',
    borderColor: 'rgba(167, 243, 208, 0.85)',
  },
  saveBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0284C7',
  },
  saveBtnTextDone: {
    color: '#059669',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.80)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.70)',
  },
  copyBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },

  generatingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.85)',
    overflow: 'hidden',
    position: 'relative',
  },
  generatingTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  generatingSub: {
    fontSize: 11,
    color: '#0284C7',
    marginTop: 2,
  },

  // Recent Extractions
  historySection: {
    marginTop: 8,
  },
  historyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  historySectionTitle: {
    fontFamily: FONTS.heading,
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  historyCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  historyQuery: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 20,
  },
  historyDate: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 4,
  },

  // Knowledge Mode
  knowledgeModeWrapper: {
    gap: 16,
  },
  ingestCard: {
    borderRadius: 22,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.80)',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
  },
  ingestHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(186, 230, 253, 0.50)',
  },
  ingestTitle: {
    fontFamily: FONTS.heading,
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  activeBadge: {
    backgroundColor: 'rgba(236, 253, 245, 0.85)',
    borderColor: 'rgba(167, 243, 208, 0.80)',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  activeBadgeText: {
    color: '#065F46',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  ingestBody: {
    padding: 18,
    gap: 14,
  },
  ingestHelpText: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 18,
  },
  ingestInput: {
    height: 120,
    borderRadius: 14,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.85)',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    padding: 14,
    fontSize: 13.5,
    color: '#0F172A',
    textAlignVertical: 'top',
  },
  ingestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: 14,
    overflow: 'hidden',
    alignSelf: 'flex-end',
    gap: 8,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.20,
    shadowRadius: 6,
  },
  ingestBtnDisabled: {
    shadowOpacity: 0,
  },
  ingestBtnText: {
    fontSize: 13.5,
    color: '#FFFFFF',
    fontWeight: '700',
  },

  knowledgeItemsSection: {
    marginTop: 4,
  },
  knowledgeItemsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  knowledgeItemsLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.8,
  },
  emptyKnowledgeBox: {
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.65)',
    backgroundColor: 'rgba(255, 255, 255, 0.70)',
    alignItems: 'center',
  },
  emptyKnowledgeTitle: {
    fontFamily: FONTS.heading,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  emptyKnowledgeText: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
  knowledgeItemCard: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
  },
  knowledgeItemText: {
    fontSize: 13,
    color: '#0F172A',
    fontWeight: '500',
    lineHeight: 18,
  },
  knowledgeItemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  knowledgeItemDate: {
    fontSize: 10.5,
    color: '#64748B',
  },
  deleteKnowledgeBtn: {
    padding: 8,
  },

  // Floating Bottom Dock
  inputDock: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1.2,
    borderTopColor: 'rgba(186, 230, 253, 0.75)',
    overflow: 'hidden',
    position: 'relative',
  },
  inputPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.85)',
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    paddingHorizontal: 14,
    paddingVertical: 4,
    minHeight: 48,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    maxHeight: 90,
    paddingVertical: 8,
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    marginLeft: 6,
  },
  sendBtnGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.70)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.60)',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  creditText: {
    textAlign: 'center',
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 8,
    marginBottom: 2,
    letterSpacing: 0.3,
  },
});
