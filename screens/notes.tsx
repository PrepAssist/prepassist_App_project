import Feather from 'react-native-vector-icons/Feather';
import LinearGradient from 'react-native-linear-gradient';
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
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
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
import { saveCloudNote as saveCloudVaultNote, formatBytes } from '@/lib/cloud_notes';
import { auth, db } from '@/lib/firebase';
import { calculateStorageLimit } from '@/lib/credits';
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
      color: '#1e293b',
      fontSize: 15,
      lineHeight: 24,
      fontFamily: 'Inter_400Regular',
    },
    heading1: {
      fontSize: 20,
      fontFamily: 'Inter_700Bold',
      color: '#1e293b',
      marginTop: 16,
      marginBottom: 6,
    },
    heading2: {
      fontSize: 17,
      fontFamily: 'Inter_700Bold',
      color: '#1e293b',
      marginTop: 14,
      marginBottom: 4,
    },
    heading3: {
      fontSize: 15,
      fontFamily: 'Inter_600SemiBold',
      color: '#1e293b',
      marginTop: 12,
      marginBottom: 3,
    },
    strong: {
      fontFamily: 'Inter_700Bold',
      color: '#1e293b',
    },
    em: {
      fontFamily: 'Inter_400Regular',
      fontStyle: 'italic' as const,
    },
    bullet_list: { marginBottom: 6 },
    ordered_list: { marginBottom: 6 },
    bullet_list_item: { marginBottom: 2 },
    ordered_list_item: { marginBottom: 2 },
    list_item: {
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
    },
    bullet_list_icon: {
      color: '#4f46e5',
      fontSize: 15,
      marginRight: 6,
      marginTop: 2,
    },
    code_inline: {
      backgroundColor: colors.muted,
      color: '#4f46e5',
      borderRadius: 4,
      paddingHorizontal: 5,
      fontFamily: 'Inter_500Medium',
      fontSize: 13,
    },
    fence: {
      backgroundColor: colors.muted,
      borderRadius: 8,
      padding: 12,
      marginVertical: 8,
    },
    code_block: {
      backgroundColor: colors.muted,
      borderRadius: 8,
      padding: 12,
      fontFamily: 'Inter_400Regular',
      fontSize: 13,
      color: '#1e293b',
    },
    blockquote: {
      borderLeftWidth: 3,
      borderLeftColor: '#4f46e5',
      paddingLeft: 12,
      marginLeft: 0,
      color: colors.mutedForeground,
    },
    hr: {
      backgroundColor: '#e2e8f0',
      height: 1,
      marginVertical: 12,
    },
    paragraph: { marginBottom: 8 },
    link: { color: '#4f46e5' },
    table: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 6 },
    th: {
      backgroundColor: colors.muted,
      fontFamily: 'Inter_700Bold',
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
        const ignoredSet = new Set(note.ignoredUpdateIds || []);

        note.updatesList.forEach((u: any) => {
          if (!ignoredSet.has(u.id)) {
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
          }
        });
      }
    }

    setNoteUpdatesMap(map);
  }, [user, trackerNotes]);

  // Note: Local BM25 auto-mapper has been removed.
  // Staged notes are now natively vectorized and mapped to Core Notes via the /api/rag/sync backend pipeline
  // matching the prepassist-web-v2 architecture precisely.

  const [activeSubject, setActiveSubject] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<SortOption>('newest');

  const [showAddModal, setShowAddModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showOptionalModal, setShowOptionalModal] = useState(false);
  const [showCustomModal, setShowCustomModal] = useState(false);

  const [viewingNote, setViewingNote] = useState<TrackerNote | null>(null);
  const [isEditing, setIsEditing] = useState(false);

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

  const searchInputRef = useRef<TextInput>(null);

  const sortNotes = useCallback((notes: TrackerNote[]) => {
    const sorted = [...notes];
    if (sortOption === 'newest') {sorted.sort((a, b) => b.createdAt - a.createdAt);}
    else if (sortOption === 'az') {sorted.sort((a, b) => a.title.localeCompare(b.title));}
    else if (sortOption === 'starred')
      {sorted.sort((a, b) =>
        a.isStarred === b.isStarred
          ? b.createdAt - a.createdAt
          : b.isStarred
            ? 1
            : -1,
      );}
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
    const tags = editTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const patch = {
      title: editTitle.trim() || viewingNote.title,
      content: editContent,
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

  // ── Note Updates handlers ─────────────────────────────────────────────
  const openUpdatesModal = (note: TrackerNote) => {
    setUpdatesModalNote(note);
    setShowUpdatesModal(true);
  };

  const pendingUpdatesForModal = updatesModalNote
    ? (noteUpdatesMap[updatesModalNote.id] ?? [])
    : [];

  const handleMergeAllUpdates = async (note: TrackerNote) => {
    setUpdatesLoading(true);
    try {
      const updatesToMerge = pendingUpdatesForModal.map(u => ({
        id: u.id.replace('fb_', ''),
        title: u.title,
        content: u.content,
        source: u.source,
        date: u.created_at,
      }));

      const result = await aiMergeNotesAPI(note.content, updatesToMerge);
      let mergedText = result.mergedText || '';

      // Strip accidental outer code block wrappers if any
      mergedText = mergedText.replace(/^```[a-z]*\n/i, '').replace(/\n```$/, '').trim();

      // mergedText is already HTML (returned by the Python Extractor via markdown.markdown())
      // Do NOT run getHtmlFromMarkdown() here — it would escape the HTML tags and destroy the content
      const finalHtml = mergedText;

      const mergedItems = updatesToMerge.map(u => ({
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

      updateTrackerNote(note.id, { content: finalHtml, lastSyncedAt: now, mergedSources: allMergedSources, hasUpdates: false, updatesList: [] });

      if (user) {
        const incomingIds = pendingUpdatesForModal.map(u => u.id).filter(Boolean);
        const newIgnored = Array.from(new Set([...(note.ignoredUpdateIds || []), ...incomingIds]));
        updateCloudNote(note.id, {
          content: finalHtml,
          mergedSources: allMergedSources,
          hasUpdates: false,
          updatesList: [],
          ignoredUpdateIds: newIgnored,
        });
      }

      setNoteUpdatesMap(prev => ({ ...prev, [note.id]: [] }));
      setShowUpdatesModal(false);
    } catch (e) {
      console.warn('Merge All Failed:', e);
      Alert.alert('Merge Failed', 'Could not process AI merge. Please try again.');
    } finally {
      setUpdatesLoading(false);
    }
  };

  const handleIgnoreAllUpdates = async (note: TrackerNote) => {
    setUpdatesLoading(true);
    try {
      const incomingIds = pendingUpdatesForModal.map(u => u.id);
      const newIgnored = Array.from(new Set([...(note.ignoredUpdateIds || []), ...incomingIds]));

      updateTrackerNote(note.id, { hasUpdates: false, updatesList: [] });
      if (user) {
        updateCloudNote(note.id, {
          hasUpdates: false,
          updatesList: [],
          ignoredUpdateIds: newIgnored,
        });
      }

      setNoteUpdatesMap(prev => ({ ...prev, [note.id]: [] }));
      setShowUpdatesModal(false);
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
    updateTrackerNote(note.id, { content: merged, lastSyncedAt: now, mergedSources: allMergedSources, hasUpdates, updatesList: remainingUpdates });

    if (user) {
      updateCloudNote(note.id, {
        content: merged,
        mergedSources: allMergedSources,
        hasUpdates,
        updatesList: remainingUpdates,
        ignoredUpdateIds: newIgnored,
      });
    }

    setNoteUpdatesMap((prev) => {
      return { ...prev, [note.id]: remainingUpdates };
    });
    setUpdatesLoading(false);
    if (!hasUpdates) {setShowUpdatesModal(false);}
  };

  const handleIgnoreUpdate = async (update: NoteUpdate, note: TrackerNote) => {
    setUpdatesLoading(true);

    const incomingId = update.id;
    const newIgnored = Array.from(new Set([...(note.ignoredUpdateIds || []), incomingId]));
    const remainingUpdates = pendingUpdatesForModal.filter(u => u.id !== update.id);
    const hasUpdates = remainingUpdates.length > 0;

    updateTrackerNote(note.id, { hasUpdates, updatesList: remainingUpdates });

    if (user) {
      updateCloudNote(note.id, {
        hasUpdates,
        updatesList: remainingUpdates,
        ignoredUpdateIds: newIgnored,
      });
    }

    setNoteUpdatesMap((prev) => {
      return { ...prev, [note.id]: remainingUpdates };
    });
    setUpdatesLoading(false);
    if (!hasUpdates) {setShowUpdatesModal(false);}
  };

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibrary({
      mediaType: 'photo',
      quality: 0.8,
      maxWidth: 1600,
      maxHeight: 1600,
    });
    if (res.didCancel || !res.assets || !res.assets[0]) {return;}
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

      if (!addTitle.trim() || addTitle === 'Untitled' || addTitle.includes('_')) {
        setAddTitle(cleanRawFilenameToTitle(asset.name));
      }

      try {
        const activeUser = user || auth.currentUser;
        if (!activeUser) {throw new Error('User not authenticated. Please log in.');}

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
          createCloudNote(notePayload).catch((cloudErr) => {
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
      const jobId = `split_${Date.now()}_${Math.random().toString(36).substring(7)}`;
      setExtractingFileName(asset.name);
      setExtractingProgressValue(5);
      setExtractingProgress('Uploading to AI Engine...');
      setIsExtractingMulti(true);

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

      const splitCacheKey = `pdf_split_cache_${activeUser.uid}_${asset.name}_${asset.size}`;
      let data = await cacheManager.get<any>(splitCacheKey);

      if (!data) {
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

        let response: Response;
        try {
          response = await fetch(`${apiUrl}/api/extract/advanced/pdf-split`, {
            method: 'POST',
            headers,
            body: formData,
            signal: controller.signal,
          });
        } catch (fetchErr: any) {
          if (fetchErr.name === 'AbortError' || fetchErr.message?.includes('aborted')) {
            throw new Error('The extraction took too long and timed out. Please try a smaller PDF.');
          }
          throw fetchErr;
        } finally {
          clearTimeout(timeoutId);
          unsubProgress();
        }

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
          data = JSON.parse(resText);
        } catch {
          throw new Error(`JSON Parse error: ${resText.slice(0, 150)}`);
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
  }, [addTitle, user, allSubjects.core, allSubjects.optional, processAndSaveSplits]);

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

        let response: Response;
        try {
          response = await fetch(`${apiUrl}/api/extract/advanced/pdf-split`, {
            method: 'POST',
            headers,
            body: formData,
            signal: controller.signal,
          });
        } catch (fetchErr: any) {
          if (fetchErr.name === 'AbortError' || fetchErr.message?.includes('aborted')) {
            throw new Error('The extraction took too long and timed out. Please try a smaller PDF.');
          }
          throw fetchErr;
        } finally {
          clearTimeout(timeoutId);
          unsubProgress();
        }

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
          data = JSON.parse(resText);
        } catch (e) {
          throw new Error(`JSON Parse error: ${resText.slice(0, 150)}`);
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
    const tags = addTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const notePayload = {
      title: finalTitle,
      content: addContent.trim(),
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
    <View style={[s.safeArea, { paddingTop: insets.top }]}>

      {/* Header */}
      <View style={s.header}>
        {(Platform.OS !== 'ios' || !!activeSubject) && (
          <TouchableOpacity
            onPress={() => {
              if (activeSubject) {
                setActiveSubject(null);
              } else {
                if (navigation?.canGoBack && navigation.canGoBack()) {
                  navigation.goBack();
                } else {
                  navigation.navigate('Tabs');
                }
              }
            }}
            style={s.backBtn}
            hitSlop={8}
          >
            <Feather name="arrow-left" size={20} color={'#1e293b'} />
          </TouchableOpacity>
        )}
        <Text style={s.headerTitle} numberOfLines={1}>
          {activeSubject ?? 'Notes Tracker'}
        </Text>
        {!activeSubject ? (
          <TouchableOpacity
            style={s.extractPdfBtn}
            onPress={extractPdfMultiSubject}
            hitSlop={4}
          >
            {isExtractingMulti ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <Feather name="file-text" size={14} color="#fff" />
                <Text style={s.extractPdfBtnText}>Split PDF</Text>
              </>
            )}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={s.addFab}
            onPress={() => setShowAddModal(true)}
            hitSlop={4}
          >
            <Feather name="plus" size={18} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {/* Cloud sync banner */}

      {!activeSubject && (
        <View style={s.searchRow}>
          <Feather name="search" size={16} color={colors.mutedForeground} style={s.searchIcon} />
          <TextInput
            ref={searchInputRef}
            style={s.searchInput}
            placeholder="Search subjects, topics or #tags..."
            placeholderTextColor={colors.mutedForeground}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
              <Feather name="x" size={16} color={colors.mutedForeground} />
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
          {(['newest', 'az', 'starred'] as SortOption[]).map((opt) => (
            <TouchableOpacity
              key={opt}
              style={[s.sortChip, sortOption === opt && s.sortChipActive]}
              onPress={() => setSortOption(opt)}
            >
              <Text style={[s.sortChipText, sortOption === opt && s.sortChipTextActive]}>
                {opt === 'newest' ? 'Newest' : opt === 'az' ? 'A–Z' : 'Starred'}
              </Text>
            </TouchableOpacity>
          ))}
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
                />
              ))
            )}
          </>
        ) : (
          <>
            <Text style={s.sectionLabel}>Core Studies</Text>
            <View style={s.grid}>
              {allSubjects.core.map((subject) => (
                <SubjectCard
                  key={subject}
                  subject={subject}
                  count={notesForSubject(subject).length}
                  updatesCount={getSubjectUpdatesCount(subject)}
                  accent={subjectColor(subject)}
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
              ))}
              <TouchableOpacity
                style={[s.subjectCard, s.addSubjectCard]}
                onPress={() => setShowCustomModal(true)}
              >
                <View style={[s.subjectIcon, { backgroundColor: colors.muted }]}>
                  <Feather name="folder-plus" size={18} color={colors.mutedForeground} />
                </View>
                <Text style={[s.subjectName, { color: colors.mutedForeground }]}>
                  Add Folder
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={[s.sectionLabel, { marginTop: 24 }]}>Optional Mastery</Text>
            <View style={s.grid}>
              {allSubjects.optional.length > 0 ? (
                allSubjects.optional.map((subject) => (
                  <SubjectCard
                    key={subject}
                    subject={subject}
                    count={notesForSubject(subject).length}
                    updatesCount={getSubjectUpdatesCount(subject)}
                    accent={subjectColor(subject)}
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
                ))
              ) : null}
              <TouchableOpacity
                style={[s.subjectCard, s.addSubjectCard]}
                onPress={() => setShowOptionalModal(true)}
              >
                <View style={[s.subjectIcon, { backgroundColor: colors.muted }]}>
                  <Feather name="plus-circle" size={18} color={colors.mutedForeground} />
                </View>
                <Text style={[s.subjectName, { color: colors.mutedForeground }]}>
                  {optionalSubject ? 'Change Optional' : 'Set Optional'}
                </Text>
              </TouchableOpacity>
            </View>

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
                  <Text style={[s.sourceHint, { color: colors.mutedForeground }]}>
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
                        <Feather name="zap" size={11} color="#FFFFFF" />
                        <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>AI OCR Source</Text>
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
                  <Text style={[s.sourceHint, { color: colors.mutedForeground }]}>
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
                    <Text style={[s.extractingText, { color: colors.mutedForeground, marginTop: 8 }]}>
                      Extracting content from URL…
                    </Text>
                  )}
                </View>
              )}

              {addMode === 'pdf' && (
                <View style={s.sourceBlock}>
                  <Text style={[s.sourceHint, { color: colors.mutedForeground }]}>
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
                  <Text style={[s.sourceHint, { color: colors.mutedForeground }]}>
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
                    <Text style={[s.extractingText, { color: colors.mutedForeground, marginTop: 8 }]}>
                      Generating notes with AI…
                    </Text>
                  )}
                </View>
              )}

              {/* ── Common fields (always shown) ── */}

              {/* Subject Selector */}
              <View style={s.fieldLabelRow}>
                <Text style={s.fieldLabel}>Subject *</Text>
                <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: 'Inter_500Medium' }}>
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
                  <Text style={{ fontSize: 12, fontFamily: 'Inter_400Regular', color: '#64748B', textAlign: 'center', paddingHorizontal: 16 }}>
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
                            shadowColor: '#000',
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
                    <ActivityIndicator size="small" color="#FFFFFF" />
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
          <SafeAreaView style={[s.modal, { backgroundColor: '#f8fafc' }]}>
            {viewingNote && (
              <>
                <View style={s.modalHeader}>
                  {isEditing ? (
                    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TextInput
                        style={[s.modalTitleInput, { color: '#1e293b', flex: 1 }]}
                        value={editTitle}
                        onChangeText={setEditTitle}
                        placeholder="Title"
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
                          <Feather name="zap" size={11} color="#4f46e5" />
                        </TouchableOpacity>
                      )}
                    </View>
                  ) : (
                    <Text style={[s.modalTitle, { color: '#1e293b', flex: 1 }]} numberOfLines={2}>
                      {formatNoteTitle(viewingNote.title)}
                    </Text>
                  )}
                  <View style={s.modalHeaderActions}>
                    <TouchableOpacity onPress={() => toggleStar(viewingNote)} hitSlop={8} style={{ marginRight: 12 }}>
                      <Feather
                        name="star"
                        size={20}
                        color={viewingNote.isStarred ? '#F59E0B' : colors.mutedForeground}
                      />
                    </TouchableOpacity>
                    {isEditing ? (
                      <TouchableOpacity onPress={saveEdit} hitSlop={8} style={{ marginRight: 12 }}>
                        <Feather name="check" size={20} color={'#4f46e5'} />
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity onPress={() => setIsEditing(true)} hitSlop={8} style={{ marginRight: 12 }}>
                        <Feather name="edit-2" size={18} color={colors.mutedForeground} />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity onPress={() => confirmDelete(viewingNote)} hitSlop={8} style={{ marginRight: 12 }}>
                      <Feather name="trash-2" size={18} color="#EF4444" />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => { setShowViewModal(false); setIsEditing(false); }} hitSlop={8}>
                      <Feather name="x" size={22} color={'#1e293b'} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={[s.noteMeta, { borderBottomColor: '#e2e8f0' }]}>
                  <View style={[s.subjectPill, { backgroundColor: subjectColor(viewingNote.subject) + '22' }]}>
                    <Text style={[s.subjectPillText, { color: subjectColor(viewingNote.subject) }]}>
                      {viewingNote.subject}
                    </Text>
                  </View>
                  <Text style={[s.noteDate, { color: colors.mutedForeground }]}>
                    {new Date(viewingNote.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </Text>
                </View>

                <ScrollView contentContainerStyle={s.modalScroll}>
                  {isEditing ? (
                    <>
                      <TextInput
                        style={[s.fieldInput, s.fieldTextarea, { color: '#1e293b', borderColor: '#e2e8f0' }]}
                        value={editContent}
                        onChangeText={setEditContent}
                        multiline
                        textAlignVertical="top"
                        placeholder="Note content..."
                        placeholderTextColor={colors.mutedForeground}
                      />
                      <Text style={s.fieldLabel}>Tags</Text>
                      <TextInput
                        style={[s.fieldInput, { color: '#1e293b', borderColor: '#e2e8f0' }]}
                        value={editTags}
                        onChangeText={setEditTags}
                        placeholder="tag1, tag2"
                        placeholderTextColor={colors.mutedForeground}
                        autoCapitalize="none"
                      />
                    </>
                  ) : (
                    <>
                      {viewingNote.imageUri && (
                        <Image
                          source={{ uri: viewingNote.imageUri }}
                          style={s.viewImage}
                          resizeMode="cover"
                        />
                      )}
                      {viewingNote.content ? (
                        <Markdown style={buildMarkdownStyles(colors)}>
                          {getMarkdownContent(viewingNote.content)}
                        </Markdown>
                      ) : (
                        <Text style={[s.noteContent, { color: colors.mutedForeground, fontStyle: 'italic' }]}>
                          No text content.
                        </Text>
                      )}
                      {viewingNote.tags.length > 0 && (
                        <View style={s.tagRow}>
                          {viewingNote.tags.map((tag) => (
                            <View key={tag} style={[s.tag, { backgroundColor: colors.muted }]}>
                              <Text style={[s.tagText, { color: colors.mutedForeground }]}>#{tag}</Text>
                            </View>
                          ))}
                        </View>
                      )}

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
          <Text style={[s.modalSubtitle, { color: colors.mutedForeground }]}>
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
                  style={{ fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.mutedForeground, marginTop: 4 }}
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
                <Text style={[s.emptyText, { color: colors.mutedForeground }]}>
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
                    <Text style={[s.updateDate, { color: colors.mutedForeground }]}>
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
                      <Text style={[s.updateActionText, { color: colors.mutedForeground }]}>Ignore</Text>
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
            <View style={[s.modalFooter, { borderTopColor: '#e2e8f0', flexDirection: 'row', gap: 12, paddingBottom: insets.bottom || 20 }]}>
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
            <Text style={[s.splitModalSubtitle, { color: colors.mutedForeground }]}>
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
                      <Text style={[s.splitModalItemSnippet, { color: colors.mutedForeground }]} numberOfLines={2}>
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
                    <Feather name="arrow-right" size={16} color="#FFFFFF" />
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
                <Text style={[s.splitModalSecondaryText, { color: colors.mutedForeground }]}>
                  View All Subjects
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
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
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const s = styles(colors);
  return (
    <Pressable
      style={({ pressed }) => [s.subjectCard, { opacity: pressed ? 0.8 : 1 }]}
      onPress={onPress}
      onLongPress={onLongPress}
    >
      <View style={[s.subjectIcon, { backgroundColor: accent + '22' }]}>
        <Feather name="book-open" size={18} color={accent} />
      </View>
      <Text style={[s.subjectName, { color: '#1e293b' }]} numberOfLines={2}>
        {subject}
      </Text>
      <Text style={[s.subjectCount, { color: accent }]}>
        {count} {count === 1 ? 'note' : 'notes'}
      </Text>
      {count > 0 && (
        <View style={[s.subjectDot, { backgroundColor: accent }]} />
      )}
      {updatesCount > 0 && (
        <View style={{ position: 'absolute', top: 12, right: 12, backgroundColor: '#fdf4ed', borderColor: '#f97316' + '30', borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10 }}>
          <Text style={{ fontSize: 10, fontWeight: 'bold', color: '#f97316' }}>{updatesCount}</Text>
        </View>
      )}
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
}: {
  note: TrackerNote;
  colors: ReturnType<typeof useColors>;
  onPress: () => void;
  onStar: () => void;
  onDelete: () => void;
  pendingUpdatesCount?: number;
  onSeeUpdates?: () => void;
}) {
  const s = useMemo(() => styles(colors), [colors]);
  const accent = subjectColor(note.subject);
  const hasUpdates = pendingUpdatesCount > 0;
  const updateColor = hasUpdates ? '#10B981' : colors.mutedForeground;

  return (
    <Pressable
      style={({ pressed }) => [s.noteCard, { opacity: pressed ? 0.85 : 1 }]}
      onPress={onPress}
      onLongPress={onDelete}
    >
      <View style={[s.noteAccentBar, { backgroundColor: accent }]} />
      <View style={s.noteCardInner}>
        <View style={s.noteCardTop}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[s.noteTitle, { color: '#1e293b', flexShrink: 1 }]} numberOfLines={1}>
              {formatNoteTitle(note.title)}
            </Text>
            {note.isStaged && (
              <View style={[s.tag, { backgroundColor: '#FDF4ED' }]}>
                <Text style={[s.tagText, { color: '#F97316' }]}>Raw Upload</Text>
              </View>
            )}
          </View>
          <TouchableOpacity onPress={onStar} hitSlop={8}>
            <Feather
              name="star"
              size={16}
              color={note.isStarred ? '#F59E0B' : colors.mutedForeground}
            />
          </TouchableOpacity>
        </View>
        {note.content ? (
          <Text style={[s.noteSnippet, { color: colors.mutedForeground }]} numberOfLines={2}>
            {getPlainTextSnippet(note.content)}
          </Text>
        ) : note.imageUri ? (
          <Text style={[s.noteSnippet, { color: colors.mutedForeground, fontStyle: 'italic' }]}>
            📷 Image attached
          </Text>
        ) : null}

        {note.isExtracting && note.jobId && (
          <ExtractionProgress jobId={note.jobId} colors={colors} />
        )}

        <View style={s.noteCardBottom}>
          {note.tags.slice(0, 3).map((tag) => (
            <View key={tag} style={[s.tag, { backgroundColor: accent + '18' }]}>
              <Text style={[s.tagText, { color: accent }]}>#{tag}</Text>
            </View>
          ))}
          <Text style={[s.noteDate, { color: colors.mutedForeground, marginLeft: 'auto' }]}>
            {new Date(note.createdAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
            })}
          </Text>
        </View>

        {/* Updates footer row */}
        {!note.isStaged && (
          <View style={s.noteUpdatesRow}>
            <View style={s.noteUpdatesBadge}>
              <View
                style={[
                  s.noteUpdatesDot,
                  { backgroundColor: hasUpdates ? '#10B981' : colors.mutedForeground + '60' },
                ]}
              />
              <Text style={[s.noteUpdatesBadgeText, { color: updateColor }]}>
                Updates{hasUpdates ? ` (${pendingUpdatesCount})` : ''}
              </Text>
            </View>
            <TouchableOpacity
              onPress={hasUpdates ? onSeeUpdates : undefined}
              disabled={!hasUpdates}
              hitSlop={6}
            >
              <Text
                style={[
                  s.seeUpdatesText,
                  { color: updateColor, opacity: hasUpdates ? 1 : 0.45 },
                ]}
              >
                See Updates →
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {note.lastSyncedAt ? (
          <Text style={[s.lastSyncedText, { color: colors.mutedForeground }]}>
            Last synced:{' '}
            {new Date(note.lastSyncedAt).toLocaleString('en-IN', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
});

function styles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#f8fafc' },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 14,
    },
    backBtn: { marginRight: 12 },
    headerTitle: {
      flex: 1,
      fontSize: 22,
      fontFamily: 'Inter_700Bold',
      color: '#1e293b',
    },
    addFab: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: '#4f46e5',
      alignItems: 'center',
      justifyContent: 'center',
    },
    extractPdfBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#f59e0b',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 12,
      gap: 6,
    },
    extractPdfBtnText: {
      color: '#fff',
      fontFamily: 'Inter_700Bold',
      fontSize: 13,
    },
    multiExtractProgress: {
      marginHorizontal: 20,
      marginBottom: 12,
      padding: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.06,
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
      fontFamily: 'Inter_500Medium',
    },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 20,
      marginBottom: 12,
      backgroundColor: colors.muted,
      borderRadius: 12,
      paddingHorizontal: 12,
      height: 44,
    },
    searchIcon: { marginRight: 8 },
    searchInput: {
      flex: 1,
      fontSize: 14,
      fontFamily: 'Inter_400Regular',
      color: '#1e293b',
    },
    sortRow: {
      flexDirection: 'row',
      paddingHorizontal: 20,
      marginBottom: 8,
      gap: 8,
    },
    sortChip: {
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 20,
      backgroundColor: colors.muted,
    },
    sortChipActive: { backgroundColor: '#4f46e5' },
    sortChipText: {
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
      color: colors.mutedForeground,
    },
    sortChipTextActive: { color: '#fff' },
    scroll: { paddingHorizontal: 20, paddingBottom: 40 },
    sectionLabel: {
      fontSize: 13,
      fontFamily: 'Inter_700Bold',
      color: colors.mutedForeground,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: 12,
      marginTop: 8,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
    },
    subjectCard: {
      width: '47%',
      backgroundColor: '#ffffff',
      borderRadius: 16,
      padding: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: '#e2e8f0',
      position: 'relative',
      overflow: 'hidden',
    },
    addSubjectCard: { borderStyle: 'dashed' },
    subjectIcon: {
      width: 38,
      height: 38,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 10,
    },
    subjectName: {
      fontSize: 14,
      fontFamily: 'Inter_600SemiBold',
      marginBottom: 4,
    },
    subjectCount: {
      fontSize: 12,
      fontFamily: 'Inter_500Medium',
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
      color: colors.mutedForeground,
      textAlign: 'center',
    },
    emptyHint: {
      fontSize: 13,
      fontFamily: 'Inter_400Regular',
      color: colors.mutedForeground,
    },
    noteCard: {
      backgroundColor: '#ffffff',
      borderRadius: 14,
      marginBottom: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: '#e2e8f0',
      flexDirection: 'row',
      overflow: 'hidden',
    },
    noteAccentBar: { width: 4 },
    noteCardInner: { flex: 1, padding: 14 },
    noteCardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    noteTitle: {
      fontSize: 15,
      fontFamily: 'Inter_600SemiBold',
      flex: 1,
      marginRight: 8,
    },
    noteSnippet: {
      fontSize: 13,
      fontFamily: 'Inter_400Regular',
      lineHeight: 18,
      marginBottom: 8,
    },
    noteCardBottom: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    noteDate: {
      fontSize: 11,
      fontFamily: 'Inter_400Regular',
    },
    noteUpdatesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 8,
      paddingTop: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: '#e2e8f0',
    },
    noteUpdatesBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    noteUpdatesDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    noteUpdatesBadgeText: {
      fontSize: 11,
      fontFamily: 'Inter_500Medium',
    },
    seeUpdatesText: {
      fontSize: 11,
      fontFamily: 'Inter_600SemiBold',
    },
    lastSyncedText: {
      fontSize: 10,
      fontFamily: 'Inter_400Regular',
      marginTop: 4,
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
      shadowOpacity: 0.3,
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
    modalScroll: { padding: 20 },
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
    viewImage: {
      width: '100%',
      height: 200,
      borderRadius: 12,
      marginBottom: 16,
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
      color: colors.mutedForeground,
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
      color: colors.mutedForeground,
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
      color: colors.mutedForeground,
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
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.2,
      shadowRadius: 20,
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
      color: '#FFFFFF',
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
  });
}
