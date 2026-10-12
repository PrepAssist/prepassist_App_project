import Feather from 'react-native-vector-icons/Feather';
import LinearGradient from 'react-native-linear-gradient';
import { BlurView } from '@react-native-community/blur';
import DocumentPicker, { types } from 'react-native-document-picker';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
import { useNavigation, useRoute } from '@react-navigation/native';
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'), notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'), selectionAsync: () => ReactNativeHapticFeedback.trigger('selection') };
import * as ImagePicker from 'react-native-image-picker';
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Markdown from 'react-native-markdown-display';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Share,
  StatusBar,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CORE_SUBJECTS,
  OPTIONAL_SUBJECTS,
  TrackerNote,
  useApp,
} from '@/contexts/AppContext';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';
import { useNotesSync, type NoteUpdate } from '@/hooks/useNotesSync';
import cacheManager from '@/lib/cacheManager';
import { prepareFileForUpload, API_BASE_URL, aiMergeNotesAPI, safeReadFileBase64 } from '@/lib/api';
import {
  notesExtractOcr,
  notesExtractDocument,
  notesExtractUrl,
  notesGenerate,
} from '@/lib/ai';
import { saveCloudNote as saveCloudVaultNote, formatBytes, bulkDeleteCloudNotes, bulkUpdateCloudNotes } from '@/lib/cloud_notes';
import { auth, db } from '@/lib/firebase';
import { calculateStorageLimit, deductCredit, formatPdfSplitCredits } from '@/lib/credits';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import ExtractionLoader from '@/components/ExtractionLoader';
import StepExtractionCard from '@/components/StepExtractionCard';
import { usePipelineProgress } from '@/hooks/usePipelineProgress';
function buildMarkdownStyles(colors: {
  foreground: string;
  mutedForeground: string;
  primary: string;
  border: string;
  muted: string;
}) {
  return {
    body: {
      color: '#334155',
      fontSize: 15.5,
      lineHeight: 25,
      fontFamily: FONTS.ui,
      letterSpacing: -0.1,
    },
    heading1: {
      fontSize: 21,
      fontFamily: FONTS.heading,
      fontWeight: '800' as const,
      color: '#0F172A',
      marginTop: 22,
      marginBottom: 8,
      letterSpacing: -0.4,
    },
    heading2: {
      fontSize: 18,
      fontFamily: FONTS.heading,
      fontWeight: '700' as const,
      color: '#0F172A',
      marginTop: 18,
      marginBottom: 6,
      letterSpacing: -0.3,
    },
    heading3: {
      fontSize: 16,
      fontFamily: FONTS.heading,
      fontWeight: '700' as const,
      color: '#0F172A',
      marginTop: 14,
      marginBottom: 4,
    },
    strong: {
      fontFamily: FONTS.heading,
      fontWeight: '700' as const,
      color: '#0F172A',
    },
    em: {
      fontStyle: 'italic' as const,
      color: '#475569',
    },
    bullet_list: {
      marginTop: 4,
      marginBottom: 12,
    },
    ordered_list: {
      marginTop: 4,
      marginBottom: 12,
    },
    bullet_list_item: {
      marginBottom: 6,
    },
    ordered_list_item: {
      marginBottom: 6,
    },
    list_item: {
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      marginBottom: 6,
    },
    bullet_list_icon: {
      color: '#0284C7',
      fontSize: 16,
      marginRight: 8,
      marginTop: 1,
      lineHeight: 24,
    },
    code_inline: {
      backgroundColor: 'rgba(2, 132, 199, 0.08)',
      color: '#0284C7',
      borderRadius: 5,
      paddingHorizontal: 6,
      paddingVertical: 2,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 13,
      fontWeight: '600' as const,
    },
    fence: {
      backgroundColor: '#0F172A',
      borderRadius: 12,
      padding: 14,
      marginVertical: 10,
    },
    code_block: {
      backgroundColor: '#0F172A',
      borderRadius: 12,
      padding: 14,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 13,
      color: '#F8FAFC',
    },
    blockquote: {
      borderLeftWidth: 3.5,
      borderLeftColor: '#0284C7',
      backgroundColor: 'rgba(240, 249, 255, 0.65)',
      borderRadius: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      marginVertical: 10,
      color: '#0F172A',
    },
    hr: {
      backgroundColor: 'rgba(226, 232, 240, 0.70)',
      height: 1,
      marginVertical: 16,
    },
    paragraph: {
      marginTop: 0,
      marginBottom: 10,
    },
    link: { color: '#0284C7', textDecorationLine: 'underline' as const },
    table: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8 },
    th: {
      backgroundColor: 'rgba(240, 249, 255, 0.70)',
      fontFamily: FONTS.heading,
      fontWeight: '700' as const,
      padding: 8,
    },
    td: { padding: 8, borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  };
}

const SUBJECT_ACCENT: Record<string, string> = {
  Polity: '#4F39F6',
  History: '#06B6D4',
  Geography: '#10B981',
  Economy: '#F59E0B',
  Environment: '#22C55E',
  'Art & Culture': '#EC4899',
  'Science & Tech': '#8B5CF6',
};

const SUBJECT_BLUE_GRADIENTS: Record<string, string[]> = {
  Polity: [
    'rgba(255, 255, 255, 0.95)',
    'rgba(255, 255, 255, 0.85)',
    'rgba(224, 242, 254, 0.70)',
    'rgba(147, 197, 253, 0.75)',
    'rgba(96, 165, 250, 0.70)',
  ],
  History: [
    'rgba(255, 255, 255, 0.95)',
    'rgba(255, 255, 255, 0.85)',
    'rgba(224, 242, 254, 0.70)',
    'rgba(125, 211, 252, 0.75)',
    'rgba(56, 189, 248, 0.70)',
  ],
  Geography: [
    'rgba(255, 255, 255, 0.95)',
    'rgba(255, 255, 255, 0.85)',
    'rgba(207, 250, 254, 0.70)',
    'rgba(103, 232, 249, 0.75)',
    'rgba(34, 211, 238, 0.65)',
  ],
  Economy: [
    'rgba(255, 255, 255, 0.95)',
    'rgba(255, 255, 255, 0.85)',
    'rgba(224, 242, 254, 0.70)',
    'rgba(147, 197, 253, 0.80)',
    'rgba(59, 130, 246, 0.65)',
  ],
  Environment: [
    'rgba(255, 255, 255, 0.95)',
    'rgba(255, 255, 255, 0.85)',
    'rgba(204, 251, 241, 0.70)',
    'rgba(94, 234, 212, 0.75)',
    'rgba(45, 212, 191, 0.65)',
  ],
  'Art & Culture': [
    'rgba(255, 255, 255, 0.95)',
    'rgba(255, 255, 255, 0.85)',
    'rgba(224, 231, 255, 0.70)',
    'rgba(165, 180, 252, 0.75)',
    'rgba(129, 140, 248, 0.65)',
  ],
  'Science & Tech': [
    'rgba(255, 255, 255, 0.95)',
    'rgba(255, 255, 255, 0.85)',
    'rgba(224, 242, 254, 0.70)',
    'rgba(125, 211, 252, 0.75)',
    'rgba(56, 189, 248, 0.70)',
  ],
};

function getSubjectBlueGradient(subject: string): string[] {
  return (
    SUBJECT_BLUE_GRADIENTS[subject] || [
      'rgba(255, 255, 255, 0.95)',
      'rgba(255, 255, 255, 0.85)',
      'rgba(224, 242, 254, 0.70)',
      'rgba(147, 197, 253, 0.75)',
      'rgba(96, 165, 250, 0.70)',
    ]
  );
}

function getReaderBlueGradient(subject: string): string[] {
  const base = getSubjectBlueGradient(subject);
  return [
    'rgba(255, 255, 255, 0.82)',
    'rgba(240, 249, 255, 0.72)',
    base[2] || 'rgba(224, 242, 254, 0.70)',
    base[3] || 'rgba(147, 197, 253, 0.65)',
    base[4] || 'rgba(96, 165, 250, 0.55)',
  ];
}

function subjectColor(subject: string): string {
  return (
    SUBJECT_ACCENT[subject] ||
    '#' +
    (
      parseInt(
        subject.split('').reduce((a, c) => a + c.charCodeAt(0), 0).toString(),
        10,
      ) % 0xffffff
    )
      .toString(16)
      .padStart(6, '0')
  );
}

export function normalizeSubject(rawSubject?: string): string {
  if (!rawSubject) {return 'Polity';}
  const s = rawSubject.trim().toLowerCase();
  if (s.includes('polity') || s.includes('constitution') || s.includes('governance') || s === 'gs2' || s === 'gs-2' || s === 'gs 2') {return 'Polity';}
  if (s.includes('history') || s.includes('modern') || s.includes('ancient') || s.includes('medieval') || s === 'gs1' || s === 'gs-1' || s === 'gs 1') {return 'History';}
  if (s.includes('geography') || s.includes('geo')) {return 'Geography';}
  if (s.includes('economy') || s.includes('economics') || s === 'gs3' || s === 'gs-3' || s === 'gs 3') {return 'Economy';}
  if (s.includes('environment') || s.includes('ecology') || s.includes('biodiversity')) {return 'Environment';}
  if (s.includes('art') || s.includes('culture') || s.includes('heritage')) {return 'Art & Culture';}
  if (s.includes('science') || s.includes('tech')) {return 'Science & Tech';}
  const matchedCore = CORE_SUBJECTS.find((c) => c.toLowerCase() === s);
  if (matchedCore) {return matchedCore;}
  return rawSubject.trim();
}

export function inferSubjectFromContent(text: string, fallbackSubject?: string): string {
  if (!text) {return fallbackSubject ? normalizeSubject(fallbackSubject) : 'Polity';}
  const lower = text.toLowerCase();

  if (
    lower.includes('constitution') ||
    lower.includes('parliament') ||
    lower.includes('fundamental right') ||
    lower.includes('article ') ||
    lower.includes('supreme court') ||
    lower.includes('judiciary') ||
    lower.includes('panchayat') ||
    lower.includes('governance') ||
    lower.includes('bill') ||
    lower.includes('amendment')
  ) {
    return 'Polity';
  }
  if (
    lower.includes('mughal') ||
    lower.includes('british') ||
    lower.includes('dynasty') ||
    lower.includes('revolt') ||
    lower.includes('independence') ||
    lower.includes('ancient') ||
    lower.includes('medieval') ||
    lower.includes('harappan') ||
    lower.includes('maurya') ||
    lower.includes('gandhi') ||
    lower.includes('chola') ||
    lower.includes('empire')
  ) {
    return 'History';
  }
  if (
    lower.includes('monsoon') ||
    lower.includes('climate') ||
    lower.includes('plateau') ||
    lower.includes('river') ||
    lower.includes('himalaya') ||
    lower.includes('soil') ||
    lower.includes('latitude') ||
    lower.includes('longitude') ||
    lower.includes('peninsula') ||
    lower.includes('glacier') ||
    lower.includes('cyclone')
  ) {
    return 'Geography';
  }
  if (
    lower.includes('gdp') ||
    lower.includes('inflation') ||
    lower.includes('rbi') ||
    lower.includes('fiscal') ||
    lower.includes('monetary') ||
    lower.includes('budget') ||
    lower.includes('banking') ||
    lower.includes('repo rate') ||
    lower.includes('tax') ||
    lower.includes('exports') ||
    lower.includes('deficit')
  ) {
    return 'Economy';
  }
  if (
    lower.includes('pollution') ||
    lower.includes('biodiversity') ||
    lower.includes('wetland') ||
    lower.includes('wildlife') ||
    lower.includes('national park') ||
    lower.includes('unfccc') ||
    lower.includes('cop2') ||
    lower.includes('endangered') ||
    lower.includes('ecosystem') ||
    lower.includes('forest')
  ) {
    return 'Environment';
  }
  if (
    lower.includes('temple') ||
    lower.includes('sculpture') ||
    lower.includes('architecture') ||
    lower.includes('painting') ||
    lower.includes('dance') ||
    lower.includes('music') ||
    lower.includes('buddhism') ||
    lower.includes('jainism') ||
    lower.includes('monument') ||
    lower.includes('unesco') ||
    lower.includes('craft')
  ) {
    return 'Art & Culture';
  }
  if (
    lower.includes('satellite') ||
    lower.includes('isro') ||
    lower.includes('ai') ||
    lower.includes('semiconductor') ||
    lower.includes('nuclear') ||
    lower.includes('biotechnology') ||
    lower.includes('space') ||
    lower.includes('defense') ||
    lower.includes('missile') ||
    lower.includes('quantum')
  ) {
    return 'Science & Tech';
  }
  return fallbackSubject ? normalizeSubject(fallbackSubject) : 'Polity';
}

// Delegated to universal normalization engine
export {
  getMarkdownContent,
  cleanPythonDictOrJsonToMarkdown,
  cleanHtmlTagsToMarkdown,
  sanitizeXrayMarkdown,
  parseObjectToMarkdown,
  parsePythonLiteralToMarkdown,
  parsePythonDictFallback,
} from '@/lib/normalize-content';
import { getMarkdownContent, cleanRawFilenameToTitle, deriveAiNoteTitleFromContent, formatNoteTitle } from '@/lib/normalize-content';

export function getHtmlFromMarkdown(md: string): string {
  if (!md) {return '';}

  let html = md;
  // Escape HTML
  html = html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // Headers
  html = html.replace(/^###### (.*$)/gim, '<h6>$1</h6>');
  html = html.replace(/^##### (.*$)/gim, '<h5>$1</h5>');
  html = html.replace(/^#### (.*$)/gim, '<h4>$1</h4>');
  html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');

  // Bold
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

  // Italic
  html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');

  // Code inline
  html = html.replace(/`(.*?)`/g, '<code>$1</code>');

  // Lists
  html = html.replace(/^\s*[-*+]\s+(.*)$/gim, '<li>$1</li>');
  // Wrap sequential <li> tags in <ul>
  html = html.replace(/(<li>[\s\S]*?<\/li>)/gim, '<ul>$1</ul>');
  // Clean up adjacent <ul> tags
  html = html.replace(/<\/ul>\s*<ul>/gim, '');

  // Paragraphs (wrap anything not already in a block tag)
  html = html.replace(/^(?!<(h[1-6]|ul|li|p)>)(.*$)/gim, '<p>$1</p>');

  // Clean empty paragraphs
  html = html.replace(/<p>\s*<\/p>/gim, '');

  return html;
}

export function getPlainTextSnippet(content: string): string {
  if (!content) {return '';}
  let text = getMarkdownContent(content);
  // Strip common markdown characters and normalize newlines to spaces
  text = text.replace(/[#*`~_]/g, '');
  text = text.replace(/\n+/g, ' ').trim();
  return text;
}

type SortOption = 'newest' | 'az' | 'starred';

export default function NotesScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const handledSharedNotesUriRef = useRef<string | null>(null);
  const { user, profile, loading: authLoading } = useAuth();
  // Strict Authentication Guard is placed BELOW state declarations (line ~347)
  // so isExtracting/isExtractingMulti are in scope when the deps array is evaluated.

  const {
    createCloudNote,
    updateCloudNote,
    deleteCloudNote,
  } = useNotesSync();
  const {
    trackerNotes,
    addTrackerNote,
    updateTrackerNote,
    removeTrackerNote,
    optionalSubject,
    setOptionalSubject,
    customSubjects,
    addCustomSubject,
    removeCustomSubject,
    dataVolumeBytes,
  } = useApp();

  // Build pending note updates directly from real-time trackerNotes
  useEffect(() => {
    if (!user) { setNoteUpdatesMap({}); return; }

    const map: Record<string, NoteUpdate[]> = {};
    for (const note of trackerNotes) {
      if (note.hasUpdates && note.updatesList && note.updatesList.length > 0) {
        const isMerged = !!(note.isMerged || note.lastMergedTimestamp || (note.mergedSources && note.mergedSources.length > 0));
        const ignoredSet = new Set(note.ignoredUpdateIds || []);
        const lastIgnored = typeof note.lastIgnoredTimestamp === 'number' ? note.lastIgnoredTimestamp : 0;
        const lastMerged = typeof note.lastMergedTimestamp === 'number' ? note.lastMergedTimestamp : 0;
        const cutoffTime = Math.max(lastIgnored, lastMerged);

        note.updatesList.forEach((u: any) => {
          // 1. If note is merged, strictly NEVER accept raw/vault notes
          if (isMerged) {
            const isVault = u.type === 'vault' ||
              (u.source || '').toLowerCase().includes('raw notes') ||
              (u.source || '').toLowerCase().includes('user upload') ||
              (u.source || '').toLowerCase().includes('vault') ||
              (u.title || '').toLowerCase().includes('[personal vault]') ||
              (u.title || '').includes('[Vault Data]');
            if (isVault) return;
          }

          // 2. If update was previously ignored
          if (u.id && ignoredSet.has(u.id)) return;

          // 3. If update is older than cutoff timestamp (lastIgnored or lastMerged)
          if (cutoffTime > 0 && u.date) {
            const uTime = new Date(u.date).getTime();
            if (!isNaN(uTime) && uTime <= cutoffTime) return;
          }

          if (!map[note.id]) {map[note.id] = [];}
          map[note.id].push({
            id: u.id,
            note_id: note.id,
            title: u.title || 'Update',
            source: u.source || 'Global Vault',
            date: u.date || new Date().toISOString(),
            excerpt: u.excerpt || '',
            content: u.content || '',
            imageUrl: u.imageUrl || undefined,
            status: 'pending',
            created_at: new Date().toISOString(),
          });
        });
      }
    }

    setNoteUpdatesMap(map);
  }, [user, trackerNotes]);

  // Note: Local BM25 auto-mapper has been removed.
  // Staged notes are now natively vectorized and mapped to Core Notes via the /api/rag/sync backend pipeline
  // matching the prepassist-web-v2 architecture precisely.

  const initialParamSubject = (route?.params as any)?.subject || (route?.params as any)?.activeSubject || null;
  const [activeSubject, setActiveSubject] = useState<string | null>(initialParamSubject);

  useEffect(() => {
    const paramSubject = (route?.params as any)?.subject || (route?.params as any)?.activeSubject;
    if (paramSubject) {
      setActiveSubject(paramSubject);
    }
  }, [route?.params]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<SortOption>('newest');

  const [showAddModal, setShowAddModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showOptionalModal, setShowOptionalModal] = useState(false);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [selectedNotes, setSelectedNotes] = useState<string[]>([]);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const [showPdfSplitModal, setShowPdfSplitModal] = useState(false);
  const [pdfSplitFile, setPdfSplitFile] = useState<{ uri: string; name: string; size: number; mimeType?: string } | null>(null);

  const [viewingNote, setViewingNote] = useState<TrackerNote | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  // Parity with Website: Ingestion Alert Preferences & Insufficient Credits State
  const [alertPdfEnabled, setAlertPdfEnabled] = useState(true);
  const [alertDailyEnabled, setAlertDailyEnabled] = useState(true);
  const [alertVisionEnabled, setAlertVisionEnabled] = useState(true);
  const [showInsufficientCreditsModal, setShowInsufficientCreditsModal] = useState(false);

  const [addTitle, setAddTitle] = useState('');
  const [addContent, setAddContent] = useState('');
  const [addTags, setAddTags] = useState('');
  const [addImage, setAddImage] = useState<string | null>(null);
  const [addSubject, setAddSubject] = useState<string>('Polity');

  useEffect(() => {
    if (activeSubject) {
      setAddSubject(normalizeSubject(activeSubject));
    }
  }, [activeSubject]);


  type AddMode = 'type' | 'camera' | 'url' | 'pdf' | 'generate';
  const [addMode, setAddMode] = useState<AddMode>('type');
  const [addUrl, setAddUrl] = useState('');
  const [addTopic, setAddTopic] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isExtractingMulti, setIsExtractingMulti] = useState(false);
  const [extractingProgress, setExtractingProgress] = useState('');
  const [extractingProgressValue, setExtractingProgressValue] = useState<number>(0);
  const [extractingFileName, setExtractingFileName] = useState<string>('');

  const {
    progress: splitPipelineProgress,
    elapsedSeconds: splitElapsedSeconds,
    isCompleting: isSplitCompleting,
    triggerSuccess: triggerSplitSuccess,
  } = usePipelineProgress({
    active: isExtractingMulti,
    externalProgress: extractingProgressValue,
  });

  const {
    progress: singlePipelineProgress,
    elapsedSeconds: singleElapsedSeconds,
    isCompleting: isSingleCompleting,
    triggerSuccess: triggerSingleSuccess,
  } = usePipelineProgress({
    active: isExtracting,
    externalProgress: extractingProgressValue,
  });

  const [showContentPreview, setShowContentPreview] = useState(false);
  const [_showDeleteConfirm, _setShowDeleteConfirm] = useState(false);

  // Strict Authentication Guard — placed here (after isExtracting + isExtractingMulti)
  // so both state variables are fully declared when the deps array is evaluated.
  // Do NOT redirect during active extraction: Firebase Auth token refresh can briefly
  // set user=null mid-processing, which would eject the user at 95% and discard all work.
  useEffect(() => {
    if (!authLoading && !user && !isExtracting && !isExtractingMulti) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    }
  }, [user, authLoading, navigation, isExtracting, isExtractingMulti]);

  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editTags, setEditTags] = useState('');

  const [customOptional, setCustomOptional] = useState('');
  const [newCustomSubject, setNewCustomSubject] = useState('');
  const [splitResultModal, setSplitResultModal] = useState<{
    documentName: string;
    notes: Array<{
      id: string;
      subject: string;
      title: string;
      snippet?: string;
    }>;
  } | null>(null);

  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});
  const [expandedSourcesFull, setExpandedSourcesFull] = useState<Record<string, boolean>>({});

  // ── Note Updates (RAG) ──────────────────────────────────────────────────
  const [noteUpdatesMap, setNoteUpdatesMap] = useState<Record<string, NoteUpdate[]>>({});
  const [showUpdatesModal, setShowUpdatesModal] = useState(false);
  const [updatesModalNote, setUpdatesModalNote] = useState<TrackerNote | null>(null);
  const [updatesLoading, setUpdatesLoading] = useState(false);
  const [expandedViewingUpdates, setExpandedViewingUpdates] = useState<Record<string, boolean>>({});
  const [mergeSuccessData, setMergeSuccessData] = useState<{
    noteTitle: string;
    mergedItems: { title: string; source: string; date: string }[];
  } | null>(null);

  const searchInputRef = useRef<TextInput>(null);

  const sortNotes = useCallback((notes: TrackerNote[]) => {
    const sorted = [...notes];
    if (sortOption === 'newest') {sorted.sort((a, b) => b.createdAt - a.createdAt);}
    else if (sortOption === 'az') {sorted.sort((a, b) => a.title.localeCompare(b.title));}
    else if (sortOption === 'starred') {
      sorted.sort((a, b) => (Number(b.isStarred) - Number(a.isStarred)) || (b.createdAt - a.createdAt));
    }
    return sorted;
  }, [sortOption]);

  const allSubjects = useMemo(() => {
    const core = [...CORE_SUBJECTS, ...customSubjects];
    const optional = optionalSubject ? [optionalSubject] : [];
    return { core, optional };
  }, [customSubjects, optionalSubject]);

  const notesForSubject = useCallback((subject: string) =>
    trackerNotes.filter((n) => {
      if (!n) {return false;}
      const noteSubject = normalizeSubject(n.subject || '');
      const targetSubj = normalizeSubject(subject || '');
      return noteSubject.toLowerCase() === targetSubj.toLowerCase();
    }), [trackerNotes]);

  const getSubjectUpdatesCount = (subject: string) => {
    return notesForSubject(subject).reduce((acc: number, n: TrackerNote) => {
      // @ts-ignore
      const viewedAt = profile?.subjectViewedAt?.[subject] || 0;
      if (n.hasUpdates && (n.lastSyncedAt || n.createdAt || 0) > viewedAt) {
        return acc + 1;
      }
      return acc;
    }, 0);
  };

  const activeNotes = useMemo(
    () => sortNotes(activeSubject ? notesForSubject(activeSubject) : []),
    [activeSubject, notesForSubject, sortNotes],
  );

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) {return [];}
    const q = searchQuery.toLowerCase();
    return sortNotes(
      trackerNotes.filter(
        (n) => {
          if (!n) {return false;}
          const plainText = (n.content || '').replace(/<[^>]*>?/gm, '').replace(/[#*_-]/g, '').trim();
          return (
            (n.title || '').toLowerCase().includes(q) ||
            (n.subject || '').toLowerCase().includes(q) ||
            (n.content || '').toLowerCase().includes(q) ||
            plainText.toLowerCase().includes(q) ||
            (n.tags || []).some((t) => t.toLowerCase().includes(q))
          );
        },
      ),
    );
  }, [searchQuery, trackerNotes, sortNotes]);

  useEffect(() => {
    if (viewingNote) {
      const updated = trackerNotes.find(n => n.id === viewingNote.id);
      if (updated && (updated.hasUpdates !== viewingNote.hasUpdates || updated.content !== viewingNote.content || updated.mergedSources?.length !== viewingNote.mergedSources?.length)) {
        setViewingNote(updated);
      }
    }
  }, [trackerNotes, viewingNote]);

  const openNote = (note: TrackerNote) => {
    setViewingNote(note);
    setIsEditing(false);
    setEditTitle(note.title);
    setEditContent(note.content);
    setEditTags(note.tags.join(', '));
    setShowViewModal(true);
  };

  const saveEdit = () => {
    if (!viewingNote) {return;}
    let trimmedContent = editContent;
    if (trimmedContent.length > 900000) {
      trimmedContent = trimmedContent.substring(0, 900000);
    }
    const tags = editTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const patch = {
      title: editTitle.trim() || viewingNote.title,
      content: trimmedContent,
      tags,
    };
    updateTrackerNote(viewingNote.id, patch);
    setViewingNote((prev) =>
      prev ? { ...prev, ...patch } : null,
    );
    setIsEditing(false);
    if (user) {updateCloudNote(viewingNote.id, patch);}
  };

  const toggleStar = (note: TrackerNote) => {
    Haptics.impactAsync();
    const newStarred = !note.isStarred;
    updateTrackerNote(note.id, { isStarred: newStarred });
    if (viewingNote?.id === note.id)
      {setViewingNote((prev) => (prev ? { ...prev, isStarred: newStarred } : null));}
    if (user) {updateCloudNote(note.id, { isStarred: newStarred });}
  };

  const confirmDelete = (note: TrackerNote) => {
    Haptics.notificationAsync();
    Alert.alert('Delete Note', `Delete "${note.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          removeTrackerNote(note.id);
          if (showViewModal) {setShowViewModal(false);}
          if (user) {deleteCloudNote(note.id);}
        },
      },
    ]);
  };

  const toggleNoteSelection = (noteId: string) => {
    Haptics.selectionAsync();
    setSelectedNotes((prev) =>
      prev.includes(noteId) ? prev.filter((id) => id !== noteId) : [...prev, noteId]
    );
  };

  const handleBulkAction = async (action: 'delete' | 'disable' | 'star') => {
    if (selectedNotes.length === 0) return;
    setIsBulkProcessing(true);
    try {
      if (action === 'delete') {
        Alert.alert(
          'Delete Notes',
          `Are you sure you want to permanently delete ${selectedNotes.length} selected note(s)?`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                const idsToDelete = [...selectedNotes];
                setSelectedNotes([]);
                if (user?.uid) {
                  try {
                    await bulkDeleteCloudNotes(user.uid, idsToDelete);
                  } catch (e) {
                    console.error('Bulk cloud delete failed:', e);
                  }
                }
                idsToDelete.forEach((id) => removeTrackerNote(id));
                Haptics.notificationAsync();
              },
            },
          ]
        );
      } else if (action === 'disable') {
        const idsToUpdate = [...selectedNotes];
        setSelectedNotes([]);
        if (user?.uid) {
          try {
            await bulkUpdateCloudNotes(user.uid, idsToUpdate, { disableUpdates: true } as any);
          } catch (e) {
            console.error('Bulk cloud update failed:', e);
          }
        }
        idsToUpdate.forEach((id) => updateTrackerNote(id, { disableUpdates: true } as any));
        Haptics.notificationAsync();
      } else if (action === 'star') {
        const idsToUpdate = [...selectedNotes];
        setSelectedNotes([]);
        if (user?.uid) {
          try {
            await bulkUpdateCloudNotes(user.uid, idsToUpdate, { isStarred: true });
          } catch (e) {
            console.error('Bulk cloud update failed:', e);
          }
        }
        idsToUpdate.forEach((id) => updateTrackerNote(id, { isStarred: true }));
        Haptics.notificationAsync();
      }
    } catch (e) {
      Alert.alert('Error', 'Bulk action failed.');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  // ── Note Updates handlers ─────────────────────────────────────────────
  const openUpdatesModal = (note: TrackerNote) => {
    setUpdatesModalNote(note);
    setShowUpdatesModal(true);
  };

  const pendingUpdatesForModal = updatesModalNote
    ? (noteUpdatesMap[updatesModalNote.id] ?? [])
    : [];

  const handleMergeAllUpdates = async (note: TrackerNote) => {
    if (!user) {
      Alert.alert('Authentication Required', 'Please log in to merge notes.');
      return;
    }
    try {
      await deductCredit(user.uid, 0.5, 'Notes RAG Pipeline Merging');
    } catch (creditErr: any) {
      if (creditErr.message === 'INSUFFICIENT_CREDITS' || (profile && profile.credits < 0.5)) {
        setShowInsufficientCreditsModal(true);
        return;
      }
      Alert.alert('Credit Deduction Failed', creditErr?.message || 'Could not deduct AI credits.');
      return;
    }

    setUpdatesLoading(true);
    try {
      const targetUpdates = (noteUpdatesMap[note.id] && noteUpdatesMap[note.id].length > 0)
        ? noteUpdatesMap[note.id]
        : (note.id === updatesModalNote?.id ? pendingUpdatesForModal : (note.updatesList || []));

      if (!targetUpdates || targetUpdates.length === 0) {
        Alert.alert('No Updates', 'There are no pending updates to merge for this note.');
        return;
      }

      const updatesToMerge = targetUpdates.map((u: any) => ({
        id: (u.id || '').replace('fb_', ''),
        title: u.title,
        content: u.content || u.excerpt || '',
        source: u.source,
        date: u.created_at || u.date || new Date().toISOString(),
      }));

      const result = await aiMergeNotesAPI(note.content, updatesToMerge);
      let mergedText = result.mergedText || '';

      // Strip accidental outer code block wrappers if any
      mergedText = mergedText.replace(/^```[a-z]*\n/i, '').replace(/\n```$/, '').trim();

      // mergedText is already HTML (returned by the Python Extractor via markdown.markdown())
      const finalHtml = mergedText;

      const mergedItems = updatesToMerge.map((u: any) => ({
        title: u.title,
        source: u.source,
        date: u.date,
        excerpt: u.content,
        content: u.content,
        imageUrl: '',
      }));

      const previousSources = note.mergedSources || [];
      const allMergedSources = [...previousSources, ...mergedItems];

      const now = Date.now();

      // Invariants: isMerged: true, lastMergedTimestamp: now, updatesList: []
      updateTrackerNote(note.id, {
        content: finalHtml,
        lastSyncedAt: now,
        mergedSources: allMergedSources,
        hasUpdates: false,
        updatesList: [],
        isMerged: true,
        lastMergedTimestamp: now,
      });

      if (user) {
        const incomingIds = targetUpdates.map((u: any) => u.id).filter(Boolean);
        const newIgnored = Array.from(new Set([...(note.ignoredUpdateIds || []), ...incomingIds]));
        updateCloudNote(note.id, {
          content: finalHtml,
          mergedSources: allMergedSources,
          hasUpdates: false,
          updatesList: [],
          ignoredUpdateIds: newIgnored,
          isMerged: true,
          lastMergedTimestamp: now,
        });
      }

      setNoteUpdatesMap(prev => ({ ...prev, [note.id]: [] }));
      setShowUpdatesModal(false);
      if (viewingNote && viewingNote.id === note.id) {
        setViewingNote(prev => prev ? {
          ...prev,
          content: finalHtml,
          mergedSources: allMergedSources,
          hasUpdates: false,
          updatesList: [],
          isMerged: true,
          lastMergedTimestamp: now,
        } : null);
      }
      Haptics.notificationAsync();
      setMergeSuccessData({
        noteTitle: note.title || 'Untitled Note',
        mergedItems: updatesToMerge.map((u: any) => ({
          title: u.title,
          source: u.source,
          date: u.date,
        })),
      });
    } catch (e: any) {
      console.warn('Merge All Failed:', e);
      Alert.alert('Merge Failed', e?.message || 'Could not process AI merge. Please try again.');
    } finally {
      setUpdatesLoading(false);
    }
  };

  const handleIgnoreAllUpdates = async (note: TrackerNote) => {
    setUpdatesLoading(true);
    try {
      const targetUpdates = (noteUpdatesMap[note.id] && noteUpdatesMap[note.id].length > 0)
        ? noteUpdatesMap[note.id]
        : (note.id === updatesModalNote?.id ? pendingUpdatesForModal : (note.updatesList || []));
      const incomingIds = targetUpdates.map((u: any) => u.id).filter(Boolean);
      const newIgnored = Array.from(new Set([...(note.ignoredUpdateIds || []), ...incomingIds]));
      const now = Date.now();

      updateTrackerNote(note.id, {
        hasUpdates: false,
        updatesList: [],
        ignoredUpdateIds: newIgnored,
        lastIgnoredTimestamp: now,
      });
      if (user) {
        updateCloudNote(note.id, {
          hasUpdates: false,
          updatesList: [],
          ignoredUpdateIds: newIgnored,
          lastIgnoredTimestamp: now,
        });
      }

      setNoteUpdatesMap(prev => ({ ...prev, [note.id]: [] }));
      setShowUpdatesModal(false);
      if (viewingNote && viewingNote.id === note.id) {
        setViewingNote(prev => prev ? {
          ...prev,
          hasUpdates: false,
          updatesList: [],
          ignoredUpdateIds: newIgnored,
          lastIgnoredTimestamp: now,
        } : null);
      }
      Haptics.notificationAsync();
    } catch (e) {
      console.warn('Ignore All Failed:', e);
    } finally {
      setUpdatesLoading(false);
    }
  };

  const handleMergeUpdate = async (update: NoteUpdate, note: TrackerNote) => {
    setUpdatesLoading(true);
    const merged = note.content
      ? `${note.content}\n\n---\n\n${update.content}`
      : update.content;

    const newMergedSource = {
      title: update.title,
      source: update.source,
      date: update.created_at,
      excerpt: update.content,
      content: update.content,
      imageUrl: '',
    };

    const previousSources = note.mergedSources || [];
    const allMergedSources = [...previousSources, newMergedSource];

    const incomingId = update.id;
    const newIgnored = incomingId ? Array.from(new Set([...(note.ignoredUpdateIds || []), incomingId])) : (note.ignoredUpdateIds || []);
    const remainingUpdates = pendingUpdatesForModal.filter(u => u.id !== update.id);
    const hasUpdates = remainingUpdates.length > 0;

    const now = Date.now();
    updateTrackerNote(note.id, {
      content: merged,
      lastSyncedAt: now,
      mergedSources: allMergedSources,
      hasUpdates,
      updatesList: remainingUpdates,
      ignoredUpdateIds: newIgnored,
      isMerged: true,
      lastMergedTimestamp: now,
    });

    if (user) {
      updateCloudNote(note.id, {
        content: merged,
        mergedSources: allMergedSources,
        hasUpdates,
        updatesList: remainingUpdates,
        ignoredUpdateIds: newIgnored,
        isMerged: true,
        lastMergedTimestamp: now,
      });
    }

    setNoteUpdatesMap((prev) => {
      return { ...prev, [note.id]: remainingUpdates };
    });
    setUpdatesLoading(false);
    if (!hasUpdates) {setShowUpdatesModal(false);}
    if (viewingNote && viewingNote.id === note.id) {
      setViewingNote(prev => prev ? {
        ...prev,
        content: merged,
        mergedSources: allMergedSources,
        hasUpdates,
        updatesList: remainingUpdates,
        ignoredUpdateIds: newIgnored,
        isMerged: true,
        lastMergedTimestamp: now,
      } : null);
    }
    Haptics.notificationAsync();
    setMergeSuccessData({
      noteTitle: note.title || 'Untitled Note',
      mergedItems: [{
        title: update.title,
        source: update.source,
        date: update.date || update.created_at,
      }],
    });
  };

  const handleIgnoreUpdate = async (update: NoteUpdate, note: TrackerNote) => {
    setUpdatesLoading(true);

    const incomingId = update.id;
    const newIgnored = Array.from(new Set([...(note.ignoredUpdateIds || []), incomingId]));
    const remainingUpdates = pendingUpdatesForModal.filter(u => u.id !== update.id);
    const hasUpdates = remainingUpdates.length > 0;

    const now = Date.now();
    updateTrackerNote(note.id, {
      hasUpdates,
      updatesList: remainingUpdates,
      ignoredUpdateIds: newIgnored,
      lastIgnoredTimestamp: now,
    });

    if (user) {
      updateCloudNote(note.id, {
        hasUpdates,
        updatesList: remainingUpdates,
        ignoredUpdateIds: newIgnored,
        lastIgnoredTimestamp: now,
      });
    }

    setNoteUpdatesMap((prev) => {
      return { ...prev, [note.id]: remainingUpdates };
    });
    setUpdatesLoading(false);
    if (!hasUpdates) {setShowUpdatesModal(false);}
    if (viewingNote && viewingNote.id === note.id) {
      setViewingNote(prev => prev ? {
        ...prev,
        hasUpdates,
        updatesList: remainingUpdates,
        ignoredUpdateIds: newIgnored,
        lastIgnoredTimestamp: now,
      } : null);
    }
  };

  const checkAndDeductOcrCredits = async (): Promise<boolean> => {
    if (!user) {
      Alert.alert('Authentication Required', 'Please log in to use Vision OCR.');
      return false;
    }
    try {
      await deductCredit(user.uid, 2, 'Vision Camera OCR');
      return true;
    } catch (creditErr: any) {
      if (creditErr.message === 'INSUFFICIENT_CREDITS' || (profile && profile.credits < 2)) {
        setShowInsufficientCreditsModal(true);
        return false;
      }
      Alert.alert('Credit Deduction Failed', creditErr?.message || 'Could not deduct AI credits.');
      return false;
    }
  };

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibrary({
      mediaType: 'photo',
      quality: 0.8,
      maxWidth: 1600,
      maxHeight: 1600,
    });
    if (res.didCancel || !res.assets || !res.assets[0]) {return;}
    if (!(await checkAndDeductOcrCredits())) {return;}
    const asset = res.assets[0];
    setAddMode('camera');
    setAddImage(asset.uri || null);
    setExtractingFileName(asset.fileName || 'Attached Image');
    setExtractingProgress('Scanning handwriting & extracting OCR...');
    setExtractingProgressValue(15);
    setIsExtracting(true);
    try {
      const rawB64 = await safeReadFileBase64(asset.uri!);
      if (!rawB64 || rawB64.length < 50) {
        throw new Error('Could not read the selected image. Please try again.');
      }
      setExtractingProgressValue(25);
      const b64 = `data:image/jpeg;base64,${rawB64}`;
      const text = await notesExtractOcr(b64, (msg, pct) => {
        setExtractingProgress(msg);
        setExtractingProgressValue(pct);
      });
      if (text) {
        triggerSingleSuccess();
        await new Promise((r) => setTimeout(r, 350));
        setAddContent(text);
        const inferred = inferSubjectFromContent(text, activeSubject || addSubject || undefined);
        setAddSubject(inferred);
        const derived = deriveAiNoteTitleFromContent(text, inferred);
        if (derived) {
          setAddTitle(derived);
        } else if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
          setAddTitle(cleanRawFilenameToTitle(asset.fileName || 'Handwritten Note'));
        }
        Haptics.notificationAsync();
      } else {
        throw new Error('No text found in image.');
      }
    } catch (e: any) {
      Alert.alert('OCR Extraction', e?.message ?? 'Could not read image. Please try again.');
    } finally {
      setIsExtracting(false);
      setExtractingProgressValue(0);
      setExtractingProgress('');
    }
  };

  const captureImage = async () => {
    const res = await ImagePicker.launchCamera({
      quality: 0.8,
      mediaType: 'photo',
      maxWidth: 1600,
      maxHeight: 1600,
    });
    if (res.didCancel || !res.assets || !res.assets[0]) {return;}
    if (!(await checkAndDeductOcrCredits())) {return;}
    const asset = res.assets[0];
    setAddMode('camera');
    setAddImage(asset.uri || null);
    setExtractingFileName(asset.fileName || 'Camera Photo');
    setExtractingProgress('Scanning handwriting & extracting OCR...');
    setExtractingProgressValue(15);
    setIsExtracting(true);
    try {
      const rawB64 = await safeReadFileBase64(asset.uri!);
      if (!rawB64 || rawB64.length < 50) {
        throw new Error('Could not read camera photo. Please try again.');
      }
      setExtractingProgressValue(25);
      const b64 = `data:image/jpeg;base64,${rawB64}`;
      const text = await notesExtractOcr(b64, (msg, pct) => {
        setExtractingProgress(msg);
        setExtractingProgressValue(pct);
      });
      if (text) {
        triggerSingleSuccess();
        await new Promise((r) => setTimeout(r, 350));
        setAddContent(text);
        const inferred = inferSubjectFromContent(text, activeSubject || addSubject || undefined);
        setAddSubject(inferred);
        const derived = deriveAiNoteTitleFromContent(text, inferred);
        if (derived) {
          setAddTitle(derived);
        } else if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
          setAddTitle(cleanRawFilenameToTitle(asset.fileName || 'Handwritten Note'));
        }
        Haptics.notificationAsync();
      } else {
        throw new Error('No text found in image.');
      }
    } catch (e: any) {
      Alert.alert('OCR Extraction', e?.message ?? 'Could not read image. Please try again.');
    } finally {
      setIsExtracting(false);
      setExtractingProgressValue(0);
      setExtractingProgress('');
    }
  };

  // ── Extraction handlers ──────────────────────────────────────────────────

  const captureForOcr = async () => {
    const res = await ImagePicker.launchCamera({ quality: 0.8, mediaType: 'photo', maxWidth: 1600, maxHeight: 1600 });
    if (res.didCancel || !res.assets || !res.assets[0]) {return;}
    if (!(await checkAndDeductOcrCredits())) {return;}
    const asset = res.assets[0];
    setAddMode('camera');
    setAddImage(asset.uri || null);
    setExtractingFileName(asset.fileName || 'Handwritten Note');
    setExtractingProgress('Scanning handwriting & extracting OCR...');
    setExtractingProgressValue(15);
    setIsExtracting(true);
    try {
      const rawB64 = await safeReadFileBase64(asset.uri!);
      if (!rawB64 || rawB64.length < 50) {
        throw new Error('Could not read image. Please try again.');
      }
      setExtractingProgressValue(25);
      const b64 = `data:image/jpeg;base64,${rawB64}`;
      const text = await notesExtractOcr(b64, (msg, pct) => {
        setExtractingProgress(msg);
        setExtractingProgressValue(pct);
      });
      if (text) {
        triggerSingleSuccess();
        await new Promise((r) => setTimeout(r, 350));
        setAddContent(text);
        const inferred = inferSubjectFromContent(text, activeSubject || addSubject || undefined);
        setAddSubject(inferred);
        const derived = deriveAiNoteTitleFromContent(text, inferred);
        if (derived) {
          setAddTitle(derived);
        } else if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
          setAddTitle('Handwritten Note');
        }
        Haptics.notificationAsync();
      } else {
        throw new Error('No text found in image.');
      }
    } catch (e: any) {
      Alert.alert('OCR Extraction', e?.message ?? 'Could not read image. Please try again.');
    } finally {
      setIsExtracting(false);
      setExtractingProgressValue(0);
      setExtractingProgress('');
    }
  };

  const galleryForOcr = async () => {
    const res = await ImagePicker.launchImageLibrary({
      mediaType: 'photo',
      quality: 0.8,
      maxWidth: 1600,
      maxHeight: 1600,
    });
    if (res.didCancel || !res.assets || !res.assets[0]) {return;}
    if (!(await checkAndDeductOcrCredits())) {return;}
    const asset = res.assets[0];
    setAddMode('camera');
    setAddImage(asset.uri || null);
    setExtractingFileName(asset.fileName || 'Handwritten Note');
    setExtractingProgress('Scanning handwriting & extracting OCR...');
    setExtractingProgressValue(15);
    setIsExtracting(true);
    try {
      const rawB64 = await safeReadFileBase64(asset.uri!);
      if (!rawB64 || rawB64.length < 50) {
        throw new Error('Could not read image from library. Please try again.');
      }
      setExtractingProgressValue(25);
      const b64 = `data:image/jpeg;base64,${rawB64}`;
      const text = await notesExtractOcr(b64, (msg, pct) => {
        setExtractingProgress(msg);
        setExtractingProgressValue(pct);
      });
      if (text) {
        triggerSingleSuccess();
        await new Promise((r) => setTimeout(r, 350));
        setAddContent(text);
        const inferred = inferSubjectFromContent(text, activeSubject || addSubject || undefined);
        setAddSubject(inferred);
        const derived = deriveAiNoteTitleFromContent(text, inferred);
        if (derived) {
          setAddTitle(derived);
        } else if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
          setAddTitle('Handwritten Note');
        }
        Haptics.notificationAsync();
      } else {
        throw new Error('No text found in image.');
      }
    } catch (e: any) {
      Alert.alert('OCR Extraction', e?.message ?? 'Could not read image. Please try again.');
    } finally {
      setIsExtracting(false);
      setExtractingProgressValue(0);
      setExtractingProgress('');
    }
  };

  const extractFromUrl = async () => {
    if (!addUrl.trim().startsWith('http')) {
      Alert.alert('Invalid URL', 'Please enter a valid URL starting with http or https.');
      return;
    }
    if (!user) {
      Alert.alert('Authentication Required', 'Please log in to extract web URLs.');
      return;
    }
    try {
      await deductCredit(user.uid, 1, 'URL Scrape');
    } catch (creditErr: any) {
      if (creditErr.message === 'INSUFFICIENT_CREDITS' || (profile && profile.credits < 1)) {
        setShowInsufficientCreditsModal(true);
        return;
      }
      Alert.alert('Credit Deduction Failed', creditErr?.message || 'Could not deduct AI credits.');
      return;
    }

    try {
      const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(7)}`;
      const noteId = `temp_${Date.now()}`;
      const title = addUrl.trim().split('/').pop() || addUrl.trim();

      const newNote = {
        id: noteId,
        userId: user?.uid || '',
        title: `[Extracting] ${title}`,
        subject: activeSubject || 'Processing',
        categoryType: 'core' as const,
        type: 'url' as const,
        content: 'AI is analyzing this URL...',
        isExtracting: true,
        jobId: jobId,
        createdAt: Date.now(),
      };

      await saveCloudVaultNote(newNote as any);
      setShowAddModal(false);
      resetAddModal();

      notesExtractUrl(addUrl.trim(), jobId, noteId).catch(e => console.error('URL Background extract failed:', e));
    } catch (e: any) {
      Alert.alert('Extraction failed', 'Could not initialize extraction.');
    }
  };

  const pickPdfForExtraction = async () => {
    let asset: any;
    try {
      const res = await DocumentPicker.pickSingle({
        type: [types.pdf, types.doc, types.docx],
        copyTo: 'cachesDirectory',
      });
      asset = { uri: res.fileCopyUri || res.uri, name: res.name || 'document', size: res.size ?? 0, mimeType: res.type || '' };
    } catch (err) {
      if (DocumentPicker.isCancel(err)) {return;}
      return;
    }

    // 100 MB Limit check natively in mobile app
    if (asset.size && asset.size > 100 * 1024 * 1024) {
      Alert.alert('File Too Large', 'Please select a document smaller than 100 MB.');
      return;
    }

    if (!user) {
      Alert.alert('Authentication Required', 'Please log in to extract documents.');
      return;
    }

    try {
      await deductCredit(user.uid, 3, 'CloudVault Insight Extract');
    } catch (creditErr: any) {
      if (creditErr.message === 'INSUFFICIENT_CREDITS' || (profile && profile.credits < 3)) {
        setShowInsufficientCreditsModal(true);
        return;
      }
      Alert.alert('Credit Deduction Failed', creditErr?.message || 'Could not deduct AI credits.');
      return;
    }

    // Immediately clean filename and auto-populate title
    if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
      setAddTitle(cleanRawFilenameToTitle(asset.name));
    }

    try {
      if (!user) {throw new Error('User not authenticated.');}

      const storageLimitBytes = calculateStorageLimit(profile);
      const incomingSize = asset.size || 0;

      if ((dataVolumeBytes + incomingSize) > storageLimitBytes) {
        Alert.alert(
          'Storage Limit Exceeded',
          `Storage Limit Exceeded! You have used ${formatBytes(dataVolumeBytes)} of your ${formatBytes(storageLimitBytes)} capacity. Please extend your Cloud Vault storage to upload more.`
        );
        return;
      }

      const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(7)}`;

      setExtractingFileName(asset.name);
      setExtractingProgressValue(5);
      setExtractingProgress('Uploading to AI Engine...');
      setIsExtracting(true);

      // Subscribe to real backend progress via Firestore
      const jobRef = doc(db, 'extraction_jobs', jobId);
      const unsubProgress = onSnapshot(jobRef, (snap) => {
        if (!snap.exists()) {return;}
        const data = snap.data();
        if (typeof data?.progress === 'number') {
          setExtractingProgressValue(data.progress);
        }
        if (typeof data?.status === 'string') {
          setExtractingProgress(data.status);
        }
      });

      let extractedText = '';
      try {
        const result = await notesExtractDocument({ ...asset, jobId });
        extractedText = result.text;
      } finally {
        unsubProgress();
      }

      triggerSingleSuccess();
      await new Promise((r) => setTimeout(r, 350));

      setAddContent(extractedText);
      // Derive contextual AI note title from the extracted Markdown content
      const aiTitle = deriveAiNoteTitleFromContent(extractedText, cleanRawFilenameToTitle(asset.name));
      if (aiTitle) {
        setAddTitle(aiTitle);
      } else if (!addTitle.trim()) {
        setAddTitle(cleanRawFilenameToTitle(asset.name));
      }

    } catch (e: any) {
      Alert.alert('Extraction failed', e?.message ?? 'Could not extract document.');
    } finally {
      setIsExtracting(false);
      setExtractingProgressValue(0);
      setExtractingProgress('');
    }
  };

  const handleProcessSharedFile = useCallback(async (sharedFile: { uri: string; name: string; size?: number; mimeType?: string }) => {
    if (!sharedFile || !sharedFile.uri) {return;}
    const isImage = (sharedFile.mimeType?.startsWith('image/') ?? false) || /\.(jpg|jpeg|png|webp|heic|heif|bmp)$/i.test(sharedFile.name || '');

    if (isImage) {
      if (!user) {
        Alert.alert('Authentication Required', 'Please log in to extract handwritten notes.');
        return;
      }
      try {
        await deductCredit(user.uid, 2, 'Vision Camera OCR');
      } catch (creditErr: any) {
        if (creditErr.message === 'INSUFFICIENT_CREDITS' || (profile && profile.credits < 2)) {
          setShowInsufficientCreditsModal(true);
          return;
        }
        Alert.alert('Credit Deduction Failed', creditErr?.message || 'Could not deduct AI credits.');
        return;
      }

      setAddMode('camera');
      setAddImage(sharedFile.uri);
      const cleanTitle = cleanRawFilenameToTitle(sharedFile.name || 'Handwritten Note');
      if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
        setAddTitle(cleanTitle);
      }
      setExtractingFileName(sharedFile.name || 'Handwritten Note');
      setExtractingProgress('Scanning handwriting & extracting OCR...');
      setExtractingProgressValue(15);
      setIsExtracting(true);
      try {
        const rawB64 = await safeReadFileBase64(sharedFile.uri);
        if (!rawB64 || rawB64.length < 50) {
          throw new Error('Could not read shared image. Please try again.');
        }
        setExtractingProgressValue(25);
        const b64 = `data:image/jpeg;base64,${rawB64}`;
        const text = await notesExtractOcr(b64, (msg, pct) => {
          setExtractingProgress(msg);
          setExtractingProgressValue(pct);
        });
        if (text) {
          triggerSingleSuccess();
          await new Promise((r) => setTimeout(r, 450));
          const inferred = inferSubjectFromContent(text, activeSubject || undefined);
          const derived = deriveAiNoteTitleFromContent(text, inferred) || cleanTitle;
          const notePayload = {
            title: derived,
            content: text.trim(),
            subject: inferred,
            tags: [inferred, 'Handwritten Note'],
            isStarred: false,
          };
          const localNote = addTrackerNote(notePayload);
          if (user) {
            createCloudNote({ ...notePayload, id: localNote.id }).catch((cloudErr) => {
              console.warn('Cloud sync error for shared note:', cloudErr);
            });
          }
          Haptics.notificationAsync();
          setActiveSubject(inferred);
          Alert.alert('Note Saved!', `Your note "${derived}" has been saved under ${inferred}.`);
        } else {
          throw new Error('No text found in image.');
        }
      } catch (e: any) {
        Alert.alert('OCR Extraction', e?.message ?? 'Could not read image. Please try again.');
      } finally {
        setIsExtracting(false);
        setExtractingProgressValue(0);
        setExtractingProgress('');
      }
    } else {
      setAddMode('pdf');
      const asset = {
        uri: sharedFile.uri,
        name: sharedFile.name || 'document.pdf',
        size: sharedFile.size || 0,
        mimeType: sharedFile.mimeType || 'application/pdf',
      };

      if (asset.size && asset.size > 100 * 1024 * 1024) {
        Alert.alert('File Too Large', 'Please select a document smaller than 100 MB.');
        return;
      }

      const activeUser = user || auth.currentUser;
      if (!activeUser) {
        Alert.alert('Authentication Required', 'Please log in to extract documents.');
        return;
      }

      try {
        await deductCredit(activeUser.uid, 3, 'CloudVault Insight Extract');
      } catch (creditErr: any) {
        if (creditErr.message === 'INSUFFICIENT_CREDITS' || (profile && profile.credits < 3)) {
          setShowInsufficientCreditsModal(true);
          return;
        }
        Alert.alert('Credit Deduction Failed', creditErr?.message || 'Could not deduct AI credits.');
        return;
      }

      if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
        setAddTitle(cleanRawFilenameToTitle(asset.name));
      }

      try {

        const storageLimitBytes = calculateStorageLimit(profile);
        const incomingSize = asset.size || 0;

        if ((dataVolumeBytes + incomingSize) > storageLimitBytes) {
          Alert.alert(
            'Storage Limit Exceeded',
            `Storage Limit Exceeded! You have used ${formatBytes(dataVolumeBytes)} of your ${formatBytes(storageLimitBytes)} capacity. Please extend your Cloud Vault storage to upload more.`
          );
          return;
        }

        const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(7)}`;

        setExtractingFileName(asset.name);
        setExtractingProgressValue(5);
        setExtractingProgress('Uploading to AI Engine...');
        setIsExtracting(true);

        const jobRef = doc(db, 'extraction_jobs', jobId);
        const unsubProgress = onSnapshot(jobRef, (snap) => {
          if (!snap.exists()) {return;}
          const data = snap.data();
          if (typeof data?.progress === 'number') {
            setExtractingProgressValue(data.progress);
          }
          if (typeof data?.status === 'string') {
            setExtractingProgress(data.status);
          }
        });

        let extractedText = '';
        try {
          const result = await notesExtractDocument({ ...asset, jobId });
          extractedText = result.text;
        } finally {
          unsubProgress();
        }

        triggerSingleSuccess();
        await new Promise((r) => setTimeout(r, 450));

        setAddContent(extractedText);
        const aiTitle = deriveAiNoteTitleFromContent(extractedText, cleanRawFilenameToTitle(asset.name));
        if (aiTitle) {
          setAddTitle(aiTitle);
        } else if (!addTitle.trim()) {
          setAddTitle(cleanRawFilenameToTitle(asset.name));
        }
        setShowAddModal(true);
        Haptics.notificationAsync();
      } catch (e: any) {
        Alert.alert('Extraction failed', e?.message ?? 'Could not extract document.');
      } finally {
        setIsExtracting(false);
        setExtractingProgressValue(0);
        setExtractingProgress('');
      }
    }
  }, [addTitle, activeSubject, dataVolumeBytes, profile, triggerSingleSuccess, user, addTrackerNote, createCloudNote]);

  const processAndSaveSplits = useCallback(async (
    data: any,
    asset: { name: string; size?: number }
  ) => {
    const chunksMap: Record<string, string> = {};

    // 1. Direct object chunks mapping
    if (data?.chunks && typeof data.chunks === 'object') {
      for (const [subj, val] of Object.entries(data.chunks)) {
        if (typeof val === 'string' && val.trim().length > 0) {
          chunksMap[subj] = val;
        } else if (val && typeof val === 'object') {
          const content = (val as any).content || (val as any).text || (val as any).body || (val as any).markdown;
          if (content && typeof content === 'string' && content.trim().length > 0) {
            chunksMap[subj] = content;
          }
        }
      }
    }

    // 2. Array of splits mapping
    if (Array.isArray(data?.splits)) {
      for (const s of data.splits) {
        const sSubj = s?.subject || s?.title || s?.category || s?.name || 'General Studies';
        const sContent = s?.content || s?.text || s?.body || s?.markdown || (typeof s === 'string' ? s : '');
        if (sSubj && sContent && typeof sContent === 'string' && sContent.trim().length > 0) {
          if (!chunksMap[sSubj]) {
            chunksMap[sSubj] = sContent;
          }
        }
      }
    }

    // 3. Fallback: If no partitioned subject found, extract raw markdown/text into General Studies
    if (Object.keys(chunksMap).length === 0) {
      const fallbackText = data?.text || data?.content || data?.markdown || data?.extracted_text || (typeof data === 'string' ? data : '');
      if (fallbackText && typeof fallbackText === 'string' && fallbackText.trim().length > 10) {
        chunksMap['General Studies'] = fallbackText;
      } else {
        chunksMap['General Studies'] = `# ${cleanRawFilenameToTitle(asset.name)}\n\nStudy notes extracted from document.`;
      }
    }

    setExtractingProgressValue(95);
    setExtractingProgress('Saving notes to your subjects...');

    const createdList: Array<{ id: string; subject: string; title: string; snippet?: string }> = [];
    const cloudSyncPromises: Promise<any>[] = [];

    for (const [subject, rawContent] of Object.entries(chunksMap)) {
      const content = getMarkdownContent(rawContent || '');
      const title = deriveAiNoteTitleFromContent(
        content,
        `${cleanRawFilenameToTitle(asset.name)} - ${subject}`
      );

      const notePayload = {
        title,
        subject: subject || 'General Studies',
        content,
        isStarred: false,
        tags: [subject || 'General Studies', 'AI Split'],
      };

      const localNote = addTrackerNote(notePayload);
      const finalId = localNote.id;

      const activeUser = user || auth.currentUser;
      if (activeUser) {
        cloudSyncPromises.push(
          createCloudNote({ ...notePayload, id: finalId }).catch((cloudErr) => {
            console.warn('Cloud sync error for split note:', cloudErr);
          })
        );
      }

      createdList.push({
        id: finalId,
        subject: subject || 'General Studies',
        title,
        snippet: content.replace(/[#*`_]/g, '').slice(0, 90).trim(),
      });
    }

    if (cloudSyncPromises.length > 0) {
      Promise.all(cloudSyncPromises).catch((e) => console.warn('Background cloud sync error:', e));
    }

    // Dismiss any active conflicting modals before presenting split results
    setShowAddModal(false);
    setShowViewModal(false);
    setShowUpdatesModal(false);
    setShowOptionalModal(false);
    setShowCustomModal(false);

    triggerSplitSuccess();
    setExtractingProgressValue(100);
    setExtractingProgress('Complete!');
    Haptics.notificationAsync();

    // Immediately dismiss extraction loader
    setIsExtractingMulti(false);

    if (createdList.length === 1) {
      // Directly open the subject note list immediately for UPSC students
      setActiveSubject(createdList[0].subject);
    } else {
      // Immediately present the multi-subject organization sheet
      setSplitResultModal({
        documentName: asset.name,
        notes: createdList,
      });
    }
  }, [addTrackerNote, user, triggerSplitSuccess, createCloudNote]);

  const handleProcessSharedSplitPdf = useCallback(async (sharedFile: { uri: string; name: string; size?: number; mimeType?: string }) => {
    const asset = {
      uri: sharedFile.uri,
      name: sharedFile.name || 'document.pdf',
      size: sharedFile.size || 0,
      mimeType: sharedFile.mimeType || 'application/pdf',
    };
    if (asset.size && asset.size > 100 * 1024 * 1024) {
      Alert.alert('File Too Large', 'Please select a document smaller than 100 MB.');
      return;
    }
    if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
      setAddTitle(cleanRawFilenameToTitle(asset.name));
    }
    try {
      const activeUser = user || auth.currentUser;
      if (!activeUser) {throw new Error('User not authenticated. Please log in.');}

      const splitCacheKey = `pdf_split_cache_${activeUser.uid}_${asset.name}_${asset.size}`;
      let data = await cacheManager.get<any>(splitCacheKey);

      if (!data) {
        const creditInfo = formatPdfSplitCredits(asset.size || 0);
        try {
          await deductCredit(activeUser.uid, creditInfo.credits, `AI Multi-Subject PDF Split (${creditInfo.sizeText})`);
        } catch (creditErr: any) {
          if (creditErr.message === 'INSUFFICIENT_CREDITS' || (profile && profile.credits < creditInfo.credits)) {
            setShowInsufficientCreditsModal(true);
            return;
          }
          Alert.alert('Credit Deduction Failed', creditErr?.message || 'Could not deduct AI credits.');
          return;
        }

        const jobId = `split_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        setExtractingFileName(asset.name);
        setExtractingProgressValue(5);
        setExtractingProgress('Uploading to AI Engine...');
        setIsExtractingMulti(true);

        let resolveFirestoreJob: ((val: any) => void) | null = null;
        let rejectFirestoreJob: ((err: any) => void) | null = null;
        const firestorePromise = new Promise<any>((resolve, reject) => {
          resolveFirestoreJob = resolve;
          rejectFirestoreJob = reject;
        });

        const jobRef = doc(db, 'extraction_jobs', jobId);
        const unsubProgress = onSnapshot(jobRef, (snap) => {
          if (!snap.exists()) {return;}
          const sData = snap.data();
          if (typeof sData?.progress === 'number') {
            setExtractingProgressValue(sData.progress);
          }
          if (typeof sData?.status === 'string') {
            setExtractingProgress(sData.status);
          }
          if (sData?.state === 'Completed' && (sData?.chunks || sData?.splits)) {
            if (resolveFirestoreJob) {resolveFirestoreJob(sData);}
          } else if (sData?.state === 'Failed') {
            if (rejectFirestoreJob) {rejectFirestoreJob(new Error(sData?.status || 'AI extraction failed on server.'));}
          }
        });

        const safeUri = await prepareFileForUpload(asset.uri, asset.name);
        const formData = new FormData();
        formData.append('pdf', {
          uri: safeUri,
          name: asset.name,
          type: asset.mimeType || 'application/pdf',
        } as any);
        formData.append('job_id', jobId);
        const combinedSubjects = [...allSubjects.core, ...allSubjects.optional];
        formData.append('allowed_subjects', combinedSubjects.join(', '));

        const apiUrl = process.env.EXPO_PUBLIC_EXTRACTOR_API_URL || API_BASE_URL;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6 * 60 * 1000);

        const token = await activeUser.getIdToken();
        const headers: Record<string, string> = {};
        if (token) {headers.Authorization = `Bearer ${token}`;}

        const httpPromise = fetch(`${apiUrl}/api/extract/advanced/pdf-split`, {
          method: 'POST',
          headers,
          body: formData,
          signal: controller.signal,
        }).then(async (response) => {
          const resText = await response.text();
          if (!response.ok) {
            let errMsg = 'AI PDF Extraction failed.';
            try {
              const errData = JSON.parse(resText);
              errMsg = errData.detail || errMsg;
            } catch {
              errMsg = `${errMsg} ${resText.slice(0, 150)}`;
            }
            throw new Error(errMsg);
          }
          try {
            return JSON.parse(resText);
          } catch {
            throw new Error(`JSON Parse error: ${resText.slice(0, 150)}`);
          }
        });

        try {
          data = await Promise.race([httpPromise, firestorePromise]);
        } catch (raceErr: any) {
          if (controller.signal.aborted) {
            throw raceErr;
          }
          console.warn('[Notes Tracker Mobile] HTTP connection dropped. Awaiting persistent Firestore channel...', raceErr);
          setExtractingProgress('Reconnecting... waiting for completion via cloud channel...');
          const fsFallbackResult = await Promise.race([
            firestorePromise,
            new Promise((_, reject) => setTimeout(() => reject(new Error('Extraction timed out after connection drop.')), 300_000)),
          ]);
          data = fsFallbackResult;
        } finally {
          clearTimeout(timeoutId);
          unsubProgress();
        }

        if (data && ((data.chunks && Object.keys(data.chunks).length > 0) || (data.splits && data.splits.length > 0))) {
          await cacheManager.set(splitCacheKey, data, 7 * 24 * 60 * 60 * 1000);
        }
      } else {
        setExtractingProgressValue(100);
        setExtractingProgress('Loaded chunks from instant cache!');
      }

      await processAndSaveSplits(data, asset);
    } catch (e: any) {
      Alert.alert('Split Failed', e?.message ?? 'Could not split multi-subject PDF.');
    } finally {
      setIsExtractingMulti(false);
      setExtractingProgress('');
      setExtractingProgressValue(0);
    }
  }, [addTitle, user, allSubjects.core, allSubjects.optional, processAndSaveSplits, profile, navigation]);

  const handlePickSplitPdf = async () => {
    try {
      const res = await DocumentPicker.pick({
        type: [types.pdf],
        copyTo: 'cachesDirectory',
      });
      if (res && res.length > 0) {
        const file = res[0];
        setPdfSplitFile({
          uri: file.fileCopyUri || file.uri,
          name: file.name || 'document.pdf',
          size: file.size || 0,
          mimeType: file.type || 'application/pdf',
        });
      }
    } catch (err) {
      if (!DocumentPicker.isCancel(err)) {
        Alert.alert('Error', 'Failed to pick PDF document.');
      }
    }
  };

  useEffect(() => {
    if (route?.params?.sharedFile) {
      const file = route.params.sharedFile;
      const mode = route?.params?.mode;
      const key = `${file?.uri}_${mode || 'single'}_${route?.params?.sharedAt || ''}`;
      if (file?.uri && handledSharedNotesUriRef.current !== key) {
        handledSharedNotesUriRef.current = key;
        navigation.setParams({ sharedFile: undefined, mode: undefined, sharedAt: undefined });
        setActiveSubject(null);
        if (mode === 'split') {
          handleProcessSharedSplitPdf(file);
        } else {
          handleProcessSharedFile(file);
        }
      }
    }
    if (route?.params?.sharedText) {
      const text = route.params.sharedText;
      const key = `${text}_${route?.params?.sharedAt || ''}`;
      if (text && handledSharedNotesUriRef.current !== key) {
        handledSharedNotesUriRef.current = key;
        navigation.setParams({ sharedText: undefined, sharedAt: undefined });
        setAddContent(text);
        setShowAddModal(true);
        if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
          setAddTitle(deriveAiNoteTitleFromContent(text, activeSubject || 'Study Note'));
        }
      }
    }
  }, [route?.params?.sharedFile, route?.params?.sharedText, route?.params?.sharedAt, route?.params?.mode, activeSubject, addTitle, navigation, handleProcessSharedFile, handleProcessSharedSplitPdf]);

  const extractPdfMultiSubject = async () => {
    let asset: any;
    try {
      const res = await DocumentPicker.pickSingle({
        type: [types.pdf, types.doc, types.docx],
        copyTo: 'cachesDirectory',
      });
      asset = { uri: res.fileCopyUri || res.uri, name: res.name || 'document', size: res.size ?? 0, mimeType: res.type || '' };
    } catch (err) {
      if (DocumentPicker.isCancel(err)) {return;}
      return;
    }

    // 100 MB Limit check natively in mobile app
    if (asset.size && asset.size > 100 * 1024 * 1024) {
      Alert.alert('File Too Large', 'Please select a document smaller than 100 MB.');
      return;
    }

    // Immediately clean filename and auto-populate title
    if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
      setAddTitle(cleanRawFilenameToTitle(asset.name));
    }

    try {
      if (!user) {throw new Error('User not authenticated.');}

      // Generate a real job_id so the backend can write Firestore progress
      const jobId = `split_${Date.now()}_${Math.random().toString(36).substring(7)}`;

      setExtractingFileName(asset.name);
      setExtractingProgressValue(5);
      setExtractingProgress('Uploading to AI Engine...');
      setIsExtractingMulti(true);

      // Subscribe to real backend progress via Firestore
      const jobRef = doc(db, 'extraction_jobs', jobId);
      const unsubProgress = onSnapshot(jobRef, (snap) => {
        if (!snap.exists()) {return;}
        const data = snap.data();
        if (typeof data?.progress === 'number') {
          setExtractingProgressValue(data.progress);
        }
        if (typeof data?.status === 'string') {
          setExtractingProgress(data.status);
        }
      });

      // Check File-Level PDF Split Cache
      const splitCacheKey = `pdf_split_cache_${user.uid}_${asset.name}_${asset.size}`;
      let data = await cacheManager.get<any>(splitCacheKey);

      if (!data) {
        const creditInfo = formatPdfSplitCredits(asset.size || 0);
        try {
          await deductCredit(user.uid, creditInfo.credits, `AI Multi-Subject PDF Split (${creditInfo.sizeText})`);
        } catch (creditErr: any) {
          if (creditErr.message === 'INSUFFICIENT_CREDITS' || (profile && profile.credits < creditInfo.credits)) {
            setShowInsufficientCreditsModal(true);
            return;
          }
          Alert.alert('Credit Deduction Failed', creditErr?.message || 'Could not deduct AI credits.');
          return;
        }

        const safeUri = await prepareFileForUpload(asset.uri, asset.name);
        const formData = new FormData();
        formData.append('pdf', {
          uri: safeUri,
          name: asset.name,
          type: asset.mimeType || 'application/pdf',
        } as any);
        formData.append('job_id', jobId);

        const combinedSubjects = [...allSubjects.core, ...allSubjects.optional];
        formData.append('allowed_subjects', combinedSubjects.join(', '));

        const apiUrl = process.env.EXPO_PUBLIC_EXTRACTOR_API_URL || API_BASE_URL;

        // 6-minute hard timeout for large PDF splitting
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6 * 60 * 1000);

        const token = await auth.currentUser?.getIdToken();
        const headers: Record<string, string> = {};
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }

        let resolveFirestoreJob: ((val: any) => void) | null = null;
        let rejectFirestoreJob: ((err: any) => void) | null = null;
        const firestorePromise = new Promise<any>((resolve, reject) => {
          resolveFirestoreJob = resolve;
          rejectFirestoreJob = reject;
        });

        // Update the progress listener to also resolve the completion payload
        const unsubSplitProgress = onSnapshot(jobRef, (snap) => {
          if (!snap.exists()) {return;}
          const sData = snap.data();
          if (typeof sData?.progress === 'number') {
            setExtractingProgressValue(sData.progress);
          }
          if (typeof sData?.status === 'string') {
            setExtractingProgress(sData.status);
          }
          if (sData?.state === 'Completed' && (sData?.chunks || sData?.splits)) {
            if (resolveFirestoreJob) {resolveFirestoreJob(sData);}
          } else if (sData?.state === 'Failed') {
            if (rejectFirestoreJob) {rejectFirestoreJob(new Error(sData?.status || 'AI extraction failed on server.'));}
          }
        });

        const httpPromise = fetch(`${apiUrl}/api/extract/advanced/pdf-split`, {
          method: 'POST',
          headers,
          body: formData,
          signal: controller.signal,
        }).then(async (response) => {
          const resText = await response.text();
          if (!response.ok) {
            let errMsg = 'AI PDF Extraction failed.';
            try {
              const errData = JSON.parse(resText);
              errMsg = errData.detail || errMsg;
            } catch (e) {
              errMsg = `${errMsg} ${resText.slice(0, 150)}`;
            }
            throw new Error(errMsg);
          }
          try {
            return JSON.parse(resText);
          } catch (e) {
            throw new Error(`JSON Parse error: ${resText.slice(0, 150)}`);
          }
        });

        try {
          data = await Promise.race([httpPromise, firestorePromise]);
        } catch (raceErr: any) {
          if (controller.signal.aborted) {
            throw raceErr;
          }
          console.warn('[Notes Tracker Mobile] HTTP connection dropped. Awaiting persistent Firestore channel...', raceErr);
          setExtractingProgress('Reconnecting... waiting for completion via cloud channel...');
          const fsFallbackResult = await Promise.race([
            firestorePromise,
            new Promise((_, reject) => setTimeout(() => reject(new Error('Extraction timed out after connection drop.')), 300_000)),
          ]);
          data = fsFallbackResult;
        } finally {
          clearTimeout(timeoutId);
          unsubSplitProgress();
        }

        if (data && ((data.chunks && Object.keys(data.chunks).length > 0) || (data.splits && data.splits.length > 0))) {
          await cacheManager.set(splitCacheKey, data, 7 * 24 * 60 * 60 * 1000);
        }
      } else {
        setExtractingProgressValue(100);
        setExtractingProgress('Loaded chunks from instant cache!');
      }

      await processAndSaveSplits(data, asset);
    } catch (e: any) {
      Alert.alert('Extraction failed', e?.message ?? 'Could not process PDF Split.');
    } finally {
      setIsExtractingMulti(false);
      setExtractingProgressValue(0);
      setExtractingProgress('');
    }
  };

  const generateNotes = async () => {
    if (!addTopic.trim()) {
      Alert.alert('Enter a topic', 'Please type a topic to generate notes for.');
      return;
    }
    if (!user) {
      Alert.alert('Authentication Required', 'Please log in to generate topic notes.');
      return;
    }
    try {
      await deductCredit(user.uid, 2, 'LangChain RAG Topic Notes');
    } catch (creditErr: any) {
      if (creditErr.message === 'INSUFFICIENT_CREDITS' || (profile && profile.credits < 2)) {
        setShowInsufficientCreditsModal(true);
        return;
      }
      Alert.alert('Credit Deduction Failed', creditErr?.message || 'Could not deduct AI credits.');
      return;
    }

    setIsExtracting(true);
    try {
      const { text, title } = await notesGenerate(addTopic.trim());
      if (text) {setAddContent(text);}
      const derived = title || deriveAiNoteTitleFromContent(text, addTopic.trim());
      setAddTitle(derived);
    } catch (e: any) {
      Alert.alert('Generation failed', e?.message ?? 'Could not generate notes. Please try again.');
    } finally {
      setIsExtracting(false);
    }
  };

  const resetAddModal = () => {
    setAddTitle('');
    setAddContent('');
    setAddTags('');
    setAddImage(null);
    setAddUrl('');
    setAddTopic('');
    setAddMode('type');
    setAddSubject(normalizeSubject(activeSubject || 'Polity'));
    setIsExtracting(false);
    setShowContentPreview(false);
  };

  const saveNote = async () => {
    const targetSubject = normalizeSubject(addSubject || activeSubject || 'Polity');
    const finalTitle = addTitle.trim() || deriveAiNoteTitleFromContent(addContent, targetSubject || 'Study Note');
    if (!finalTitle) {return;}
    let trimmedContent = addContent.trim();
    if (trimmedContent.length > 900000) {
      trimmedContent = trimmedContent.substring(0, 900000);
    }
    const tags = addTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const notePayload = {
      title: finalTitle,
      content: trimmedContent,
      subject: targetSubject,
      tags: tags.length > 0 ? tags : [targetSubject],
      isStarred: false,
      imageUri: addImage ?? undefined,
    };
    const localNote = addTrackerNote(notePayload);
    Haptics.notificationAsync();
    resetAddModal();
    setShowAddModal(false);
    // Sync to cloud (Firebase onSnapshot will merge it automatically)
    if (user) {
      await createCloudNote({ ...notePayload, id: localNote.id });
    }
    if (!activeSubject) {
      setActiveSubject(targetSubject);
    }
  };

  const s = styles(colors);

  return (
    <View style={[s.safeArea, { backgroundColor: '#FFFFFF' }]}>
      {/* Pristine White Canvas with Ethereal Luminous Blue Ambient Lighting */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient
          colors={['#FFFFFF', '#F8FAFC', '#F0F9FF', '#FFFFFF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {/* Soft Luminous Blue Refraction Orbs */}
        <View style={{ position: 'absolute', top: -40, left: -30, width: 320, height: 320, borderRadius: 160, backgroundColor: '#38BDF8', opacity: 0.12 }} />
        <View style={{ position: 'absolute', top: 200, right: -50, width: 340, height: 340, borderRadius: 170, backgroundColor: '#60A5FA', opacity: 0.10 }} />
        <View style={{ position: 'absolute', top: 520, left: -50, width: 300, height: 300, borderRadius: 150, backgroundColor: '#0284C7', opacity: 0.08 }} />
        <View style={{ position: 'absolute', bottom: -40, right: -30, width: 340, height: 340, borderRadius: 170, backgroundColor: '#38BDF8', opacity: 0.12 }} />
        <BlurView
          style={StyleSheet.absoluteFill}
          blurType="light"
          blurAmount={Platform.OS === 'ios' ? 25 : 20}
          reducedTransparencyFallbackColor="#FFFFFF"
        />
      </View>
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <StatusBar translucent={true} backgroundColor="transparent" barStyle="dark-content" />

      {/* Top Navigation Bar / Header */}
      <View style={s.header}>
        <View style={s.headerLeft}>
          {!!activeSubject && (
            <TouchableOpacity
              onPress={() => {
                setActiveSubject(null);
              }}
              style={s.backBtn}
              hitSlop={8}
            >
              <Feather name="arrow-left" size={20} color="#0F172A" />
            </TouchableOpacity>
          )}
          <View>
            <Text style={s.headerTitle} numberOfLines={1}>
              {activeSubject ?? 'Notes'}
            </Text>
            {activeSubject ? (
              <Text style={s.headerSubtitle}>
                {activeNotes.length} {activeNotes.length === 1 ? 'note' : 'notes'}
              </Text>
            ) : (
              <Text style={s.headerSubtitle}>
                {trackerNotes.length} {trackerNotes.length === 1 ? 'note' : 'notes'} across {allSubjects.core.length + (allSubjects.optional.length ? allSubjects.optional.length : 0)} folders
              </Text>
            )}
          </View>
        </View>

        <View style={s.headerRight}>
          {!activeSubject ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.selectionAsync();
                setShowPdfSplitModal(true);
                setPdfSplitFile(null);
              }}
              style={s.headerActionBtn}
            >
              <Feather name="upload-cloud" size={15} color="#FFFFFF" />
              <Text style={s.headerActionBtnText}>Extract PDF</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={s.addFab}
              onPress={() => {
                Haptics.selectionAsync();
                setShowAddModal(true);
              }}
              hitSlop={4}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={['#0284C7', '#0369A1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <Feather name="plus" size={19} color="#FFFFFF" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {!activeSubject && (
        <View style={s.glassSearchRow}>
          <BlurView
            style={StyleSheet.absoluteFill}
            blurType="light"
            blurAmount={20}
            reducedTransparencyFallbackColor="#FFFFFF"
          />
          <LinearGradient
            colors={['rgba(255, 255, 255, 0.95)', 'rgba(224, 242, 254, 0.60)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Feather name="search" size={17} color="#0284C7" style={s.searchIcon} />
          <TextInput
            ref={searchInputRef}
            style={s.glassSearchInput}
            placeholder="Search all notes, topics or tags..."
            placeholderTextColor="rgba(100, 116, 139, 0.65)"
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
              <Feather name="x-circle" size={16} color="#64748B" />
            </TouchableOpacity>
          )}
        </View>
      )}

      {isExtracting && !showAddModal && (
        <View style={{ paddingHorizontal: 16, marginBottom: 12 }}>
          <StepExtractionCard
            fileName={extractingFileName || (addMode === 'camera' ? 'Handwritten Note / Image' : 'Study Document')}
            progress={singlePipelineProgress}
            elapsedSeconds={singleElapsedSeconds}
            isCompleting={isSingleCompleting}
            statusText={
              extractingProgress ||
              (singlePipelineProgress < 28
                ? 'Step 1/3: Ingesting file & running AI OCR...'
                : singlePipelineProgress < 74
                ? 'Step 2/3: Structuring notes & Markdown context...'
                : 'Step 3/3: Finalizing notes with syllabus linkages...')
            }
            mode="single"
          />
        </View>
      )}

      {isExtractingMulti && (
        <View style={{ paddingHorizontal: 16, marginBottom: 12 }}>
          <StepExtractionCard
            fileName={extractingFileName || 'Multi-Subject PDF'}
            progress={splitPipelineProgress}
            elapsedSeconds={splitElapsedSeconds}
            isCompleting={isSplitCompleting}
            statusText={extractingProgress}
            mode="split"
          />
        </View>
      )}

      {activeSubject && (
        <View style={s.sortRow}>
          {([
            { key: 'newest', label: 'Newest', icon: 'clock' },
            { key: 'az', label: 'A–Z', icon: 'align-left' },
            { key: 'starred', label: 'Starred', icon: 'star' },
          ] as const).map((opt) => {
            const isActive = sortOption === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                style={[s.sortChip, isActive && s.sortChipActive]}
                onPress={() => {
                  Haptics.selectionAsync();
                  setSortOption(opt.key);
                }}
                activeOpacity={0.8}
              >
                {isActive && (
                  <LinearGradient
                    colors={['#0284C7', '#0369A1']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                )}
                <Feather
                  name={opt.icon as any}
                  size={12.5}
                  color={isActive ? '#FFFFFF' : '#64748B'}
                  style={{ marginRight: 6 }}
                />
                <Text style={[s.sortChipText, isActive && s.sortChipTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {searchQuery.trim() ? (
          <>
            <Text style={s.sectionLabel}>
              {searchResults.length} result{searchResults.length !== 1 ? 's' : ''}
            </Text>
            {searchResults.length === 0 ? (
              <View style={s.emptyBox}>
                <Feather name="search" size={32} color={colors.mutedForeground} />
                <Text style={s.emptyText}>No notes matched your search.</Text>
              </View>
            ) : (
              searchResults.map((note: TrackerNote) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  colors={colors}
                  onPress={() => openNote(note)}
                  onStar={() => toggleStar(note)}
                  onDelete={() => confirmDelete(note)}
                  pendingUpdatesCount={(noteUpdatesMap[note.id] ?? []).length}
                  onSeeUpdates={() => openUpdatesModal(note)}
                  isSelected={selectedNotes.includes(note.id)}
                  isSelectionMode={selectedNotes.length > 0}
                  onToggleSelect={() => toggleNoteSelection(note.id)}
                />
              ))
            )}
          </>
        ) : activeSubject ? (
          <>
            {activeNotes.length === 0 ? (
              <View style={s.emptyBox}>
                <Feather name="file-text" size={40} color={colors.mutedForeground} />
                <Text style={s.emptyText}>No notes yet for {activeSubject}.</Text>
                <Text style={s.emptyHint}>Tap + to add your first note.</Text>
              </View>
            ) : (
              activeNotes.map((note: TrackerNote) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  colors={colors}
                  onPress={() => openNote(note)}
                  onStar={() => toggleStar(note)}
                  onDelete={() => confirmDelete(note)}
                  pendingUpdatesCount={(noteUpdatesMap[note.id] ?? []).length}
                  onSeeUpdates={() => openUpdatesModal(note)}
                  isSelected={selectedNotes.includes(note.id)}
                  isSelectionMode={selectedNotes.length > 0}
                  onToggleSelect={() => toggleNoteSelection(note.id)}
                />
              ))
            )}
          </>
        ) : (
          <>
            {/* Quick Actions & Overview Bar - Soft Luminous Glass Capsules */}
            <View style={s.topStatsBar}>
              <View style={s.glassStatsPill}>
                <BlurView
                  style={StyleSheet.absoluteFill}
                  blurType="light"
                  blurAmount={20}
                  reducedTransparencyFallbackColor="#FFFFFF"
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(224, 242, 254, 0.60)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={[s.miniIconDot, { backgroundColor: 'rgba(2, 132, 199, 0.12)' }]}>
                  <Feather name="folder" size={13} color="#0284C7" />
                </View>
                <Text style={s.glassStatsPillText}>
                  {allSubjects.core.length + (allSubjects.optional.length ? allSubjects.optional.length : 0)} Folders
                </Text>
              </View>

              <View style={s.glassStatsPill}>
                <BlurView
                  style={StyleSheet.absoluteFill}
                  blurType="light"
                  blurAmount={20}
                  reducedTransparencyFallbackColor="#FFFFFF"
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(224, 242, 254, 0.60)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={[s.miniIconDot, { backgroundColor: 'rgba(2, 132, 199, 0.12)' }]}>
                  <Feather name="file-text" size={13} color="#0284C7" />
                </View>
                <Text style={s.glassStatsPillText}>
                  {trackerNotes.length} Notes
                </Text>
              </View>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  Haptics.selectionAsync();
                  setShowCustomModal(true);
                }}
                style={s.glassExtractPdfPill}
              >
                <Feather name="folder-plus" size={13} color="#FFFFFF" />
                <Text style={s.glassExtractPdfPillText}>New Folder</Text>
              </TouchableOpacity>
            </View>

            {/* Folders Section - Bento Grid */}
            <View style={s.sectionHeaderRow}>
              <View>
                <Text style={s.sectionTitle}>Folders</Text>
                <Text style={s.sectionSubtitle}>Tap a folder to browse and study notes</Text>
              </View>
            </View>

            {/* Core Folders 2-Column Bento Grid */}
            <View style={s.bentoGrid}>
              {allSubjects.core.map((subject) => {
                const count = notesForSubject(subject).length;
                const updatesCount = getSubjectUpdatesCount(subject);
                const accent = subjectColor(subject);

                return (
                  <SubjectCard
                    key={subject}
                    subject={subject}
                    count={count}
                    updatesCount={updatesCount}
                    accent={accent}
                    colors={colors}
                    onPress={async () => {
                      setActiveSubject(subject);
                      setSearchQuery('');
                      if (user?.uid) {
                        await setDoc(doc(db, 'users', user.uid), {
                          subjectViewedAt: {
                            [subject]: Date.now(),
                          },
                        }, { merge: true });
                      }
                    }}
                    onLongPress={
                      customSubjects.includes(subject)
                        ? () => {
                          Alert.alert('Remove folder?', `Remove "${subject}"?`, [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Remove',
                              style: 'destructive',
                              onPress: () => removeCustomSubject(subject),
                            },
                          ]);
                        }
                        : undefined
                    }
                  />
                );
              })}
            </View>

            {/* Optional Subject Section */}
            <View style={[s.sectionHeaderRow, { marginTop: 28 }]}>
              <View>
                <Text style={s.sectionTitle}>Optional</Text>
                <Text style={s.sectionSubtitle}>UPSC Optional Paper I & II</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setShowOptionalModal(true)}
                style={s.sectionAddBtn}
              >
                <Feather name="edit-3" size={13} color={colors.primary} />
                <Text style={s.sectionAddBtnText}>{optionalSubject ? 'Change' : 'Configure'}</Text>
              </TouchableOpacity>
            </View>

            {allSubjects.optional.length > 0 ? (
              <View style={s.bentoGrid}>
                {allSubjects.optional.map((subject) => {
                  const count = notesForSubject(subject).length;
                  const updatesCount = getSubjectUpdatesCount(subject);
                  const accent = subjectColor(subject);

                  return (
                    <SubjectCard
                      key={subject}
                      subject={subject}
                      count={count}
                      updatesCount={updatesCount}
                      accent={accent}
                      colors={colors}
                      onPress={async () => {
                        setActiveSubject(subject);
                        setSearchQuery('');
                        if (user?.uid) {
                          await setDoc(doc(db, 'users', user.uid), {
                            subjectViewedAt: {
                              [subject]: Date.now(),
                            },
                          }, { merge: true });
                        }
                      }}
                      onLongPress={() => {
                        Alert.alert('Remove optional subject?', `Remove "${subject}"?`, [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Remove',
                            style: 'destructive',
                            onPress: () => setOptionalSubject(null),
                          },
                        ]);
                      }}
                    />
                  );
                })}
              </View>
            ) : (
              <Pressable
                onPress={() => setShowOptionalModal(true)}
                style={({ pressed }) => [
                  s.configureOptionalCard,
                  pressed && { opacity: 0.8 },
                ]}
              >
                <BlurView
                  style={StyleSheet.absoluteFill}
                  blurType="light"
                  blurAmount={20}
                  reducedTransparencyFallbackColor="#FFFFFF"
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(224, 242, 254, 0.60)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={s.configureOptionalIconWrap}>
                  <Feather name="book-open" size={20} color="#0284C7" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.configureOptionalTitle}>Configure Optional Paper</Text>
                  <Text style={s.configureOptionalSub}>Choose your UPSC optional subjects to organize notes</Text>
                </View>
                <Feather name="chevron-right" size={16} color="#0284C7" />
              </Pressable>
            )}

            <View style={{ height: 80 }} />
          </>
        )}
      </ScrollView>

      {/* Add Note Modal */}
      <Modal
        visible={showAddModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onDismiss={resetAddModal}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <SafeAreaView style={[s.modal, { backgroundColor: '#f8fafc' }]}>
            {/* Header */}
            <View style={s.modalHeader}>
              <Text style={[s.modalTitle, { color: '#1e293b' }]}>New Note</Text>
              <TouchableOpacity
                onPress={() => { setShowAddModal(false); resetAddModal(); }}
                hitSlop={8}
              >
                <Feather name="x" size={22} color={'#1e293b'} />
              </TouchableOpacity>
            </View>

            {/* Mode tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0, flexShrink: 0 }}
              contentContainerStyle={s.modeTabs}
            >
              {(
                [
                  { key: 'type', icon: 'edit-2', label: 'Type' },
                  { key: 'camera', icon: 'camera', label: 'Camera' },
                  { key: 'pdf', icon: 'file-text', label: 'PDF / Doc' },
                ] as { key: AddMode; icon: string; label: string }[]
              ).map((tab) => (
                <TouchableOpacity
                  key={tab.key}
                  style={[
                    s.modeTab,
                    { borderColor: '#e2e8f0' },
                    addMode === tab.key && s.modeTabActive,
                  ]}
                  onPress={() => setAddMode(tab.key)}
                >
                  <Feather
                    name={tab.icon as any}
                    size={14}
                    color={addMode === tab.key ? '#fff' : colors.mutedForeground}
                  />
                  <Text
                    style={[
                      s.modeTabText,
                      { color: addMode === tab.key ? '#fff' : colors.mutedForeground },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <ScrollView contentContainerStyle={[s.modalScroll, { paddingBottom: 40 }]} keyboardShouldPersistTaps="handled">

              {/* ── AI Extraction Active Card (Shown whenever AI engine is running in ANY mode) ── */}
              {isExtracting && (
                <View style={{ marginBottom: 16 }}>
                  <StepExtractionCard
                    fileName={extractingFileName || (addMode === 'camera' ? 'Handwritten Note / Image' : 'Study Document')}
                    progress={singlePipelineProgress}
                    elapsedSeconds={singleElapsedSeconds}
                    isCompleting={isSingleCompleting}
                    statusText={
                      extractingProgress ||
                      (singlePipelineProgress < 28
                        ? 'Step 1/3: Reading image & running AI OCR...'
                        : singlePipelineProgress < 74
                        ? 'Step 2/3: Structuring notes & Markdown context...'
                        : 'Step 3/3: Finalizing notes with syllabus linkages...')
                    }
                    mode="single"
                  />
                </View>
              )}

              {/* ── Source-specific input ── */}

              {addMode === 'camera' && (
                <View style={s.sourceBlock}>
                  <Text style={[s.sourceHint, { color: '#475569' }]}>
                    Capture your handwritten notes — AI will extract the text automatically.
                  </Text>
                  {addImage && (
                    <View style={s.imagePreviewWrap}>
                      <Image source={{ uri: addImage }} style={s.imagePreview} resizeMode="cover" />
                      <View style={{
                        position: 'absolute',
                        top: 8,
                        left: 8,
                        backgroundColor: '#4F46E5',
                        borderRadius: 6,
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                      }}>
                        <Feather name="zap" size={11} color="#0F172A" />
                        <Text style={{ color: '#0F172A', fontSize: 11, fontWeight: '700' }}>AI OCR Source</Text>
                      </View>
                      <TouchableOpacity style={s.removeImgBtn} onPress={() => setAddImage(null)}>
                        <Feather name="x-circle" size={20} color="#fff" />
                      </TouchableOpacity>
                    </View>
                  )}
                  {!isExtracting && (
                    <View style={s.imageRow}>
                      <TouchableOpacity
                        style={[s.imageBtn, { borderColor: '#e2e8f0' }]}
                        onPress={captureForOcr}
                      >
                        <Feather name="camera" size={18} color={'#4f46e5'} />
                        <Text style={[s.imageBtnText, { color: '#4f46e5' }]}>Camera</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[s.imageBtn, { borderColor: '#e2e8f0' }]}
                        onPress={galleryForOcr}
                      >
                        <Feather name="image" size={18} color={'#4f46e5'} />
                        <Text style={[s.imageBtnText, { color: '#4f46e5' }]}>Gallery</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}

              {addMode === 'url' && (
                <View style={s.sourceBlock}>
                  <Text style={[s.sourceHint, { color: '#475569' }]}>
                    Paste any article or website URL — AI will extract and structure the content.
                  </Text>
                  <View style={s.urlRow}>
                    <TextInput
                      style={[s.urlInput, { color: '#1e293b', borderColor: '#e2e8f0' }]}
                      placeholder="https://..."
                      placeholderTextColor={colors.mutedForeground}
                      value={addUrl}
                      onChangeText={setAddUrl}
                      autoCapitalize="none"
                      keyboardType="url"
                      returnKeyType="go"
                      onSubmitEditing={extractFromUrl}
                    />
                    <TouchableOpacity
                      style={[s.urlBtn, { backgroundColor: '#4f46e5' }, isExtracting && { opacity: 0.5 }]}
                      onPress={extractFromUrl}
                      disabled={isExtracting}
                    >
                      {isExtracting ? (
                        <ExtractionLoader statusText="" color="#fff" size={18} />
                      ) : (
                        <Feather name="arrow-right" size={18} color="#fff" />
                      )}
                    </TouchableOpacity>
                  </View>
                  {isExtracting && (
                    <Text style={[s.extractingText, { color: '#475569', marginTop: 8 }]}>
                      Extracting content from URL…
                    </Text>
                  )}
                </View>
              )}

              {addMode === 'pdf' && (
                <View style={s.sourceBlock}>
                  <Text style={[s.sourceHint, { color: '#475569' }]}>
                    Upload a PDF or Word document — AI will convert it into clean study notes.
                  </Text>
                  {!isExtracting && (
                    <TouchableOpacity
                      style={[s.uploadBtn, { borderColor: '#4f46e5' }]}
                      onPress={pickPdfForExtraction}
                    >
                      <Feather name="upload-cloud" size={22} color={'#4f46e5'} />
                      <Text style={[s.uploadBtnText, { color: '#4f46e5' }]}>
                        Choose PDF or Word File
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {addMode === 'generate' && (
                <View style={s.sourceBlock}>
                  <Text style={[s.sourceHint, { color: '#475569' }]}>
                    Enter any UPSC topic — AI will generate comprehensive study notes instantly.
                  </Text>
                  <View style={s.urlRow}>
                    <TextInput
                      style={[s.urlInput, { color: '#1e293b', borderColor: '#e2e8f0' }]}
                      placeholder="e.g. Fundamental Rights, Federalism…"
                      placeholderTextColor={colors.mutedForeground}
                      value={addTopic}
                      onChangeText={setAddTopic}
                      returnKeyType="go"
                      onSubmitEditing={generateNotes}
                    />
                    <TouchableOpacity
                      style={[s.urlBtn, { backgroundColor: '#4f46e5' }, isExtracting && { opacity: 0.5 }]}
                      onPress={generateNotes}
                      disabled={isExtracting}
                    >
                      {isExtracting ? (
                        <ActivityIndicator color="#fff" size="small" />
                      ) : (
                        <Feather name="zap" size={18} color="#fff" />
                      )}
                    </TouchableOpacity>
                  </View>
                  {isExtracting && (
                    <Text style={[s.extractingText, { color: '#475569', marginTop: 8 }]}>
                      Generating notes with AI…
                    </Text>
                  )}
                </View>
              )}

              {/* ── Common fields (always shown) ── */}

              {/* Subject Selector */}
              <View style={s.fieldLabelRow}>
                <Text style={s.fieldLabel}>Subject *</Text>
                <Text style={{ fontSize: 12, color: '#475569', fontFamily: 'Inter_500Medium' }}>
                  Target: <Text style={{ color: subjectColor(addSubject), fontWeight: '700' }}>{addSubject}</Text>
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ flexGrow: 0, flexShrink: 0, marginBottom: 14 }}
                contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
              >
                {allSubjects.core.map((subj) => {
                  const isSelected = addSubject === subj;
                  return (
                    <TouchableOpacity
                      key={subj}
                      style={[
                        s.subjectChip,
                        isSelected
                          ? { backgroundColor: subjectColor(subj), borderColor: subjectColor(subj) }
                          : { borderColor: '#e2e8f0', backgroundColor: '#FFFFFF' },
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setAddSubject(subj);
                      }}
                    >
                      <View style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: isSelected ? '#FFFFFF' : subjectColor(subj),
                        marginRight: 6,
                      }} />
                      <Text
                        style={[
                          s.subjectChipText,
                          { color: isSelected ? '#FFFFFF' : '#334155' },
                          isSelected && { fontWeight: '700' },
                        ]}
                      >
                        {subj}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                {allSubjects.optional.map((subj) => {
                  const isSelected = addSubject === subj;
                  return (
                    <TouchableOpacity
                      key={subj}
                      style={[
                        s.subjectChip,
                        isSelected
                          ? { backgroundColor: '#4F46E5', borderColor: '#4F46E5' }
                          : { borderColor: '#e2e8f0', backgroundColor: '#FFFFFF' },
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setAddSubject(subj);
                      }}
                    >
                      <Text
                        style={[
                          s.subjectChipText,
                          { color: isSelected ? '#FFFFFF' : '#334155' },
                          isSelected && { fontWeight: '700' },
                        ]}
                      >
                        {subj} (Optional)
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={s.fieldLabelRow}>
                <Text style={s.fieldLabel}>Title *</Text>
                {addContent.trim().length > 0 && (
                  <TouchableOpacity
                    style={s.autoTitleBtn}
                    onPress={() => {
                      const derived = deriveAiNoteTitleFromContent(addContent, addTitle || activeSubject || undefined);
                      if (derived) {
                        Haptics.impactAsync();
                        setAddTitle(derived);
                      }
                    }}
                  >
                    <Feather name="zap" size={12} color="#4f46e5" />
                    <Text style={s.autoTitleBtnText}>Auto-Generate Title</Text>
                  </TouchableOpacity>
                )}
              </View>
              <TextInput
                style={[s.fieldInput, { color: '#1e293b', borderColor: '#e2e8f0' }]}
                placeholder="Note title..."
                placeholderTextColor={colors.mutedForeground}
                value={addTitle}
                onChangeText={setAddTitle}
              />

              {/* Content label + Edit/Preview toggle */}
              <View style={s.contentLabelRow}>
                <Text style={s.fieldLabel}>
                  {addMode === 'type' ? 'Content' : 'Extracted Content'}
                </Text>
                {addContent.length > 0 && (
                  <View style={s.previewToggleRow}>
                    <TouchableOpacity
                      style={[
                        s.previewToggleBtn,
                        !showContentPreview && { backgroundColor: '#4f46e5' },
                      ]}
                      onPress={() => setShowContentPreview(false)}
                    >
                      <Text style={[
                        s.previewToggleText,
                        { color: !showContentPreview ? '#fff' : colors.mutedForeground },
                      ]}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        s.previewToggleBtn,
                        showContentPreview && { backgroundColor: '#4f46e5' },
                      ]}
                      onPress={() => setShowContentPreview(true)}
                    >
                      <Text style={[
                        s.previewToggleText,
                        { color: showContentPreview ? '#fff' : colors.mutedForeground },
                      ]}>Preview</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {isExtracting && !addContent ? (
                <View style={[
                  s.fieldInput,
                  s.fieldTextarea,
                  {
                    backgroundColor: '#F8FAFC',
                    borderColor: '#818CF8',
                    borderStyle: 'dashed',
                    borderWidth: 1.5,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingVertical: 32,
                    gap: 12,
                  },
                ]}>
                  <ActivityIndicator size="large" color="#4F46E5" />
                  <Text style={{ fontSize: 14, fontFamily: 'Inter_700Bold', color: '#4F46E5', textAlign: 'center' }}>
                    Reading Handwritten Text & Content...
                  </Text>
                  <Text style={{ fontSize: 12, fontFamily: 'Inter_400Regular', color: '#475569', textAlign: 'center', paddingHorizontal: 16 }}>
                    AI engine is extracting text from your shared image. Extracted notes will appear here automatically.
                  </Text>
                </View>
              ) : showContentPreview && addContent.length > 0 ? (
                <View style={[s.previewBox, { borderColor: '#e2e8f0' }]}>
                  <Markdown style={buildMarkdownStyles(colors)}>{getMarkdownContent(addContent)}</Markdown>
                </View>
              ) : (
                <TextInput
                  style={[s.fieldInput, s.fieldTextarea, { color: '#1e293b', borderColor: '#e2e8f0' }]}
                  placeholder={
                    addMode === 'type'
                      ? 'Write your notes here…'
                      : 'Content will appear here after extraction — you can edit it.'
                  }
                  placeholderTextColor={colors.mutedForeground}
                  value={addContent}
                  onChangeText={(t) => { setAddContent(t); setShowContentPreview(false); }}
                  multiline
                  textAlignVertical="top"
                />
              )}

              <Text style={s.fieldLabel}>Tags (comma separated)</Text>
              <TextInput
                style={[s.fieldInput, { color: '#1e293b', borderColor: '#e2e8f0' }]}
                placeholder="e.g. federalism, article 370"
                placeholderTextColor={colors.mutedForeground}
                value={addTags}
                onChangeText={setAddTags}
                autoCapitalize="none"
              />

              {/* Image attach (type mode only) */}
              {addMode === 'type' && (
                <>
                  <Text style={s.fieldLabel}>Attach Image</Text>
                  {addImage ? (
                    <View style={[s.imagePreviewWrap, { marginBottom: 12 }]}>
                      <Image source={{ uri: addImage }} style={s.imagePreview} resizeMode="cover" />
                      <View style={{ position: 'absolute', bottom: 8, left: 8, right: 8, flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity
                          style={{
                            flex: 1,
                            backgroundColor: '#4F46E5',
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            paddingVertical: 8,
                            borderRadius: 8,
                            shadowColor: '#0F172A',
                            shadowOffset: { width: 0, height: 2 },
                            shadowOpacity: 0.25,
                            shadowRadius: 3.84,
                            elevation: 5,
                          }}
                          onPress={async () => {
                            setAddMode('camera');
                            setExtractingFileName('Attached Image');
                            setExtractingProgress('Scanning handwriting & extracting OCR...');
                            setExtractingProgressValue(15);
                            setIsExtracting(true);
                            try {
                              const rawB64 = await safeReadFileBase64(addImage);
                              if (!rawB64 || rawB64.length < 50) {
                                throw new Error('Could not read attached image. Please choose another.');
                              }
                              setExtractingProgressValue(25);
                              const text = await notesExtractOcr(`data:image/jpeg;base64,${rawB64}`, (msg, pct) => {
                                setExtractingProgress(msg);
                                setExtractingProgressValue(pct);
                              });
                              if (text) {
                                triggerSingleSuccess();
                                await new Promise((r) => setTimeout(r, 350));
                                setAddContent(text);
                                const derived = deriveAiNoteTitleFromContent(text, activeSubject || 'Study Note');
                                if (derived) {
                                  setAddTitle(derived);
                                } else if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
                                  setAddTitle('Handwritten Note');
                                }
                                Haptics.notificationAsync();
                              } else {
                                throw new Error('No text found in image.');
                              }
                            } catch (err: any) {
                              Alert.alert('OCR Extraction', err?.message || 'Could not extract text from image.');
                            } finally {
                              setIsExtracting(false);
                              setExtractingProgressValue(0);
                              setExtractingProgress('');
                            }
                          }}
                        >
                          <Feather name="zap" size={13} color="#fff" />
                          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Extract Text with AI OCR</Text>
                        </TouchableOpacity>
                      </View>
                      <TouchableOpacity style={s.removeImgBtn} onPress={() => setAddImage(null)}>
                        <Feather name="x-circle" size={20} color="#fff" />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={s.imageRow}>
                      <TouchableOpacity
                        style={[s.imageBtn, { borderColor: '#e2e8f0' }]}
                        onPress={pickImage}
                      >
                        <Feather name="image" size={18} color={'#4f46e5'} />
                        <Text style={[s.imageBtnText, { color: '#4f46e5' }]}>Gallery</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[s.imageBtn, { borderColor: '#e2e8f0' }]}
                        onPress={captureImage}
                      >
                        <Feather name="camera" size={18} color={'#4f46e5'} />
                        <Text style={[s.imageBtnText, { color: '#4f46e5' }]}>Camera</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              )}
            </ScrollView>

            <View style={[s.modalFooter, { borderTopColor: '#e2e8f0', paddingBottom: Platform.OS === 'ios' ? 24 : 16 }]}>
              <TouchableOpacity
                style={[
                  s.saveBtn,
                  (!addTitle.trim() || isExtracting) && s.saveBtnDisabled,
                  isExtracting && { opacity: 0.85, backgroundColor: '#4F39F6' },
                  !isExtracting && addTitle.trim().length > 0 && { opacity: 1.0, backgroundColor: '#4F39F6' },
                ]}
                onPress={saveNote}
                disabled={!addTitle.trim() || isExtracting}
              >
                {isExtracting ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                    <ActivityIndicator size="small" color="#0F172A" />
                    <Text style={s.saveBtnText}>AI Extracting Content ({Math.round(singlePipelineProgress)}%)... Please wait</Text>
                  </View>
                ) : (
                  <Text style={s.saveBtnText}>Save Note</Text>
                )}
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>

      {/* View/Edit Note Modal */}
      <Modal visible={showViewModal} animationType="slide" presentationStyle="pageSheet">
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Pristine Ambient White & Blue Refraction Canvas */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF' }]}>
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <LinearGradient
                colors={['#FFFFFF', '#F0F9FF', '#E0F2FE', '#BAE6FD', '#F0F9FF']}
                start={{ x: 0, y: 0 }}
                end={{ x: 0.6, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              {/* Soft Luminous Blue Refraction Orbs */}
              <View style={{ position: 'absolute', top: -40, right: -30, width: 360, height: 360, borderRadius: 180, backgroundColor: '#38BDF8', opacity: 0.22 }} />
              <View style={{ position: 'absolute', top: 260, left: -50, width: 340, height: 340, borderRadius: 170, backgroundColor: '#60A5FA', opacity: 0.18 }} />
              <View style={{ position: 'absolute', top: 580, right: -40, width: 320, height: 320, borderRadius: 160, backgroundColor: '#38BDF8', opacity: 0.16 }} />
              <View style={{ position: 'absolute', bottom: -40, left: -30, width: 360, height: 360, borderRadius: 180, backgroundColor: '#0284C7', opacity: 0.14 }} />
              <BlurView
                style={StyleSheet.absoluteFill}
                blurType="light"
                blurAmount={Platform.OS === 'ios' ? 30 : 20}
                reducedTransparencyFallbackColor="#FFFFFF"
              />
            </View>
          </View>

          <SafeAreaView style={{ flex: 1 }}>
            {viewingNote && (
              <>
                {/* Frosted Glass Top Navigation Bar */}
                <View style={s.viewModalNavBar}>
                  {/* Left: Close Button */}
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      setShowViewModal(false);
                      setIsEditing(false);
                    }}
                    hitSlop={8}
                    style={s.viewModalNavBtn}
                    activeOpacity={0.8}
                  >
                    <Feather name="x" size={19} color="#0F172A" />
                  </TouchableOpacity>

                  {/* Center: Frosted Folder Badge */}
                  <View style={s.viewModalSubjectPill}>
                    <View style={s.viewModalSubjectDot} />
                    <Text style={s.viewModalSubjectText}>{viewingNote.subject}</Text>
                  </View>

                  {/* Right: Actions Cluster */}
                  <View style={s.viewModalNavActions}>
                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync();
                        toggleStar(viewingNote);
                      }}
                      hitSlop={6}
                      style={s.viewModalNavBtn}
                      activeOpacity={0.8}
                    >
                      <Feather
                        name="star"
                        size={16}
                        color={viewingNote.isStarred ? '#F59E0B' : '#64748B'}
                      />
                    </TouchableOpacity>

                    {isEditing ? (
                      <TouchableOpacity
                        onPress={saveEdit}
                        hitSlop={6}
                        style={[s.viewModalNavBtn, s.viewModalSaveBtn]}
                        activeOpacity={0.8}
                      >
                        <Feather name="check" size={16} color="#FFFFFF" />
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        onPress={() => {
                          Haptics.selectionAsync();
                          setIsEditing(true);
                        }}
                        hitSlop={6}
                        style={s.viewModalNavBtn}
                        activeOpacity={0.8}
                      >
                        <Feather name="edit-2" size={15} color="#64748B" />
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.selectionAsync();
                        Share.share({
                          title: viewingNote.title,
                          message: `${viewingNote.title}\n\n${viewingNote.content}`,
                        });
                      }}
                      hitSlop={6}
                      style={s.viewModalNavBtn}
                      activeOpacity={0.8}
                    >
                      <Feather name="share-2" size={15} color="#64748B" />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync();
                        confirmDelete(viewingNote);
                      }}
                      hitSlop={6}
                      style={[s.viewModalNavBtn, s.viewModalDeleteBtn]}
                      activeOpacity={0.8}
                    >
                      <Feather name="trash-2" size={15} color="#EF4444" />
                    </TouchableOpacity>
                  </View>
                </View>

                <ScrollView
                  contentContainerStyle={s.modalScroll}
                  showsVerticalScrollIndicator={false}
                >
                  {/* Hero Header: Title & Meta */}
                  {isEditing ? (
                    <View style={s.editTitleContainer}>
                      <TextInput
                        style={s.editTitleInput}
                        value={editTitle}
                        onChangeText={setEditTitle}
                        placeholder="Note title..."
                        placeholderTextColor="#94A3B8"
                        multiline
                      />
                      {editContent.trim().length > 0 && (
                        <TouchableOpacity
                          style={s.autoTitleBtnMini}
                          onPress={() => {
                            const derived = deriveAiNoteTitleFromContent(editContent, viewingNote?.subject);
                            if (derived) {
                              Haptics.impactAsync();
                              setEditTitle(derived);
                            }
                          }}
                        >
                          <Feather name="zap" size={11} color="#0284C7" />
                          <Text style={s.autoTitleBtnText}>AI Title</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ) : (
                    <View style={s.heroTitleBlock}>
                      <Text style={s.heroNoteTitle}>
                        {formatNoteTitle(viewingNote.title)}
                      </Text>

                      <View style={s.heroMetaRow}>
                        <View style={s.heroMetaItem}>
                          <Feather name="calendar" size={13} color="#64748B" />
                          <Text style={s.heroMetaText}>
                            {new Date(viewingNote.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </Text>
                        </View>
                        <View style={s.heroMetaDot} />
                        <View style={s.heroMetaItem}>
                          <Feather name="clock" size={12.5} color="#64748B" />
                          <Text style={s.heroMetaText}>
                            {Math.max(1, Math.ceil((viewingNote.content || '').split(/\s+/).length / 180))} min read
                          </Text>
                        </View>
                        {viewingNote.fileUrl ? (
                          <TouchableOpacity
                            activeOpacity={0.7}
                            style={s.externalLinkBtn}
                            onPress={() => Linking.openURL(viewingNote.fileUrl!)}
                          >
                            <Feather name="file" size={11.5} color="#0284C7" />
                            <Text style={s.externalLinkBtnText}>Native PDF</Text>
                          </TouchableOpacity>
                        ) : null}
                        {(viewingNote.sourceUrl || (viewingNote.type === 'url' && viewingNote.sourceUrl)) ? (
                          <TouchableOpacity
                            activeOpacity={0.7}
                            style={s.externalLinkBtn}
                            onPress={() => Linking.openURL(viewingNote.sourceUrl!)}
                          >
                            <Feather name="globe" size={11.5} color="#0284C7" />
                            <Text style={s.externalLinkBtnText}>Source URL</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                      <View style={s.heroDivider} />
                    </View>
                  )}

                  {viewingNote.isExtracting && viewingNote.jobId ? (
                    <View style={{ marginBottom: 16 }}>
                      <ExtractionProgress jobId={viewingNote.jobId} colors={colors} />
                    </View>
                  ) : null}

                  {isEditing ? (
                    <View style={s.editContentCard}>
                      <TextInput
                        style={[s.fieldInput, s.fieldTextarea, { color: '#0F172A', borderColor: 'rgba(226, 232, 240, 0.8)' }]}
                        value={editContent}
                        onChangeText={setEditContent}
                        multiline
                        textAlignVertical="top"
                        placeholder="Write note in markdown..."
                        placeholderTextColor="#94A3B8"
                      />
                      <Text style={s.fieldLabel}>Tags</Text>
                      <TextInput
                        style={[s.fieldInput, { color: '#0F172A', borderColor: 'rgba(226, 232, 240, 0.8)' }]}
                        value={editTags}
                        onChangeText={setEditTags}
                        placeholder="e.g. prelims, gs2, judiciary"
                        placeholderTextColor="#94A3B8"
                        autoCapitalize="none"
                      />
                    </View>
                  ) : (
                    <>
                      {/* Seamless Luxury Editorial Reading Flow */}
                      <View style={s.readingFlowContainer}>
                        {viewingNote.imageUri && (
                          <View style={s.viewImageWrap}>
                            <Image
                              source={{ uri: viewingNote.imageUri }}
                              style={s.viewImage}
                              resizeMode="cover"
                            />
                          </View>
                        )}
                        {viewingNote.content ? (
                          <Markdown style={buildMarkdownStyles(colors)}>
                            {getMarkdownContent(viewingNote.content)}
                          </Markdown>
                        ) : (
                          <Text style={[s.noteContent, { color: '#64748B', fontStyle: 'italic' }]}>
                            No text content.
                          </Text>
                        )}
                        {viewingNote.tags.length > 0 && (
                          <View style={s.tagRow}>
                            {viewingNote.tags.map((tag) => (
                              <View key={tag} style={s.frostedTag}>
                                <Text style={s.frostedTagText}>#{tag}</Text>
                              </View>
                            ))}
                          </View>
                        )}
                      </View>

                      {/* Merged Sources Permanent Section */}
                      {viewingNote.mergedSources && viewingNote.mergedSources.length > 0 && (
                        <View style={s.mergedSourcesContainer}>
                          <View style={s.mergedSourcesHeader}>
                            <Feather name="layers" size={14} color="#059669" style={{ marginRight: 6 }} />
                            <Text style={s.mergedSourcesTitle}>
                              DOCUMENT COMPOSED FROM • {viewingNote.mergedSources.length} SOURCE{viewingNote.mergedSources.length !== 1 ? 'S' : ''}
                            </Text>
                          </View>

                          {viewingNote.mergedSources.map((src: any, i: number) => {
                            const key = `merged-src-${i}`;
                            const isOpen = expandedSources[key] !== false;
                            const isFullOpen = expandedSourcesFull[key] !== false;
                            const hasFullContent = src.content && src.content !== src.excerpt;

                            const isVault = (src.title || '').toLowerCase().includes('vault') || (src.source || '').toLowerCase().includes('vault') || (src.source || '').toLowerCase().includes('raw notes');

                            return (
                              <View key={i} style={[s.mergedSourceCard, { borderColor: isVault ? '#EDE9FE' : '#e2e8f0' }]}>
                                <TouchableOpacity
                                  style={[s.mergedSourceTrigger, { backgroundColor: isVault ? '#F5F3FF' : '#ffffff' }]}
                                  onPress={() => setExpandedSources(prev => ({ ...prev, [key]: !isOpen }))}
                                  activeOpacity={0.7}
                                >
                                  <View style={[s.mergedSourceNumberWrap, isVault && { backgroundColor: '#F3E8FF' }]}>
                                    <Text style={[s.mergedSourceNumberText, isVault && { color: '#7E22CE' }]}>{i + 1}</Text>
                                  </View>
                                  <View style={s.mergedSourceInfo}>
                                    <Text style={s.mergedSourceCardTitle} numberOfLines={1}>{src.title}</Text>
                                    <Text style={s.mergedSourceCardMeta}>{src.source} • {src.date}</Text>
                                  </View>
                                  <Feather name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={isVault ? '#8B5CF6' : '#10B981'} />
                                </TouchableOpacity>

                                {isOpen && (
                                  <View style={s.mergedSourceContent}>
                                    <View style={s.mergedSourceTagsRow}>
                                      <View style={[s.mergedSourceTag, { backgroundColor: isVault ? '#F3E8FF' : '#D1FAE5', borderColor: isVault ? '#E9D5FF' : '#A7F3D0' }]}>
                                        <Text style={[s.mergedSourceTagText, { color: isVault ? '#7E22CE' : '#047857' }]}>
                                          {isVault ? 'RAW NOTES' : 'GLOBAL NEWS'}
                                        </Text>
                                      </View>
                                      <View style={{ flex: 1 }} />
                                      <View style={s.mergedSourceDateBox}>
                                        <Text style={s.mergedSourceDateText}>DATE: {src.date}</Text>
                                      </View>
                                    </View>

                                    <View style={s.mergedSourceTextBox}>
                                      <Markdown style={buildMarkdownStyles(colors)}>
                                        {getMarkdownContent(isFullOpen ? (src.content || src.excerpt || 'No content available.') : (src.excerpt || src.content || 'No content available.'))}
                                      </Markdown>
                                      {hasFullContent && (
                                        <TouchableOpacity
                                          style={s.mergedSourceReadMoreBtn}
                                          onPress={() => setExpandedSourcesFull(prev => ({ ...prev, [key]: !isFullOpen }))}
                                        >
                                          <Text style={s.mergedSourceReadMoreText}>
                                            {isFullOpen ? 'Show Less' : 'Read Full Content'}
                                          </Text>
                                        </TouchableOpacity>
                                      )}
                                    </View>

                                    {src.imageUrl && !src.imageUrl.toLowerCase().endsWith('.pdf') ? (
                                      <Image source={{ uri: src.imageUrl }} style={s.mergedSourceImage} />
                                    ) : (
                                      isVault && (!src.excerpt || src.excerpt.includes('Note:')) && (
                                        <View style={s.mergedSourceStagedBox}>
                                          <View style={s.mergedSourceStagedIcon}>
                                            <Feather name="file-text" size={24} color="#F97316" />
                                          </View>
                                          <Text style={s.mergedSourceStagedText}>Staged Vault Document</Text>
                                        </View>
                                      )
                                    )}

                                    <View style={s.mergedSourceFooterBox}>
                                      <View style={s.mergedSourceSourceBox}>
                                        <Text style={s.mergedSourceSourceText}>SOURCE: {src.source}</Text>
                                      </View>
                                    </View>
                                  </View>
                                )}
                              </View>
                            );
                          })}
                        </View>
                      )}

                      {/* Synchronized Updates Section Inside Viewer (Parity with Website) */}
                      {(() => {
                        const viewingUpdates = viewingNote ? (noteUpdatesMap[viewingNote.id] || []) : [];
                        if (!viewingNote.hasUpdates || viewingUpdates.length === 0) return null;

                        return (
                          <View style={s.inDrawerUpdatesContainer}>
                            <View style={s.inDrawerUpdatesHeader}>
                              <Feather name="bell" size={16} color="#F97316" style={{ marginRight: 8 }} />
                              <Text style={s.inDrawerUpdatesTitle}>
                                GLOBAL SYNCHRONIZED UPDATES • {viewingUpdates.length} NEW
                              </Text>
                            </View>

                            {viewingUpdates.map((update, idx) => {
                              const updateKey = `viewing-${update.id || idx}`;
                              const isExpanded = !!expandedViewingUpdates[updateKey];
                              const isVault = (update as any).type === 'vault' ||
                                (update.source || '').toLowerCase().includes('raw notes') ||
                                (update.source || '').toLowerCase().includes('vault') ||
                                (update.title || '').toLowerCase().includes('[personal vault]');

                              return (
                                <View
                                  key={idx}
                                  style={[
                                    s.inDrawerUpdateCard,
                                    { borderColor: isVault ? '#DDD6FE' : '#FFEDD5', backgroundColor: '#FFFFFF' }
                                  ]}
                                >
                                  <View style={[s.inDrawerUpdateIndicator, { backgroundColor: isVault ? '#8B5CF6' : '#F97316' }]} />
                                  <View style={s.inDrawerUpdateHeaderRow}>
                                    <View style={{ flex: 1, paddingRight: 8 }}>
                                      <View style={[s.inDrawerBadge, { backgroundColor: isVault ? '#F3E8FF' : '#D1FAE5' }]}>
                                        <Text style={[s.inDrawerBadgeText, { color: isVault ? '#7E22CE' : '#047857' }]}>
                                          {isVault ? 'RAW NOTES' : 'GLOBAL NEWS'}
                                        </Text>
                                      </View>
                                      <Text style={s.inDrawerUpdateTitleText}>{update.title}</Text>
                                    </View>
                                    <View style={s.inDrawerDateBadge}>
                                      <Text style={s.inDrawerDateText}>
                                        {new Date(update.created_at).toLocaleDateString('en-IN', {
                                          day: 'numeric',
                                          month: 'short',
                                        })}
                                      </Text>
                                    </View>
                                  </View>

                                  <View style={s.inDrawerContentBox}>
                                    <Markdown style={buildMarkdownStyles(colors)}>
                                      {getMarkdownContent(
                                        isExpanded
                                          ? (update.content || update.excerpt || '')
                                          : ((update.excerpt || '').length > 220 ? (update.excerpt || '').substring(0, 220) + '...' : (update.excerpt || ''))
                                      )}
                                    </Markdown>
                                  </View>

                                  {update.id && (
                                    <TouchableOpacity
                                      onPress={() => setExpandedViewingUpdates(prev => ({ ...prev, [updateKey]: !isExpanded }))}
                                      style={s.inDrawerExpandBtn}
                                    >
                                      <Text style={s.inDrawerExpandText}>
                                        {isExpanded ? 'Show Less' : 'Read Full Content'}
                                      </Text>
                                    </TouchableOpacity>
                                  )}

                                  <View style={s.inDrawerSourceRow}>
                                    <Text style={s.inDrawerSourceText}>
                                      SOURCE: {update.source || 'Global Database'}
                                    </Text>
                                  </View>
                                </View>
                              );
                            })}

                            <View style={s.inDrawerActionsFooter}>
                              <View style={s.inDrawerCostBox}>
                                <Text style={s.inDrawerCostLabel}>ACTION COST</Text>
                                <Text style={s.inDrawerCostVal}>0.5 AI Credits</Text>
                              </View>
                              <View style={s.inDrawerBtnRow}>
                                <TouchableOpacity
                                  style={s.inDrawerIgnoreBtn}
                                  onPress={() => handleIgnoreAllUpdates(viewingNote)}
                                  disabled={updatesLoading}
                                >
                                  <Text style={s.inDrawerIgnoreText}>Ignore All</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  style={[s.inDrawerMergeBtn, updatesLoading && { opacity: 0.6 }]}
                                  onPress={() => handleMergeAllUpdates(viewingNote)}
                                  disabled={updatesLoading}
                                >
                                  {updatesLoading ? (
                                    <ActivityIndicator size="small" color="#0F172A" />
                                  ) : (
                                    <>
                                      <Feather name="zap" size={14} color="#0F172A" style={{ marginRight: 6 }} />
                                      <Text style={s.inDrawerMergeText}>Summarize & Merge</Text>
                                    </>
                                  )}
                                </TouchableOpacity>
                              </View>
                            </View>
                          </View>
                        );
                      })()}
                    </>
                  )}
                </ScrollView>
              </>
            )}
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Optional Subject Modal */}
      <Modal visible={showOptionalModal} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={[s.modal, { backgroundColor: '#f8fafc' }]}>
          <View style={s.modalHeader}>
            <Text style={[s.modalTitle, { color: '#1e293b' }]}>Optional Subject</Text>
            <TouchableOpacity onPress={() => { setShowOptionalModal(false); setCustomOptional(''); }} hitSlop={8}>
              <Feather name="x" size={22} color={'#1e293b'} />
            </TouchableOpacity>
          </View>
          <Text style={[s.modalSubtitle, { color: '#475569' }]}>
            One optional subject can be tracked at a time.
          </Text>
          <ScrollView contentContainerStyle={s.modalScroll}>
            <View style={s.optionalGrid}>
              {OPTIONAL_SUBJECTS.map((sub) => (
                <TouchableOpacity
                  key={sub}
                  style={[
                    s.optionalItem,
                    { borderColor: optionalSubject === sub ? '#4f46e5' : '#e2e8f0' },
                    optionalSubject === sub && { backgroundColor: '#4f46e5' + '15' },
                  ]}
                  onPress={() => {
                    setOptionalSubject(sub);
                    setShowOptionalModal(false);
                  }}
                >
                  <Text
                    style={[
                      s.optionalItemText,
                      { color: optionalSubject === sub ? '#4f46e5' : '#1e293b' },
                    ]}
                  >
                    {sub}
                  </Text>
                  {optionalSubject === sub && (
                    <Feather name="check" size={14} color={'#4f46e5'} />
                  )}
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[s.fieldLabel, { marginTop: 20 }]}>Custom Subject</Text>
            <View style={s.customRow}>
              <TextInput
                style={[s.fieldInput, { flex: 1, color: '#1e293b', borderColor: '#e2e8f0' }]}
                placeholder="e.g. Philosophy"
                placeholderTextColor={colors.mutedForeground}
                value={customOptional}
                onChangeText={setCustomOptional}
              />
              <TouchableOpacity
                style={[s.customAddBtn, { backgroundColor: '#4f46e5' }]}
                disabled={!customOptional.trim()}
                onPress={() => {
                  setOptionalSubject(customOptional.trim());
                  setShowOptionalModal(false);
                  setCustomOptional('');
                }}
              >
                <Text style={s.customAddBtnText}>Set</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Note Updates Modal */}
      <Modal
        visible={showUpdatesModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowUpdatesModal(false)}
      >
        <SafeAreaView style={[s.modal, { backgroundColor: '#f8fafc' }]}>
          <View style={s.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 18, fontFamily: 'Inter_700Bold', color: '#1e293b' }}>
                Note Updates
              </Text>
              {updatesModalNote && (
                <Text
                  style={{ fontSize: 12, fontFamily: 'Inter_400Regular', color: '#475569', marginTop: 4 }}
                  numberOfLines={1}
                >
                  {updatesModalNote.title}
                </Text>
              )}
            </View>
            <TouchableOpacity onPress={() => setShowUpdatesModal(false)} hitSlop={8}>
              <Feather name="x" size={22} color={'#1e293b'} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 16, gap: 16 }}
            showsVerticalScrollIndicator={false}
          >
            {pendingUpdatesForModal.length === 0 ? (
              <View style={s.emptyBox}>
                <Feather name="check-circle" size={32} color="#10B981" />
                <Text style={[s.emptyText, { color: '#475569' }]}>
                  All updates processed
                </Text>
              </View>
            ) : (
              pendingUpdatesForModal.map((update) => (
                <View
                  key={update.id}
                  style={[s.updateItem, { backgroundColor: '#ffffff', borderColor: '#e2e8f0' }]}
                >
                  <View style={s.updateItemHeader}>
                    <View style={s.updateDot} />
                    <Text style={[s.updateTitle, { color: '#1e293b' }]}>{update.title}</Text>
                    <Text style={[s.updateDate, { color: '#475569' }]}>
                      {new Date(update.created_at).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </Text>
                  </View>
                  {update.source ? (
                    (() => {
                      const isVault = update.source.toLowerCase().includes('vault') || update.source.toLowerCase().includes('raw note');
                      const bgColor = isVault ? '#F3E8FF' : '#10B98112';
                      const fgColor = isVault ? '#7E22CE' : '#10B981';
                      return (
                        <View style={[s.updateSourceRow, { backgroundColor: bgColor }]}>
                          <Feather name="database" size={11} color={fgColor} />
                          <Text style={[s.updateSourceText, { color: fgColor }]}>{update.source}</Text>
                        </View>
                      );
                    })()
                  ) : null}
                  <View style={s.updateContentBox}>
                    <Markdown style={buildMarkdownStyles(colors)}>
                      {getMarkdownContent(update.content)}
                    </Markdown>
                  </View>

                  <View style={[s.updateActionRow, { borderTopColor: '#e2e8f0' }]}>
                    <TouchableOpacity
                      style={s.updateActionBtn}
                      onPress={() => updatesModalNote && handleIgnoreUpdate(update, updatesModalNote)}
                      disabled={updatesLoading}
                    >
                      <Text style={[s.updateActionText, { color: '#475569' }]}>Ignore</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[s.updateActionBtn, { backgroundColor: '#10B9811A', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 }]}
                      onPress={() => updatesModalNote && handleMergeUpdate(update, updatesModalNote)}
                      disabled={updatesLoading}
                    >
                      <Text style={[s.updateActionText, { color: '#10B981', fontWeight: '600' }]}>Merge Update</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </ScrollView>

          {/* AI Merge Footer - Mirrored from Web App */}
          {pendingUpdatesForModal.length > 0 && updatesModalNote && (
            <View style={[s.modalFooter, { borderTopColor: '#e2e8f0', flexDirection: 'column', gap: 10, paddingBottom: insets.bottom || 20 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                <View>
                  <Text style={{ fontSize: 9, fontWeight: '900', color: '#475569', letterSpacing: 0.8, textTransform: 'uppercase' }}>
                    Action Cost
                  </Text>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#EA580C', backgroundColor: '#FFF7ED', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: '#FFEDD5', alignSelf: 'flex-start', marginTop: 2 }}>
                    0.5 AI Credits
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <TouchableOpacity
                    style={[s.ignoreAllBtn, { backgroundColor: colors.muted, borderColor: '#e2e8f0' }]}
                    onPress={() => handleIgnoreAllUpdates(updatesModalNote)}
                    disabled={updatesLoading}
                  >
                    <Text style={[s.ignoreAllBtnText, { color: '#1e293b' }]}>Ignore All</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[s.mergeAllBtn, updatesLoading && { opacity: 0.6 }]}
                    onPress={() => handleMergeAllUpdates(updatesModalNote)}
                    disabled={updatesLoading}
                  >
                    {updatesLoading ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <>
                        <Feather name="zap" size={16} color="#fff" />
                        <Text style={s.mergeAllBtnText}>AI Summarize & Merge</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}
        </SafeAreaView>
      </Modal>

      {/* Custom Core Subject Modal */}
      <Modal visible={showCustomModal} animationType="slide" presentationStyle="formSheet">
        <SafeAreaView style={[s.modal, { backgroundColor: '#f8fafc' }]}>
          <View style={s.modalHeader}>
            <Text style={[s.modalTitle, { color: '#1e293b' }]}>New Folder</Text>
            <TouchableOpacity onPress={() => { setShowCustomModal(false); setNewCustomSubject(''); }} hitSlop={8}>
              <Feather name="x" size={22} color={'#1e293b'} />
            </TouchableOpacity>
          </View>
          <View style={s.modalScroll}>
            <Text style={s.fieldLabel}>Subject / Topic Name</Text>
            <TextInput
              style={[s.fieldInput, { color: '#1e293b', borderColor: '#e2e8f0' }]}
              placeholder="e.g. Internal Security"
              placeholderTextColor={colors.mutedForeground}
              value={newCustomSubject}
              onChangeText={setNewCustomSubject}
              returnKeyType="done"
              onSubmitEditing={() => {
                if (newCustomSubject.trim()) {
                  addCustomSubject(newCustomSubject.trim());
                  setShowCustomModal(false);
                  setNewCustomSubject('');
                }
              }}
            />
            <TouchableOpacity
              style={[
                s.saveBtn,
                { marginTop: 16 },
                !newCustomSubject.trim() && s.saveBtnDisabled,
              ]}
              disabled={!newCustomSubject.trim()}
              onPress={() => {
                addCustomSubject(newCustomSubject.trim());
                setShowCustomModal(false);
                setNewCustomSubject('');
              }}
            >
              <Text style={s.saveBtnText}>Create Folder</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>

      {/* ─── AI MULTI-SUBJECT PDF EXTRACT / SPLIT MODAL (Parity with Website) ─── */}
      <Modal
        visible={showPdfSplitModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          setShowPdfSplitModal(false);
          setPdfSplitFile(null);
        }}
      >
        <SafeAreaView style={[s.modal, { backgroundColor: '#f8fafc' }]}>
          <View style={s.modalHeader}>
            <Text style={[s.modalTitle, { color: '#1e293b' }]}>AI Multi-Subject PDF Extract</Text>
            <TouchableOpacity
              onPress={() => {
                setShowPdfSplitModal(false);
                setPdfSplitFile(null);
              }}
              hitSlop={8}
            >
              <Feather name="x" size={22} color="#1e293b" />
            </TouchableOpacity>
          </View>

          <ScrollView style={s.modalScroll} contentContainerStyle={{ paddingBottom: 40 }}>
            <Text style={{ fontSize: 13, color: '#64748b', lineHeight: 20, marginBottom: 16 }}>
              Upload a comprehensive PDF. The AI will analyze the contents, chunk the data, and automatically map everything into Core Subjects as individual notes.
            </Text>

            {/* Optimization Tip */}
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              backgroundColor: '#fdf4ed',
              borderWidth: 1,
              borderColor: '#fed7aa',
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 10,
              marginBottom: 16,
            }}>
              <Feather name="zap" size={14} color="#f97316" />
              <Text style={{ fontSize: 11, color: '#8b5a2b', flex: 1, fontWeight: '500' }}>
                <Text style={{ fontWeight: '700' }}>Optimization Tip:</Text> Compress your PDF before uploading to conserve credits.
              </Text>
            </View>

            {/* File Pick Area */}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handlePickSplitPdf}
              style={{
                borderWidth: 2,
                borderStyle: 'dashed',
                borderColor: '#cbd5e1',
                borderRadius: 16,
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.08,
      shadowRadius: 24,
      elevation: 8,
                backgroundColor: '#ffffff',
                padding: 24,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 20,
              }}
            >
              {pdfSplitFile ? (
                (() => {
                  const mb = pdfSplitFile.size / (1024 * 1024);
                  const isMB = mb >= 1.0;
                  const sizeText = isMB ? `${mb.toFixed(1)} MB` : `${Math.round(pdfSplitFile.size / 1024)} KB`;
                  const credits = isMB ? Math.max(1, Math.round(mb)) : 1;
                  return (
                    <View style={{ alignItems: 'center' }}>
                      <Feather name="file-text" size={40} color="#f97316" style={{ marginBottom: 8 }} />
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#1e293b', textAlign: 'center' }} numberOfLines={1}>
                        {pdfSplitFile.name}
                      </Text>
                      <View style={{
                        marginTop: 10,
                        backgroundColor: '#fdf4ed',
                        borderWidth: 1,
                        borderColor: '#fed7aa',
                        paddingHorizontal: 12,
                        paddingVertical: 4,
                        borderRadius: 20,
                      }}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#f97316' }}>
                          {sizeText} · {credits} Credit{credits > 1 ? 's' : ''} Required
                        </Text>
                      </View>
                    </View>
                  );
                })()
              ) : (
                <View style={{ alignItems: 'center' }}>
                  <Feather name="upload-cloud" size={40} color="#64748b" style={{ marginBottom: 8 }} />
                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#475569', textAlign: 'center' }}>
                    Tap to select PDF Document
                  </Text>
                  <Text style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                    1 Credit per MB (minimum 1 Credit)
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            {/* Run Button */}
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={!pdfSplitFile || isExtractingMulti}
              onPress={() => {
                if (pdfSplitFile) {
                  setShowPdfSplitModal(false);
                  handleProcessSharedSplitPdf(pdfSplitFile);
                }
              }}
              style={[
                s.saveBtn,
                (!pdfSplitFile || isExtractingMulti) && s.saveBtnDisabled,
                { backgroundColor: '#f97316' },
              ]}
            >
              {isExtractingMulti ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Feather name="file-text" size={16} color="#ffffff" />
                  <Text style={s.saveBtnText}>
                    {pdfSplitFile
                      ? (() => {
                          const mb = pdfSplitFile.size / (1024 * 1024);
                          const isMB = mb >= 1.0;
                          const sizeText = isMB ? `${mb.toFixed(1)} MB` : `${Math.round(pdfSplitFile.size / 1024)} KB`;
                          const credits = isMB ? Math.max(1, Math.round(mb)) : 1;
                          return `Run AI PDF Split Engine (${credits} Credit${credits > 1 ? 's' : ''} for ${sizeText})`;
                        })()
                      : 'Select a PDF Document'}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Multi-Subject PDF Split Result Modal */}
      <Modal
        visible={!!splitResultModal && splitResultModal.notes.length > 0}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setSplitResultModal(null)}
      >
        <View style={s.splitModalOverlay}>
          <View style={[s.splitModalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {/* Header Icon */}
            <View style={s.splitModalIconWrap}>
              <View style={s.splitModalIconInner}>
                <Feather name="check" size={28} color="#10B981" />
              </View>
            </View>

            {/* Title & Subtitle */}
            <Text style={[s.splitModalTitle, { color: colors.foreground }]}>
              Notes Organized!
            </Text>
            <Text style={[s.splitModalSubtitle, { color: '#475569' }]}>
              Your document was analyzed and automatically organized into {splitResultModal?.notes.length} subject {splitResultModal?.notes.length === 1 ? 'folder' : 'folders'}:
            </Text>

            {/* Document Name Badge */}
            {splitResultModal?.documentName ? (
              <View style={[s.splitModalDocBadge, { backgroundColor: colors.background, borderColor: colors.border }]}>
                <Feather name="file-text" size={13} color="#6366F1" />
                <Text style={[s.splitModalDocText, { color: colors.foreground }]} numberOfLines={1}>
                  {splitResultModal.documentName}
                </Text>
              </View>
            ) : null}

            {/* Saved Notes List */}
            <ScrollView
              style={s.splitModalList}
              contentContainerStyle={{ gap: 10, paddingVertical: 2 }}
              showsVerticalScrollIndicator={true}
            >
              {splitResultModal?.notes.map((item, idx) => {
                const accent = subjectColor(item.subject);
                return (
                  <TouchableOpacity
                    key={`${item.subject}_${idx}`}
                    style={[
                      s.splitModalItem,
                      { backgroundColor: colors.background, borderColor: colors.border },
                    ]}
                    activeOpacity={0.7}
                    onPress={() => {
                      Haptics.impactAsync();
                      setActiveSubject(item.subject);
                      setSplitResultModal(null);
                    }}
                  >
                    <View style={s.splitModalItemHeader}>
                      <View style={[s.splitModalSubjectBadge, { backgroundColor: accent + '18', borderColor: accent + '33' }]}>
                        <View style={[s.splitModalSubjectDot, { backgroundColor: accent }]} />
                        <Text style={[s.splitModalSubjectText, { color: accent }]}>
                          {item.subject}
                        </Text>
                      </View>
                      <View style={s.splitModalActionHint}>
                        <Text style={[s.splitModalActionHintText, { color: accent }]}>Open Folder</Text>
                        <Feather name="chevron-right" size={14} color={accent} />
                      </View>
                    </View>

                    <Text style={[s.splitModalItemTitle, { color: colors.foreground }]} numberOfLines={2}>
                      {item.title}
                    </Text>

                    {item.snippet ? (
                      <Text style={[s.splitModalItemSnippet, { color: '#475569' }]} numberOfLines={2}>
                        {item.snippet}
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Action Buttons */}
            <View style={s.splitModalActions}>
              {splitResultModal?.notes[0]?.subject && (
                <TouchableOpacity
                  style={s.splitModalPrimaryBtn}
                  activeOpacity={0.85}
                  onPress={() => {
                    Haptics.impactAsync();
                    setActiveSubject(splitResultModal.notes[0].subject);
                    setSplitResultModal(null);
                  }}
                >
                  <LinearGradient
                    colors={['#4F46E5', '#3730A3']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={s.splitModalPrimaryGradient}
                  >
                    <Text style={s.splitModalPrimaryText}>
                      Open {splitResultModal.notes[0].subject} Notes
                    </Text>
                    <Feather name="arrow-right" size={16} color="#0F172A" />
                  </LinearGradient>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[s.splitModalSecondaryBtn, { borderColor: colors.border }]}
                activeOpacity={0.7}
                onPress={() => {
                  Haptics.impactAsync();
                  setActiveSubject(null);
                  setSplitResultModal(null);
                }}
              >
                <Text style={[s.splitModalSecondaryText, { color: '#475569' }]}>
                  View All Subjects
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ─── CELEBRATORY MERGE SUCCESS MODAL (Exact Parity with Website) ─── */}
      <Modal
        visible={!!mergeSuccessData}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setMergeSuccessData(null)}
      >
        <TouchableOpacity
          style={s.mergeSuccessOverlay}
          activeOpacity={1}
          onPress={() => setMergeSuccessData(null)}
        >
          <TouchableOpacity
            style={[s.mergeSuccessCard, { backgroundColor: colors.background, borderColor: colors.border }]}
            activeOpacity={1}
            onPress={(e) => e.stopPropagation()}
          >
            {/* Green Header */}
            <LinearGradient
              colors={['#10B981', '#059669']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.mergeSuccessHeader}
            >
              <View style={s.mergeSuccessHeaderRow}>
                <View style={s.mergeSuccessIconWrap}>
                  <Feather name="check" size={22} color="#0F172A" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.mergeSuccessBadgeText}>AI MERGE COMPLETE</Text>
                  <Text style={s.mergeSuccessTitleText} numberOfLines={1}>
                    {mergeSuccessData?.noteTitle}
                  </Text>
                </View>
              </View>
              <Text style={s.mergeSuccessSubtext}>
                {mergeSuccessData?.mergedItems.length} source{mergeSuccessData?.mergedItems.length !== 1 ? 's' : ''} successfully synthesized into your note.
              </Text>
            </LinearGradient>

            {/* Merged Items List */}
            <View style={s.mergeSuccessBody}>
              <Text style={[s.mergeSuccessSectionTitle, { color: '#475569' }]}>
                SOURCES INTEGRATED
              </Text>
              <ScrollView style={s.mergeSuccessScroll} showsVerticalScrollIndicator={false}>
                {mergeSuccessData?.mergedItems.map((item, i) => (
                  <View
                    key={i}
                    style={[s.mergeSuccessItemCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                  >
                    <View style={s.mergeSuccessNumberBadge}>
                      <Text style={s.mergeSuccessNumberText}>{i + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.mergeSuccessItemTitle, { color: colors.foreground }]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={[s.mergeSuccessItemMeta, { color: '#475569' }]}>
                        {item.source} · {item.date}
                      </Text>
                    </View>
                  </View>
                ))}
              </ScrollView>

              <TouchableOpacity
                style={s.mergeSuccessDoneBtn}
                onPress={() => setMergeSuccessData(null)}
              >
                <Text style={s.mergeSuccessDoneBtnText}>DONE</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* ─── FLOATING BULK ACTIONS BAR (Parity with Website) ─── */}
      {selectedNotes.length > 0 && (
        <View style={s.bulkActionBar}>
          <View style={s.bulkCountWrap}>
            <View style={s.bulkCountBadge}>
              <Text style={s.bulkCountBadgeText}>{selectedNotes.length}</Text>
            </View>
            <Text style={s.bulkCountLabel}>SELECTED</Text>
          </View>
          <View style={s.bulkDivider} />
          <View style={s.bulkBtnRow}>
            <TouchableOpacity
              onPress={() => handleBulkAction('delete')}
              disabled={isBulkProcessing}
              style={s.bulkBtn}
              hitSlop={8}
            >
              <Feather name="trash-2" size={18} color="#EF4444" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleBulkAction('disable')}
              disabled={isBulkProcessing}
              style={s.bulkBtn}
              hitSlop={8}
            >
              <Feather name="eye-off" size={18} color="#F97316" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleBulkAction('star')}
              disabled={isBulkProcessing}
              style={s.bulkBtn}
              hitSlop={8}
            >
              <Feather name="star" size={18} color="#F59E0B" />
            </TouchableOpacity>
          </View>
          <View style={s.bulkDivider} />
          <TouchableOpacity onPress={() => setSelectedNotes([])} style={s.bulkBtn} hitSlop={8}>
            <Feather name="x" size={18} color="#0F172A" />
          </TouchableOpacity>
        </View>
      )}

      {/* ─── INSUFFICIENT AI CREDITS MODAL (Parity with Website) ─── */}
      <Modal
        visible={showInsufficientCreditsModal}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setShowInsufficientCreditsModal(false)}
      >
        <View style={s.insufficientCreditsOverlay}>
          <View style={s.insufficientCreditsCard}>
            <View style={s.insufficientHeaderRow}>
              <Feather name="alert-circle" size={20} color="#F87171" />
              <Text style={s.insufficientTitle}>Insufficient AI Credits</Text>
            </View>
            <Text style={s.insufficientBody}>
              Your AI credits balance is too low to continue.
            </Text>
            <View style={s.insufficientBtnRow}>
              <TouchableOpacity
                style={s.insufficientDismissBtn}
                activeOpacity={0.8}
                onPress={() => setShowInsufficientCreditsModal(false)}
              >
                <Text style={s.insufficientDismissText}>Dismiss</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.insufficientPurchaseBtn}
                activeOpacity={0.8}
                onPress={() => {
                  setShowInsufficientCreditsModal(false);
                  navigation.navigate('Upgrade' as any);
                }}
              >
                <Text style={s.insufficientPurchaseText}>Purchase Credits</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      </View>
    </View>
  );
}

function getSubjectIconName(subject: string): string {
  const s = subject.toLowerCase();
  if (s.includes('polity') || s.includes('constitution')) return 'shield';
  if (s.includes('history')) return 'clock';
  if (s.includes('geo')) return 'map-pin';
  if (s.includes('economy') || s.includes('economics')) return 'trending-up';
  if (s.includes('env') || s.includes('ecology')) return 'feather';
  if (s.includes('art') || s.includes('culture')) return 'award';
  if (s.includes('science') || s.includes('tech')) return 'cpu';
  return 'folder';
}

function getSubjectCoverColors(subject: string, defaultAccent: string): [string, string] {
  const s = subject.toLowerCase();
  if (s.includes('polity')) return ['#4338CA', '#312E81'];
  if (s.includes('history')) return ['#0284C7', '#0369A1'];
  if (s.includes('geo')) return ['#0D9488', '#0F766E'];
  if (s.includes('economy')) return ['#D97706', '#B45309'];
  if (s.includes('env')) return ['#059669', '#047857'];
  if (s.includes('art') || s.includes('culture')) return ['#BE185D', '#9D174D'];
  if (s.includes('science') || s.includes('tech')) return ['#7C3AED', '#6D28D9'];
  return [defaultAccent || '#4F46E5', '#3730A3'];
}

function SubjectCard({
  subject,
  count,
  updatesCount = 0,
  accent,
  colors,
  onPress,
  onLongPress,
}: {
  subject: string;
  count: number;
  updatesCount?: number;
  accent: string;
  colors: ReturnType<typeof useColors>;
  isLast?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const s = styles(colors);
  const iconName = getSubjectIconName(subject);
  const blueGradient = getSubjectBlueGradient(subject);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        s.subjectCard,
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 },
      ]}
    >
      <BlurView
        style={StyleSheet.absoluteFill}
        blurType="light"
        blurAmount={30}
        reducedTransparencyFallbackColor="#FFFFFF"
      />
      {/* Frosted White to Luminous Azure Glass Gradient */}
      <LinearGradient
        colors={blueGradient}
        locations={[0, 0.35, 0.65, 0.88, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.3, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Specular Diagonal Glass Sheen Reflection */}
      <LinearGradient
        colors={[
          'rgba(255, 255, 255, 0.60)',
          'rgba(255, 255, 255, 0.15)',
          'transparent',
          'rgba(255, 255, 255, 0.10)',
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Top Specular Rim Catch */}
      <LinearGradient
        colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
      />

      <View style={s.subjectCardTop}>
        <View style={s.subjectIconCapsule}>
          <Feather name={iconName as any} size={23} color="#0F172A" />
        </View>

        {updatesCount > 0 ? (
          <View style={s.subjectUpdatePill}>
            <View style={s.subjectPulseDot} />
            <Text style={s.subjectUpdateText} numberOfLines={1}>
              {updatesCount} new
            </Text>
          </View>
        ) : (
          <View style={s.subjectCountPill}>
            <Text style={s.subjectCountText}>{count}</Text>
          </View>
        )}
      </View>

      <View style={s.subjectCardBody}>
        <Text style={s.subjectTitle} numberOfLines={2}>
          {subject}
        </Text>
        <View style={s.subjectCardFooter}>
          <Text style={s.subjectSubText}>
            {count} {count === 1 ? 'note' : 'notes'}
          </Text>
          <View style={s.subjectArrowWrap}>
            <Feather name="arrow-up-right" size={14} color="#0284C7" />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

function ExtractionProgress({ jobId, colors }: { jobId: string, colors: ReturnType<typeof useColors> }) {
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('Initializing...');

  useEffect(() => {
    if (!jobId) {return;}
    const unsubscribe = onSnapshot(doc(db, 'extraction_jobs', jobId), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.progress !== undefined) {setProgress(data.progress);}
        if (data.status) {setStatus(data.status);}
      }
    });
    return () => unsubscribe();
  }, [jobId]);

  return (
    <View style={{ marginTop: 12, backgroundColor: colors.muted, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ActivityIndicator size="small" color="#F97316" />
          <Text style={{ fontSize: 11, fontWeight: '700', color: '#F97316', textTransform: 'uppercase' }}>{status}</Text>
        </View>
        <Text style={{ fontSize: 11, fontWeight: '700', color: '#8B5A2B' }}>{progress}%</Text>
      </View>
      <View style={{ width: '100%', height: 6, backgroundColor: '#e2e8f0', borderRadius: 3, overflow: 'hidden' }}>
        <View style={{ width: `${progress}%`, height: '100%', backgroundColor: '#F97316', borderRadius: 3 }} />
      </View>
    </View>
  );
}

const NoteCard = React.memo(function NoteCard({
  note,
  colors,
  onPress,
  onStar,
  onDelete,
  pendingUpdatesCount = 0,
  onSeeUpdates,
  isSelected = false,
  isSelectionMode = false,
  onToggleSelect,
}: {
  note: TrackerNote;
  colors: ReturnType<typeof useColors>;
  onPress: () => void;
  onStar: () => void;
  onDelete: () => void;
  pendingUpdatesCount?: number;
  onSeeUpdates?: () => void;
  isSelected?: boolean;
  isSelectionMode?: boolean;
  onToggleSelect?: () => void;
}) {
  const s = useMemo(() => styles(colors), [colors]);
  const accent = subjectColor(note.subject);
  const hasUpdates = pendingUpdatesCount > 0;
  const updateColor = hasUpdates ? '#10B981' : colors.mutedForeground;

  return (
    <Pressable
      style={({ pressed }) => [
        s.noteCard,
        isSelected && s.noteCardSelected,
        pressed && { opacity: 0.94, transform: [{ scale: 0.985 }] },
      ]}
      onPress={isSelectionMode ? onToggleSelect : onPress}
      onLongPress={isSelectionMode ? onToggleSelect : (onToggleSelect || onDelete)}
    >
      <BlurView
        style={StyleSheet.absoluteFill}
        blurType="light"
        blurAmount={Platform.OS === 'ios' ? 28 : 20}
        reducedTransparencyFallbackColor="#FFFFFF"
      />
      {/* Pristine Frosted White Glass with subtle Ethereal Cyan Bloom */}
      <LinearGradient
        colors={[
          'rgba(255, 255, 255, 0.97)',
          'rgba(255, 255, 255, 0.92)',
          'rgba(240, 249, 255, 0.68)',
          'rgba(219, 239, 254, 0.55)',
        ]}
        locations={[0, 0.45, 0.78, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Secondary Luminous Glass Sheen */}
      <LinearGradient
        colors={[
          'rgba(255, 255, 255, 0.55)',
          'rgba(255, 255, 255, 0.12)',
          'transparent',
          'rgba(255, 255, 255, 0.08)',
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Top Specular Rim Catch */}
      <LinearGradient
        colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
      />
      <View style={s.noteCardContent}>
        {/* Top Header: Floating Outline Icon on Left + Badges & Star on Right */}
        <View style={s.noteCardTop}>
          <View style={s.noteIconWrap}>
            <Feather name="file-text" size={21} color="#0284C7" />
          </View>

          <View style={s.noteCardTopActions}>
            {hasUpdates && !note.isStaged && (
              <TouchableOpacity
                style={s.updatesPill}
                onPress={onSeeUpdates}
                activeOpacity={0.8}
              >
                <View style={s.noteUpdatesDot} />
                <Text style={s.updatesPillText}>
                  {pendingUpdatesCount} {pendingUpdatesCount > 1 ? 'new updates' : 'new update'}
                </Text>
              </TouchableOpacity>
            )}

            {isSelectionMode ? (
              <TouchableOpacity
                onPress={onToggleSelect}
                hitSlop={8}
                style={[s.selectionCheckbox, isSelected && s.selectionCheckboxActive]}
              >
                {isSelected && <Feather name="check" size={12} color="#FFFFFF" />}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync();
                  onStar();
                }}
                hitSlop={8}
                style={s.noteStarBtn}
                activeOpacity={0.8}
              >
                <Feather
                  name="star"
                  size={15}
                  color={note.isStarred ? '#F59E0B' : '#94A3B8'}
                />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Title */}
        <Text style={s.noteTitle} numberOfLines={2}>
          {formatNoteTitle(note.title)}
        </Text>

        {/* Snippet */}
        {note.content ? (
          <Text style={s.noteSnippet} numberOfLines={2}>
            {getPlainTextSnippet(note.content)}
          </Text>
        ) : note.imageUri ? (
          <Text style={[s.noteSnippet, { fontStyle: 'italic' }]}>
            📷 Image attached
          </Text>
        ) : null}

        {note.isExtracting && note.jobId && (
          <ExtractionProgress jobId={note.jobId} colors={colors} />
        )}

        {/* Bottom Footer: Date & Staged Tag on Left + Signature Frosted Circular Arrow on Right */}
        <View style={s.noteCardFooter}>
          <View style={s.noteDateWrap}>
            <Feather name="calendar" size={12.5} color="#64748B" />
            <Text style={s.noteDateText}>
              {new Date(note.createdAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
              })}
            </Text>
            {note.isStaged && (
              <View style={s.noteRawBadge}>
                <Text style={s.noteRawBadgeText}>Raw</Text>
              </View>
            )}
          </View>

          <View style={s.noteCardArrow}>
            <Feather name="arrow-up-right" size={14} color="#0284C7" />
          </View>
        </View>
      </View>
    </Pressable>
  );
});

const FONTS = {
  heading: Platform.select({
    ios: 'Helvetica Neue',
    android: 'sans-serif-medium',
    default: 'System',
  }),
  ui: Platform.select({
    ios: 'Helvetica Neue',
    android: 'sans-serif',
    default: 'System',
  }),
};

function styles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: 'transparent' },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 22,
      paddingTop: 12,
      paddingBottom: 16,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      flex: 1,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(255, 255, 255, 0.90)',
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.95)',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
      marginRight: 6,
    },
    headerTitle: {
      fontSize: 28,
      fontWeight: '800',
      fontFamily: FONTS.heading,
      color: '#0F172A',
      letterSpacing: -0.6,
    },
    headerSubtitle: {
      fontSize: 13,
      fontWeight: '500',
      fontFamily: FONTS.ui,
      color: '#64748B',
      marginTop: 2,
    },
    glassHeaderActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#0284C7',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 22,
      gap: 6,
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 10,
      elevation: 4,
    },
    glassHeaderActionBtnText: {
      fontSize: 12.5,
      fontWeight: '700',
      fontFamily: FONTS.ui,
      color: '#FFFFFF',
      letterSpacing: -0.2,
    },
    headerActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#0284C7',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      gap: 6,
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.30,
      shadowRadius: 8,
      elevation: 4,
    },
    headerActionBtnText: {
      fontSize: 12.5,
      fontWeight: '700',
      fontFamily: FONTS.ui,
      color: '#FFFFFF',
      letterSpacing: -0.2,
    },
    addFab: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.35,
      shadowRadius: 10,
      elevation: 4,
    },
    glassSearchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 22,
      marginBottom: 16,
      backgroundColor: 'rgba(240, 249, 255, 0.85)',
      borderWidth: 1,
      borderColor: 'rgba(186, 230, 253, 0.70)',
      borderRadius: 22,
      paddingHorizontal: 16,
      height: 48,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.06,
      shadowRadius: 10,
      elevation: 2,
    },
    glassSearchInput: {
      flex: 1,
      fontSize: 14,
      fontWeight: '500',
      fontFamily: FONTS.ui,
      color: '#0F172A',
    },
    topStatsBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 22,
      marginBottom: 20,
    },
    glassStatsPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      backgroundColor: 'rgba(240, 249, 255, 0.85)',
      borderWidth: 1,
      borderColor: 'rgba(186, 230, 253, 0.70)',
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 22,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.06,
      shadowRadius: 8,
      elevation: 2,
    },
    miniIconDot: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
    },
    glassStatsPillText: {
      fontSize: 12,
      fontWeight: '700',
      fontFamily: FONTS.ui,
      color: '#0284C7',
      letterSpacing: -0.2,
    },
    glassExtractPdfPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginLeft: 'auto',
      backgroundColor: '#0284C7',
      paddingHorizontal: 13,
      paddingVertical: 7.5,
      borderRadius: 22,
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.30,
      shadowRadius: 8,
      elevation: 3,
    },
    glassExtractPdfPillText: {
      fontSize: 12,
      fontWeight: '700',
      fontFamily: FONTS.ui,
      color: '#FFFFFF',
      letterSpacing: -0.2,
    },
    statsPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(240, 249, 255, 0.85)',
      borderWidth: 1,
      borderColor: 'rgba(186, 230, 253, 0.70)',
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 20,
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 4,
      elevation: 1,
    },
    statsPillText: {
      fontSize: 12.5,
      fontWeight: '600',
      fontFamily: FONTS.ui,
      color: '#0284C7',
      letterSpacing: -0.2,
    },
    extractPdfActionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginLeft: 'auto',
      backgroundColor: '#0284C7',
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 20,
    },
    extractPdfActionPillText: {
      fontSize: 12.5,
      fontWeight: '600',
      fontFamily: FONTS.ui,
      color: '#FFFFFF',
      letterSpacing: -0.2,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: '800',
      fontFamily: FONTS.heading,
      color: '#0F172A',
      letterSpacing: -0.3,
    },
    sectionSubtitle: {
      fontSize: 12.5,
      fontWeight: '500',
      fontFamily: FONTS.ui,
      color: '#64748B',
      marginTop: 2,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
      paddingHorizontal: 22,
    },
    sectionAddBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 4,
      paddingHorizontal: 6,
    },
    sectionAddBtnText: {
      color: '#0284C7',
      fontSize: 13,
      fontWeight: '700',
      fontFamily: FONTS.ui,
      letterSpacing: -0.2,
    },
    extractPdfBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(255, 255, 255, 0.12)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.25)',
      paddingHorizontal: 12,
      paddingVertical: 6.5,
      borderRadius: 20,
      gap: 5,
    },
    extractPdfBtnText: {
      color: '#FFFFFF',
      fontWeight: '600',
      fontFamily: FONTS.ui,
      fontSize: 12,
      letterSpacing: -0.2,
    },
    multiExtractProgress: {
      marginHorizontal: 20,
      marginBottom: 12,
      padding: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.2)',
      backgroundColor: 'rgba(255, 255, 255, 0.1)',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.15,
      shadowRadius: 10,
      elevation: 3,
    },
    syncBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginHorizontal: 16,
      marginBottom: 8,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 10,
      borderWidth: 1,
    },
    syncBannerText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '500',
      fontFamily: FONTS.ui,
    },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 20,
      marginBottom: 16,
      backgroundColor: 'rgba(9, 21, 45, 0.55)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.15)',
      borderRadius: 16,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.18,
      shadowRadius: 18,
      elevation: 4,
      paddingHorizontal: 14,
      height: 46,
    },
    searchIcon: { marginRight: 10 },
    searchInput: {
      flex: 1,
      fontSize: 14,
      fontWeight: '400',
      fontFamily: FONTS.ui,
      color: '#FFFFFF',
    },
    sortRow: {
      flexDirection: 'row',
      paddingHorizontal: 22,
      marginBottom: 16,
      gap: 8,
    },
    sortChip: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 7.5,
      borderRadius: 18,
      backgroundColor: 'rgba(255, 255, 255, 0.88)',
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.95)',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.04,
      shadowRadius: 4,
      overflow: 'hidden',
    },
    sortChipActive: {
      backgroundColor: '#0284C7',
      borderColor: '#0284C7',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.28,
      shadowRadius: 8,
      elevation: 3,
    },
    sortChipText: {
      fontSize: 12.5,
      fontWeight: '600',
      fontFamily: FONTS.ui,
      color: '#64748B',
    },
    sortChipTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    scroll: { paddingHorizontal: 22, paddingBottom: 40 },
    sectionLabel: {
      fontSize: 12,
      fontWeight: '700',
      fontFamily: FONTS.heading,
      color: '#0284C7',
      textTransform: 'uppercase',
      letterSpacing: 0.7,
    },
    bentoGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
      justifyContent: 'space-between',
    },
    subjectCard: {
      width: '48%',
      borderRadius: 28,
      padding: 18,
      borderWidth: 1.5,
      borderColor: 'rgba(255, 255, 255, 0.92)',
      shadowColor: '#38BDF8',
      shadowOffset: { width: 0, height: 14 },
      shadowOpacity: 0.16,
      shadowRadius: 22,
      elevation: 6,
      justifyContent: 'space-between',
      minHeight: 156,
      overflow: 'hidden',
    },
    subjectCardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    subjectIconCapsule: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    subjectUpdatePill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(255, 255, 255, 0.88)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.95)',
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 14,
      gap: 5,
      alignSelf: 'flex-start',
      flexShrink: 0,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.04,
      shadowRadius: 4,
    },
    subjectPulseDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: '#0284C7',
    },
    subjectUpdateText: {
      fontSize: 11,
      fontWeight: '700',
      fontFamily: FONTS.ui,
      color: '#0284C7',
      lineHeight: 14,
      flexShrink: 0,
    },
    subjectCountPill: {
      paddingHorizontal: 9.5,
      paddingVertical: 3.5,
      borderRadius: 12,
      backgroundColor: 'rgba(255, 255, 255, 0.85)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.95)',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.03,
      shadowRadius: 4,
    },
    subjectCountText: {
      fontSize: 11.5,
      fontWeight: '700',
      fontFamily: FONTS.ui,
      color: '#64748B',
    },
    subjectCardBody: {
      gap: 4,
    },
    subjectTitle: {
      fontFamily: FONTS.heading,
      fontSize: 18,
      fontWeight: '800',
      color: '#0F172A',
      letterSpacing: -0.4,
      lineHeight: 23,
    },
    subjectCardFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 6,
    },
    subjectSubText: {
      fontFamily: FONTS.ui,
      fontSize: 12.5,
      fontWeight: '500',
      color: '#64748B',
    },
    subjectArrowWrap: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: 'rgba(255, 255, 255, 0.92)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.95)',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.10,
      shadowRadius: 6,
      elevation: 2,
    },
    glassBottomGleam: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      height: 3.5,
      opacity: 0.9,
    },
    configureOptionalCard: {
      backgroundColor: 'rgba(240, 247, 255, 0.75)',
      borderRadius: 22,
      borderWidth: 1.5,
      borderColor: 'rgba(186, 230, 253, 0.8)',
      borderStyle: 'dashed',
      padding: 16,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 10,
      elevation: 2,
      overflow: 'hidden',
    },
    configureOptionalIconWrap: {
      width: 44,
      height: 44,
      borderRadius: 15,
      backgroundColor: '#FFFFFF',
      borderWidth: 1,
      borderColor: 'rgba(186, 230, 253, 0.8)',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 6,
    },
    configureOptionalTitle: {
      fontFamily: FONTS.heading,
      fontSize: 15,
      fontWeight: '800',
      color: '#0F172A',
      letterSpacing: -0.2,
    },
    configureOptionalSub: {
      fontFamily: FONTS.ui,
      fontSize: 12,
      fontWeight: '400',
      color: '#64748B',
      marginTop: 2,
    },
    unifiedGroupCard: {
      borderRadius: 18,
      borderWidth: 1,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.03,
      shadowRadius: 8,
      elevation: 2,
    },
    folderRowWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 15,
      paddingHorizontal: 16,
      gap: 12,
    },
    folderRowBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    folderLeftCol: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      flex: 1,
    },
    folderDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    folderTitleText: {
      fontFamily: FONTS.heading,
      fontSize: 15,
      fontWeight: '600',
      letterSpacing: -0.2,
      flex: 1,
    },
    folderRightCol: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    folderUpdateBadge: {
      backgroundColor: '#EF4444',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 10,
      minWidth: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    folderUpdateBadgeText: {
      color: '#0F172A',
      fontSize: 10,
      fontWeight: '700',
      fontFamily: FONTS.heading,
    },
    folderCountText: {
      fontFamily: FONTS.ui,
      fontSize: 13,
      fontWeight: '500',
    },
    subjectDot: {
      position: 'absolute',
      top: 12,
      right: 12,
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    emptyBox: {
      alignItems: 'center',
      paddingVertical: 60,
      gap: 12,
    },
    emptyText: {
      fontSize: 16,
      fontFamily: 'Inter_600SemiBold',
      color: '#64748B',
      textAlign: 'center',
    },
    emptyHint: {
      fontSize: 13,
      fontFamily: 'Inter_400Regular',
      color: '#0284C7',
    },
    noteCard: {
      borderRadius: 24,
      shadowColor: '#38BDF8',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.13,
      shadowRadius: 18,
      elevation: 4,
      marginBottom: 14,
      borderWidth: 1.5,
      borderColor: 'rgba(255, 255, 255, 0.95)',
      overflow: 'hidden',
    },
    noteCardSelected: {
      borderWidth: 2,
      borderColor: '#0284C7',
      backgroundColor: 'rgba(2, 132, 199, 0.10)',
    },
    noteCardContent: {
      padding: 18,
    },
    noteCardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    noteIconWrap: {
      // Pure floating outline icon, no background, no border
    },
    noteCardTopActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    noteStarBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: 'rgba(255, 255, 255, 0.88)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.95)',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1.5 },
      shadowOpacity: 0.04,
      shadowRadius: 3,
    },
    noteTitle: {
      fontFamily: FONTS.heading,
      fontSize: 17,
      fontWeight: '700',
      color: '#0F172A',
      letterSpacing: -0.35,
      lineHeight: 22,
      marginBottom: 6,
    },
    noteSnippet: {
      fontFamily: FONTS.ui,
      fontSize: 13.5,
      color: '#475569',
      lineHeight: 20,
      marginBottom: 14,
    },
    noteCardFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: 'rgba(226, 232, 240, 0.65)',
    },
    noteDateWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    noteDateText: {
      fontFamily: FONTS.ui,
      fontSize: 12,
      fontWeight: '600',
      color: '#64748B',
    },
    noteRawBadge: {
      backgroundColor: 'rgba(249, 115, 22, 0.12)',
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
      marginLeft: 4,
    },
    noteRawBadgeText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: '#EA580C',
      fontFamily: FONTS.ui,
    },
    noteCardArrow: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: 'rgba(255, 255, 255, 0.90)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.95)',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 5,
    },
    updatesPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5.5,
      backgroundColor: 'rgba(255, 255, 255, 0.90)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.95)',
      paddingHorizontal: 10,
      paddingVertical: 4.5,
      borderRadius: 14,
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 4,
    },
    noteUpdatesDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: '#0284C7',
    },
    updatesPillText: {
      fontFamily: FONTS.ui,
      fontSize: 11.5,
      fontWeight: '700',
      color: '#0284C7',
      letterSpacing: -0.1,
    },
    noteDate: {
      fontFamily: FONTS.ui,
      fontSize: 11.5,
      fontWeight: '500',
      color: '#93C5FD',
    },
    selectionCheckbox: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: '#94A3B8',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255, 255, 255, 0.8)',
    },
    selectionCheckboxActive: {
      backgroundColor: '#F97316',
      borderColor: '#F97316',
    },
    lastSyncedText: {
      fontSize: 10,
      fontFamily: FONTS.ui,
    },
    tag: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    tagText: {
      fontSize: 11,
      fontFamily: 'Inter_500Medium',
    },
    tagRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 10,
    },
    modal: { flex: 1 },
    updateItem: {
      borderRadius: 12,
      borderWidth: 1,
      padding: 14,
      gap: 10,
    },
    updateItemHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    updateDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: '#10B981',
    },
    updateTitle: {
      flex: 1,
      fontSize: 14,
      fontFamily: 'Inter_600SemiBold',
    },
    updateDate: {
      fontSize: 11,
      fontFamily: 'Inter_400Regular',
    },
    updateSourceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 6,
      alignSelf: 'flex-start',
    },
    updateSourceText: {
      fontSize: 11,
      fontFamily: 'Inter_500Medium',
      color: '#10B981',
    },
    updateContentBox: {
      padding: 16,
    },
    updateActionRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      padding: 12,
      borderTopWidth: 1,
      gap: 12,
    },
    updateActionBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      justifyContent: 'center',
      alignItems: 'center',
    },
    updateActionText: {
      fontSize: 13,
      fontFamily: 'Inter_500Medium',
    },
    ignoreAllBtn: {
      flex: 1,
      borderWidth: 1,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ignoreAllBtnText: {
      fontSize: 14,
      fontFamily: 'Inter_600SemiBold',
    },
    mergeAllBtn: {
      flex: 2,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: '#10B981',
      borderRadius: 12,
      paddingVertical: 14,
      shadowColor: '#10B981',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
      elevation: 5,
    },
    mergeAllBtnText: {
      fontSize: 14,
      fontFamily: 'Inter_700Bold',
      color: '#fff',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    viewModalNavBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: 'rgba(226, 232, 240, 0.70)',
    },
    viewModalNavBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: 'rgba(255, 255, 255, 0.90)',
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.95)',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 5,
    },
    viewModalSubjectPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(240, 249, 255, 0.90)',
      borderWidth: 1,
      borderColor: 'rgba(186, 230, 253, 0.75)',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 4,
    },
    viewModalSubjectDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: '#0284C7',
    },
    viewModalSubjectText: {
      fontFamily: FONTS.ui,
      fontSize: 12.5,
      fontWeight: '700',
      color: '#0284C7',
      letterSpacing: -0.2,
    },
    viewModalNavActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    viewModalSaveBtn: {
      backgroundColor: '#0284C7',
      borderColor: '#0284C7',
    },
    viewModalDeleteBtn: {
      backgroundColor: 'rgba(254, 242, 242, 0.85)',
      borderColor: 'rgba(254, 202, 202, 0.70)',
    },
    heroTitleBlock: {
      marginBottom: 16,
    },
    heroNoteTitle: {
      fontFamily: FONTS.heading,
      fontSize: 23,
      fontWeight: '800',
      color: '#0F172A',
      letterSpacing: -0.5,
      lineHeight: 31,
      marginBottom: 12,
    },
    heroMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 14,
    },
    heroMetaItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    heroMetaText: {
      fontFamily: FONTS.ui,
      fontSize: 12.5,
      fontWeight: '500',
      color: '#64748B',
    },
    heroMetaDot: {
      width: 3.5,
      height: 3.5,
      borderRadius: 2,
      backgroundColor: '#CBD5E1',
    },
    heroDivider: {
      height: 1,
      backgroundColor: 'rgba(226, 232, 240, 0.70)',
      marginBottom: 6,
    },
    readingFlowContainer: {
      paddingTop: 10,
      paddingBottom: 24,
    },
    viewImageWrap: {
      borderRadius: 18,
      overflow: 'hidden',
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.90)',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.12,
      shadowRadius: 16,
      elevation: 3,
      marginBottom: 20,
    },
    frostedTag: {
      backgroundColor: 'rgba(240, 249, 255, 0.85)',
      borderWidth: 1,
      borderColor: 'rgba(186, 230, 253, 0.70)',
      paddingHorizontal: 9,
      paddingVertical: 3.5,
      borderRadius: 8,
    },
    frostedTagText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: '#0284C7',
      fontFamily: FONTS.ui,
    },
    editTitleContainer: {
      marginBottom: 16,
    },
    editTitleInput: {
      fontFamily: FONTS.heading,
      fontSize: 20,
      fontWeight: '700',
      color: '#0F172A',
      backgroundColor: 'rgba(255, 255, 255, 0.90)',
      borderWidth: 1.2,
      borderColor: 'rgba(186, 230, 253, 0.70)',
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginBottom: 8,
    },
    editContentCard: {
      marginBottom: 16,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 16,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: '#E2E8F0',
    },
    modalHeaderActions: { flexDirection: 'row', alignItems: 'center' },
    modalTitle: {
      fontSize: 18,
      fontFamily: 'Inter_700Bold',
      flex: 1,
    },
    modalTitleInput: {
      fontSize: 18,
      fontFamily: 'Inter_700Bold',
      flex: 1,
      borderBottomWidth: 1,
      borderBottomColor: '#4F39F6',
      paddingBottom: 2,
    },
    modalSubtitle: {
      paddingHorizontal: 20,
      paddingTop: 8,
      fontSize: 13,
      fontFamily: 'Inter_400Regular',
    },
    modalScroll: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 60 },
    modalFooter: {
      padding: 20,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  autoTitleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#E0E7FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  autoTitleBtnText: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
    color: '#4F46E5',
  },
  autoTitleBtnMini: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#E0E7FF',
    padding: 6,
    borderRadius: 8,
  },
  fieldLabel: {
      fontSize: 12,
      fontFamily: 'Inter_700Bold',
      color: '#94A3B8',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      marginBottom: 6,
      marginTop: 14,
    },
    fieldInput: {
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 11,
      fontSize: 15,
      fontFamily: 'Inter_400Regular',
      backgroundColor: 'transparent',
    },
    fieldTextarea: { minHeight: 140, paddingTop: 12 },
    imageRow: { flexDirection: 'row', gap: 10 },
    imageBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderWidth: 1,
      borderRadius: 10,
      paddingVertical: 12,
    },
    imageBtnText: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
    imagePreviewWrap: { position: 'relative' },
    imagePreview: { width: '100%', height: 120, borderRadius: 12, resizeMode: 'cover' },
    removeImgBtn: {
      position: 'absolute',
      top: 8,
      right: 8,
      backgroundColor: 'rgba(0,0,0,0.5)',
      borderRadius: 12,
    },
    saveBtn: {
      backgroundColor: '#4F39F6',
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
    },
    saveBtnDisabled: { opacity: 0.4 },
    saveBtnText: {
      color: '#fff',
      fontSize: 15,
      fontFamily: 'Inter_700Bold',
    },
    optionalGrid: { gap: 8 },
    optionalItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    optionalItemText: { fontSize: 14, fontFamily: 'Inter_500Medium' },
    customRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
    customAddBtn: {
      borderRadius: 10,
      paddingHorizontal: 18,
      paddingVertical: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    customAddBtnText: { color: '#fff', fontSize: 14, fontFamily: 'Inter_700Bold' },
    noteMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      gap: 10,
    },
    subjectPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
    },
    subjectPillText: { fontSize: 12, fontFamily: 'Inter_700Bold' },
    externalLinkBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: '#fdf4ed',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
    },
    externalLinkBtnText: {
      color: '#F97316',
      fontSize: 11,
      fontWeight: '700',
    },
    viewImage: {
      width: '100%',
      height: 210,
    },
    noteContent: {
      fontSize: 15,
      fontFamily: 'Inter_400Regular',
      lineHeight: 24,
    },
    contentLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 14,
      marginBottom: 6,
    },
    previewToggleRow: {
      flexDirection: 'row',
      borderRadius: 8,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: '#4F39F6',
    },
    previewToggleBtn: {
      paddingHorizontal: 12,
      paddingVertical: 5,
    },
    previewToggleText: {
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    previewBox: {
      borderWidth: 1,
      borderRadius: 10,
      padding: 14,
      minHeight: 140,
    },
    modeTabs: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      gap: 8,
      flexDirection: 'row',
    },
    modeTab: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 20,
      borderWidth: 1,
    },
    modeTabActive: {
      backgroundColor: '#4F39F6',
      borderColor: '#4F39F6',
    },
    modeTabText: {
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    subjectChip: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 18,
      borderWidth: 1.5,
    },
    subjectChipText: {
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    sourceBlock: {
      marginBottom: 4,
      gap: 10,
    },
    sourceHint: {
      fontSize: 13,
      fontFamily: 'Inter_400Regular',
      lineHeight: 18,
      marginBottom: 4,
    },
    urlRow: {
      flexDirection: 'row',
      gap: 8,
      alignItems: 'center',
    },
    urlInput: {
      flex: 1,
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 11,
      fontSize: 14,
      fontFamily: 'Inter_400Regular',
    },
    urlBtn: {
      width: 44,
      height: 44,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    uploadBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderRadius: 12,
      paddingVertical: 24,
    },
    uploadBtnText: {
      fontSize: 15,
      fontFamily: 'Inter_600SemiBold',
    },
    extractingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 12,
    },
    extractingText: {
      fontSize: 13,
      fontFamily: 'Inter_400Regular',
      flexShrink: 1,
    },
    mergedSourcesContainer: {
      marginTop: 24,
      paddingTop: 16,
      borderTopWidth: 1,
      borderTopColor: '#e2e8f0',
    },
    mergedSourcesHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 16,
      backgroundColor: 'rgba(16, 185, 129, 0.1)',
      alignSelf: 'flex-start',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
    },
    mergedSourcesTitle: {
      fontSize: 11,
      fontFamily: 'Inter_800ExtraBold',
      color: '#059669',
      letterSpacing: 0.5,
    },
    mergedSourceCard: {
      marginBottom: 12,
      borderRadius: 16,
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.08,
      shadowRadius: 24,
      elevation: 8,
      backgroundColor: '#ffffff',
      borderWidth: 1,
      borderColor: '#e2e8f0',
      overflow: 'hidden',
    },
    mergedSourceTrigger: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 16,
      gap: 12,
    },
    mergedSourceNumberWrap: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: 'rgba(16, 185, 129, 0.1)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    mergedSourceNumberText: {
      fontSize: 12,
      fontFamily: 'Inter_800ExtraBold',
      color: '#059669',
    },
    mergedSourceInfo: {
      flex: 1,
    },
    mergedSourceCardTitle: {
      fontSize: 14,
      fontFamily: 'Inter_700Bold',
      color: '#1e293b',
      marginBottom: 4,
    },
    mergedSourceCardMeta: {
      fontSize: 12,
      fontFamily: 'Inter_500Medium',
      color: '#475569',
    },
    mergedSourceContent: {
      paddingHorizontal: 16,
      paddingBottom: 16,
      borderTopWidth: 1,
      borderTopColor: '#e2e8f0',
      paddingTop: 16,
      backgroundColor: '#f8fafc',
    },
    mergedSourceTagsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 12,
    },
    mergedSourceTag: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      borderWidth: 1,
    },
    mergedSourceTagText: {
      fontSize: 9,
      fontFamily: 'Inter_800ExtraBold',
      letterSpacing: 0.5,
    },
    mergedSourceDateBox: {
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    mergedSourceDateText: {
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
      color: '#475569',
    },
    mergedSourceTextBox: {
      backgroundColor: colors.muted,
      padding: 12,
      borderRadius: 12,
      marginBottom: 12,
    },
    mergedSourceReadMoreBtn: {
      marginTop: 8,
      paddingVertical: 8,
      alignItems: 'center',
      borderTopWidth: 1,
      borderTopColor: '#e2e8f0',
    },
    mergedSourceReadMoreText: {
      fontSize: 12,
      fontFamily: 'Inter_700Bold',
      color: '#059669',
    },
    mergedSourceImage: {
      width: '100%',
      height: 200,
      borderRadius: 12,
      marginBottom: 12,
    },
    mergedSourceStagedBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: '#FFF7ED',
      padding: 16,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: '#FFEDD5',
      marginBottom: 12,
    },
    mergedSourceStagedIcon: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: '#FFEDD5',
      alignItems: 'center',
      justifyContent: 'center',
    },
    mergedSourceStagedText: {
      fontSize: 14,
      fontFamily: 'Inter_700Bold',
      color: '#C2410C',
    },
    mergedSourceFooterBox: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    mergedSourceSourceBox: {
      backgroundColor: '#ffffff',
      borderWidth: 1,
      borderColor: '#e2e8f0',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
    },
    mergedSourceSourceText: {
      fontSize: 10,
      fontFamily: 'Inter_700Bold',
      color: '#475569',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    splitModalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    splitModalCard: {
      borderRadius: 24,
      width: '100%',
      maxWidth: 380,
      padding: 22,
      borderWidth: 1,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.2,
      shadowRadius: 24,
      elevation: 10,
    },
    splitModalIconWrap: {
      alignItems: 'center',
      marginBottom: 14,
    },
    splitModalIconInner: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: '#ECFDF5',
      borderWidth: 1,
      borderColor: '#A7F3D0',
      alignItems: 'center',
      justifyContent: 'center',
    },
    splitModalTitle: {
      fontSize: 20,
      fontWeight: '800',
      textAlign: 'center',
      marginBottom: 6,
      letterSpacing: -0.3,
    },
    splitModalSubtitle: {
      fontSize: 13,
      lineHeight: 18,
      textAlign: 'center',
      marginBottom: 14,
      paddingHorizontal: 10,
    },
    splitModalDocBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      marginBottom: 14,
      maxWidth: '90%',
    },
    splitModalDocText: {
      fontSize: 12,
      fontWeight: '600',
    },
    splitModalList: {
      maxHeight: 240,
      marginBottom: 16,
    },
    splitModalItem: {
      padding: 12,
      borderRadius: 14,
      borderWidth: 1,
    },
    splitModalItemHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    splitModalSubjectBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      borderWidth: 1,
    },
    splitModalSubjectDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    splitModalSubjectText: {
      fontSize: 11,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    splitModalActionHint: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    splitModalActionHintText: {
      fontSize: 11,
      fontWeight: '600',
    },
    splitModalItemTitle: {
      fontSize: 14,
      fontWeight: '700',
      lineHeight: 18,
      marginBottom: 4,
    },
    splitModalItemSnippet: {
      fontSize: 12,
      lineHeight: 16,
    },
    splitModalActions: {
      gap: 10,
    },
    splitModalPrimaryBtn: {
      borderRadius: 12,
      overflow: 'hidden',
    },
    splitModalPrimaryGradient: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 14,
      gap: 8,
    },
    splitModalPrimaryText: {
      color: '#0F172A',
      fontSize: 14,
      fontWeight: '700',
    },
    splitModalSecondaryBtn: {
      paddingVertical: 12,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: 'center',
    },
    splitModalSecondaryText: {
      fontSize: 13,
      fontWeight: '600',
    },

    // In-Drawer Synchronized Updates Section Styles
    inDrawerUpdatesContainer: {
      marginTop: 32,
      paddingTop: 24,
      borderTopWidth: 2,
      borderTopColor: '#F9731640',
      borderStyle: 'dashed',
    },
    inDrawerUpdatesHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 16,
    },
    inDrawerUpdatesTitle: {
      fontSize: 12,
      fontWeight: '900',
      color: '#EA580C',
      letterSpacing: 0.8,
    },
    inDrawerUpdateCard: {
      borderRadius: 16,
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.08,
      shadowRadius: 24,
      elevation: 8,
      borderWidth: 1,
      padding: 16,
      marginBottom: 12,
      position: 'relative',
      overflow: 'hidden',
    },
    inDrawerUpdateIndicator: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      width: 4,
    },
    inDrawerUpdateHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: 8,
      paddingLeft: 4,
    },
    inDrawerBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 6,
      alignSelf: 'flex-start',
      marginBottom: 4,
    },
    inDrawerBadgeText: {
      fontSize: 9.5,
      fontWeight: '900',
      letterSpacing: 0.3,
    },
    inDrawerUpdateTitleText: {
      fontSize: 14,
      fontWeight: '800',
      color: '#0F172A',
      lineHeight: 18,
    },
    inDrawerDateBadge: {
      backgroundColor: '#F97316',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    inDrawerDateText: {
      fontSize: 10,
      fontWeight: '900',
      color: '#0F172A',
    },
    inDrawerContentBox: {
      paddingLeft: 4,
      marginVertical: 4,
    },
    inDrawerExpandBtn: {
      alignSelf: 'flex-start',
      paddingLeft: 4,
      paddingVertical: 4,
      marginBottom: 4,
    },
    inDrawerExpandText: {
      fontSize: 12,
      fontWeight: '800',
      color: '#EA580C',
      textDecorationLine: 'underline',
    },
    inDrawerSourceRow: {
      paddingLeft: 4,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: '#F1F5F9',
      marginTop: 4,
    },
    inDrawerSourceText: {
      fontSize: 10,
      fontWeight: '700',
      color: '#94A3B8',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    inDrawerActionsFooter: {
      marginTop: 16,
      paddingTop: 16,
      borderTopWidth: 1,
      borderTopColor: '#F9731630',
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 12,
    },
    inDrawerCostBox: {
      gap: 2,
    },
    inDrawerCostLabel: {
      fontSize: 9,
      fontWeight: '900',
      color: '#94A3B8',
      letterSpacing: 0.8,
    },
    inDrawerCostVal: {
      fontSize: 11,
      fontWeight: '800',
      color: '#EA580C',
      backgroundColor: '#FFF7ED',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: '#FFEDD5',
    },
    inDrawerBtnRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    inDrawerIgnoreBtn: {
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: 'rgba(255, 255, 255, 0.08)',
      borderRadius: 12,
    },
    inDrawerIgnoreText: {
      fontSize: 11,
      fontWeight: '800',
      color: '#475569',
      letterSpacing: 0.4,
    },
    inDrawerMergeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 10,
      backgroundColor: '#10B981',
      borderRadius: 12,
      shadowColor: '#10B981',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
      elevation: 4,
    },
    inDrawerMergeText: {
      fontSize: 11,
      fontWeight: '900',
      color: '#0F172A',
      letterSpacing: 0.4,
    },

    // Celebratory Merge Success Modal Styles
    mergeSuccessOverlay: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    mergeSuccessCard: {
      width: '100%',
      maxWidth: 420,
      borderRadius: 24,
      borderWidth: 1,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.25,
      shadowRadius: 24,
      elevation: 12,
    },
    mergeSuccessHeader: {
      padding: 24,
    },
    mergeSuccessHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginBottom: 10,
    },
    mergeSuccessIconWrap: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: 'rgba(255, 255, 255, 0.6)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    mergeSuccessBadgeText: {
      fontSize: 10,
      fontWeight: '900',
      color: '#D1FAE5',
      letterSpacing: 1,
    },
    mergeSuccessTitleText: {
      fontSize: 18,
      fontWeight: '900',
      color: '#0F172A',
    },
    mergeSuccessSubtext: {
      fontSize: 13,
      fontWeight: '600',
      color: '#ECFDF5',
      lineHeight: 18,
    },
    mergeSuccessBody: {
      padding: 20,
    },
    mergeSuccessSectionTitle: {
      fontSize: 10,
      fontWeight: '900',
      letterSpacing: 1,
      marginBottom: 12,
    },
    mergeSuccessScroll: {
      maxHeight: 220,
      marginBottom: 16,
    },
    mergeSuccessItemCard: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 12,
      borderRadius: 14,
      borderWidth: 1,
      marginBottom: 8,
      gap: 10,
    },
    mergeSuccessNumberBadge: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: '#D1FAE5',
      alignItems: 'center',
      justifyContent: 'center',
    },
    mergeSuccessNumberText: {
      fontSize: 11,
      fontWeight: '900',
      color: '#059669',
    },
    mergeSuccessItemTitle: {
      fontSize: 13,
      fontWeight: '700',
      lineHeight: 17,
    },
    mergeSuccessItemMeta: {
      fontSize: 11,
      fontWeight: '500',
      marginTop: 2,
    },
    mergeSuccessDoneBtn: {
      width: '100%',
      backgroundColor: '#10B981',
      paddingVertical: 14,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#10B981',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
      elevation: 4,
    },
    mergeSuccessDoneBtnText: {
      color: '#0F172A',
      fontSize: 13,
      fontWeight: '900',
      letterSpacing: 1,
    },
    bulkActionBar: {
      position: 'absolute',
      bottom: 24,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#1E293B',
      paddingHorizontal: 18,
      paddingVertical: 12,
      borderRadius: 999,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.085,
      shadowRadius: 16,
      elevation: 16,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 1)',
      zIndex: 999,
      gap: 12,
    },
    bulkCountWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    bulkCountBadge: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: '#F97316',
      alignItems: 'center',
      justifyContent: 'center',
    },
    bulkCountBadgeText: {
      color: '#0F172A',
      fontSize: 11,
      fontWeight: '900',
    },
    bulkCountLabel: {
      color: '#334155',
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.5,
    },
    bulkDivider: {
      width: 1,
      height: 20,
      backgroundColor: 'rgba(255, 255, 255, 0.6)',
    },
    bulkBtnRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    bulkBtn: {
      padding: 4,
      alignItems: 'center',
      justifyContent: 'center',
    },
    adminWarningBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#f8fafc',
      borderWidth: 1,
      borderColor: '#e2e8f0',
      borderRadius: 16,
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.08,
      shadowRadius: 24,
      elevation: 8,
      padding: 14,
      marginBottom: 20,
      gap: 12,
    },
    adminWarningIconWrap: {
      width: 32,
      height: 32,
      borderRadius: 16,
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.08,
      shadowRadius: 24,
      elevation: 8,
      backgroundColor: '#EEF2FF',
      alignItems: 'center',
      justifyContent: 'center',
    },
    adminWarningTitle: {
      fontSize: 13,
      fontWeight: '600',
      fontFamily: FONTS.heading,
      color: '#0f172a',
      marginBottom: 2,
    },
    adminWarningText: {
      fontSize: 12,
      fontWeight: '400',
      fontFamily: FONTS.ui,
      color: '#475569',
      lineHeight: 17,
    },
    subHeaderBadgeWrap: {
      marginBottom: 14,
    },
    subHeaderBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: '#FDF4ED',
      borderWidth: 1,
      borderColor: 'rgba(249, 115, 22, 0.2)',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      gap: 6,
    },
    subHeaderBadgeText: {
      fontSize: 11,
      fontFamily: 'Inter_700Bold',
      color: '#8B5A2B',
    },
    updateAlertsPanel: {
      backgroundColor: '#EEF9F0',
      borderWidth: 1,
      borderColor: '#D1E8D5',
      borderRadius: 16,
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.08,
      shadowRadius: 24,
      elevation: 8,
      padding: 16,
      marginBottom: 18,
      gap: 14,
    },
    updateAlertsLeft: {
      gap: 6,
    },
    updateAlertsTitle: {
      fontSize: 15,
      fontFamily: 'Inter_700Bold',
      color: '#2E4A35',
    },
    updateAlertsDesc: {
      fontSize: 12,
      fontFamily: 'Inter_400Regular',
      color: '#4E7658',
      lineHeight: 17,
    },
    updateAlertsCheckboxes: {
      marginTop: 8,
      gap: 10,
    },
    alertCheckboxRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    alertCheckbox: {
      width: 18,
      height: 18,
      borderRadius: 4,
      borderWidth: 1.5,
      borderColor: '#A89F91',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255, 255, 255, 0.08)',
    },
    alertCheckboxActive: {
      backgroundColor: '#F97316',
      borderColor: '#F97316',
    },
    alertCheckboxLabel: {
      fontSize: 12.5,
      fontFamily: 'Inter_500Medium',
      color: '#8B5A2B',
    },
    updateAlertsBtnWrap: {
      alignItems: 'flex-start',
    },
    receiveUpdatesPill: {
      backgroundColor: '#C6ECCC',
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 20,
    },
    receiveUpdatesText: {
      fontSize: 11.5,
      fontFamily: 'Inter_700Bold',
      color: '#2E4A35',
    },
    insufficientCreditsOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.7)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
    },
    insufficientCreditsCard: {
      width: '100%',
      maxWidth: 380,
      backgroundColor: '#212121',
      borderRadius: 20,
      padding: 22,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.1)',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.5,
      shadowRadius: 18,
      elevation: 20,
    },
    insufficientHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 8,
    },
    insufficientTitle: {
      fontSize: 16,
      fontFamily: 'Inter_700Bold',
      color: 'rgba(255,255,255,0.95)',
    },
    insufficientBody: {
      fontSize: 13,
      fontFamily: 'Inter_400Regular',
      color: 'rgba(255,255,255,0.6)',
      lineHeight: 18,
      marginBottom: 18,
      paddingLeft: 28,
    },
    insufficientBtnRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 10,
    },
    insufficientDismissBtn: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: '#323232',
      borderRadius: 10,
    },
    insufficientDismissText: {
      color: '#334155',
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    insufficientPurchaseBtn: {
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: '#0078D4',
      borderRadius: 10,
    },
    insufficientPurchaseText: {
      color: '#0F172A',
      fontSize: 12,
      fontFamily: 'Inter_700Bold',
    },
  });
}
