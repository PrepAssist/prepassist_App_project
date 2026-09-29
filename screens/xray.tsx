import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Platform,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Modal,
  Alert,
  BackHandler,
  PanResponder,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Feather from 'react-native-vector-icons/Feather';
import { LinearGradient } from 'react-native-linear-gradient';
import DocumentPicker from 'react-native-document-picker';
import { launchImageLibrary } from 'react-native-image-picker';
import Markdown from 'react-native-markdown-display';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';

import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/contexts/AuthContext';
import { auth, db } from '@/lib/firebase';
import { collection, addDoc, serverTimestamp, query, orderBy, onSnapshot, doc, setDoc } from 'firebase/firestore';
import { xrayProcessFileAPI } from '@/lib/api';
import { getMarkdownContent, trimIncompleteTrailingSentence } from '@/lib/normalize-content';
import cacheManager from '@/lib/cacheManager';
import { usePipelineProgress } from '@/hooks/usePipelineProgress';
import InteractiveMCQCard, { parseRawPrelimsMCQs } from '@/components/InteractiveMCQCard';

const Haptics = {
  impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'),
  selectionAsync: () => ReactNativeHapticFeedback.trigger('selection'),
  notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'),
};

const CORE_SUBJECTS = ['Polity', 'History', 'Economy', 'Geography', 'Environment', 'Science'];

// UPSC Standard Statutory Dictionary — Synchronized with FDS & EAU
const DEFAULT_DICTIONARY: Record<string, string> = {
  'ministry of home affairs': 'The central executive ministry of India responsible for internal security, disaster management policy, and statutory calamity notifications under the DM Act 2005.',
  'lok sabha': "The lower house of India's bicameral Parliament, representing citizens directly and exercising primary authority over money bills and statutory disaster allocations.",
  'article 280': 'Constitutional provision mandating the President of India to constitute a Finance Commission every 5 years for vertical and horizontal fiscal devolution.',
  'finance commission': 'A constitutional body formed under Article 280 to recommend revenue distribution formulas and grants-in-aid allocations between Central and State governments.',
  'sdrf': 'State Disaster Response Fund established under Section 48(1)(a) of the DM Act 2005 for immediate disaster response and relief.',
  'sdmf': 'State Disaster Mitigation Fund established under Section 48(1)(c) of the DM Act 2005 for financing long-term structural disaster risk reduction projects.',
  'constitution': 'The supreme constitutional law of India establishing state structures, executive powers, and statutory governance principles.',
  'rajya sabha': "The Council of States, representing States and Union Territories in India's bicameral Parliament.",
  'national disaster management authority': 'The apex statutory body for disaster management in India, headed by the Prime Minister.',
  'disaster management act': 'Enacted in 2005 to provide institutional mechanisms for drawing up and monitoring implementation of disaster management plans.',
  'sixteenth finance commission': 'Constituted under Article 280 to make recommendations on tax devolution and grants for 2026-2031.',
  'article 279a': 'Constitutional provision establishing the GST Council with joint Union-State decision-making and weighted voting mechanisms.',
  'gst council': 'A constitutional body under Article 279A responsible for setting GST rates, exemptions, and dispute resolution mechanisms.',
  'frbm act': 'Fiscal Responsibility and Budget Management Act 2003 mandating fiscal deficit targets, debt caps, and statutory escape clauses.',
  'cacp': 'Commission for Agricultural Costs and Prices, a statutory body recommending Minimum Support Prices (MSP) based on A2, A2+FL, and C2 cost metrics.',
  'msp': 'Minimum Support Price, an agricultural price guarantee announced by the Government of India for 22 mandated crops and FRP for sugarcane.',
  'campa act': 'Compensatory Afforestation Fund Act 2016 establishing National and State funds with a 90:10 devolution ratio for forest conservation.',
  'monetary policy committee': 'Statutory committee constituted under Section 45ZB of the RBI Act 1934 to set policy benchmark rates for 4% +/- 2% inflation targeting.',
  'rule of law': 'The legal principle that law should govern a nation, as opposed to arbitrary government decisions (A.V. Dicey).',
  'bicameralism': 'A legislative system comprising two separate assemblies, chambers, or houses (e.g. Lok Sabha and Rajya Sabha in India).',
};


const STOP_WORDS = new Set(['india', 'about', 'author', 'other', 'former', 'private', 'limited', 'printed', 'edition', 'rights', 'reserved', 'published', 'http', 'telegram', 'targetgovtjobs']);

function parseSharedFile(file: any): { uri: string; name: string; type: string } | null {
  if (!file?.uri) {return null;}
  const isImg =
    (file.mimeType?.startsWith('image/') ?? false) ||
    /\.(jpg|jpeg|png|webp|heic|bmp)$/i.test(file.name || '');
  return {
    uri: file.uri,
    name: file.name || (isImg ? 'shared_image.jpg' : 'shared_doc.pdf'),
    type:
      file.mimeType ||
      (isImg
        ? file.name?.toLowerCase().endsWith('.png')
          ? 'image/png'
          : 'image/jpeg'
        : 'application/pdf'),
  };
}

// Reject corporate / spokesperson attribution sentences from yellow highlights
function isSpokesPerson(t: string): boolean {
  if (/,\s*(?:CTO|CEO|MD|GM|COO|CFO|Director|VP|President|Founder|Chief Executive|Managing Director)\b/i.test(t)) return true;
  if (/,\s*(?:he|she)\s+says[.]/i.test(t)) return true;
  if (/["']\s*,?\s*(?:he|she)\s+says[.,]/i.test(t)) return true;
  return false;
}

// Protect author bylines and publication stamps from being marked
function isBylineBlock(line: string): boolean {
  const t = line.trim();
  if (/^(By|Written by|Reported by|Published by|Author:|Source:|Staff Reporter|Special Correspondent|PTI|ANI|Reuters|IANS|AFP|Bloomberg)\b/i.test(t)) return true;
  if (/^[A-Z][a-z]+ [A-Z][a-z]+$/.test(t) && t.split(' ').length <= 3) return true;
  if (/Express News Service|Press Trust of India/i.test(t)) return true;
  return false;
}

function makeFlexibleSentenceRegex(yh: string): RegExp {
  const cleanYh = yh.replace(/^[\s*\-•\d+.)]+/, '').trim();
  const escaped = cleanYh.replace(/[\/\\^$*+?.()|[\]{}]/g, (m) => '\\' + m);
  const flexible = escaped
    .replace(/["“”]/g, '["“”]')
    .replace(/['’‘]/g, "['’‘]")
    .replace(/[-–—]/g, '[-–—]')
    .replace(/\s+/g, '[\\s\\n]+');
  return new RegExp(`(${flexible})`, 'i');
}

export default function XRayScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, loading: authLoading } = useAuth();

  const [selectedFile, setSelectedFile] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const isUploadingRef = useRef<boolean>(false);
  isUploadingRef.current = isUploading;

  const initialSubject = React.useMemo(() => {
    const paramSub = route?.params?.subject || route?.params?.sharedSubject;
    if (paramSub && typeof paramSub === 'string') {
      const match = CORE_SUBJECTS.find((s) => s.toLowerCase() === paramSub.toLowerCase());
      if (match) {return match;}
    }
    return CORE_SUBJECTS[0];
  }, [route?.params?.subject, route?.params?.sharedSubject]);

  const [subject, setSubject] = useState(initialSubject);

  // Main Parsed Data Payload from Backend
  const [parsedData, setParsedData] = useState<any | null>(null);

  // History State
  const [history, setHistory] = useState<any[]>([]);

  // 5-Tab Sentence X-Ray Drawer/Modal State
  const [activeSentence, setActiveSentence] = useState<any | null>(null);
  const [isSentenceModalOpen, setIsSentenceModalOpen] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'DEPTH' | 'STATIC' | 'PRELIMS' | 'CURRENT' | 'REFERENCES'>('DEPTH');

  // Dictionary Modal State
  const [activeWord, setActiveWord] = useState<{ word: string; meaning: string } | null>(null);
  const [isWordModalOpen, setIsWordModalOpen] = useState(false);

  const displaySubject = subject.charAt(0).toUpperCase() + subject.slice(1);

  // MNC-Standard continuous time-calibrated progress
  const {
    progress: simulatedProgress,
    elapsedSeconds,
    isCompleting,
    triggerSuccess: triggerProgressSuccess,
  } = usePipelineProgress({
    active: isUploading,
  });

  const lastHandledFileKeyRef = useRef<string | null>(null);

  // Strict Authentication Guard — skip redirect while analysis is running.
  // Firebase token refresh can briefly set user=null mid-processing.
  useEffect(() => {
    if (!authLoading && !user && !isUploading) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    }
  }, [user, authLoading, navigation, isUploading]);


  // Helper: Real-time Active X-Ray Session Sync Helper across Web & Mobile
  const syncActiveSession = useCallback(async (payload: any) => {
    try {
      const currentAuthUser = auth.currentUser;
      if (currentAuthUser) {
        const activeRef = doc(db, 'users', currentAuthUser.uid, 'xray_active_session', displaySubject.toLowerCase());
        await setDoc(activeRef, {
          subject: displaySubject,
          documentTitle: payload?.document_title || selectedFile?.name || 'Document Analysis',
          payload: payload,
          updatedAt: serverTimestamp(),
          updatedBy: Platform.OS,
        });
      }
    } catch (err) {
      console.warn('Mobile active session sync error:', err);
    }
  }, [displaySubject, selectedFile?.name]);

  // Clear states ONLY when actually switching subjects (not on initial mount)
  const prevSubjectRef = useRef(displaySubject);
  useEffect(() => {
    if (prevSubjectRef.current !== displaySubject) {
      prevSubjectRef.current = displaySubject;
      setParsedData(null);
      setSelectedFile(null);
      setActiveSentence(null);
      setIsSentenceModalOpen(false);
      setActiveWord(null);
      setIsWordModalOpen(false);
    }
  }, [displaySubject]);

  // Load Real-time Firebase Extraction History & Active Session Sync
  useEffect(() => {
    if (!user) {return;}
    const activeUser = user;

    let unsubHistory = () => {};
    let unsubActive = () => {};

    // 1. History SWR Cache
    const cacheKey = `xray_history_${activeUser.uid}_${displaySubject}`;
    cacheManager.get<any[]>(cacheKey).then(cached => {
      if (cached && cached.length > 0) {setHistory(cached);}
    });

    // 2. Real-time History Listener
    const q = query(collection(db, 'users', activeUser.uid, 'xray_history'), orderBy('createdAt', 'desc'));
    unsubHistory = onSnapshot(q, (snap) => {
      const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const filtered = docs.filter((d: any) => d.subject === displaySubject);
      setHistory(filtered);
      cacheManager.set(cacheKey, filtered, 24 * 60 * 60 * 1000);
    }, () => {});

    // 3. Real-time Active Session Sync across Web & Mobile
    const activeDocRef = doc(db, 'users', activeUser.uid, 'xray_active_session', displaySubject.toLowerCase());
    unsubActive = onSnapshot(activeDocRef, (docSnap) => {
      // Strictly prevent stale/remote Firestore session from overwriting local upload in progress
      if (isUploadingRef.current) {
        return;
      }
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data && data.payload) {
          setParsedData(data.payload);
          if (data.payload.activeSentence !== undefined) {
            setActiveSentence(data.payload.activeSentence);
            setIsSentenceModalOpen(!!data.payload.activeSentence);
            if (data.payload.activeSubTab) {
              const tab = data.payload.activeSubTab === 'HISTORY' ? 'STATIC' : data.payload.activeSubTab;
              setActiveSubTab(tab);
            }
          }
          if (data.payload.activeWord !== undefined) {
            setActiveWord(data.payload.activeWord);
            setIsWordModalOpen(!!data.payload.activeWord);
          }
        } else if (data && data.payload === null) {
          setParsedData(null);
          setSelectedFile(null);
          setActiveSentence(null);
          setIsSentenceModalOpen(false);
          setActiveWord(null);
          setIsWordModalOpen(false);
        }
      }
    }, () => {});

    return () => {
      unsubHistory();
      unsubActive();
    };
  }, [user, displaySubject]);

  // Hardware Back Handler (Android) & Modal Clean Exit
  useEffect(() => {
    const onBackPress = () => {
      if (isSentenceModalOpen) {
        setIsSentenceModalOpen(false);
        setActiveSentence(null);
        return true;
      }
      if (isWordModalOpen) {
        setIsWordModalOpen(false);
        setActiveWord(null);
        return true;
      }
      if (navigation?.canGoBack && navigation.canGoBack()) {
        navigation.goBack();
        return true;
      }
      navigation.navigate('Tabs');
      return true;
    };

    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, [isSentenceModalOpen, isWordModalOpen, navigation]);

  // Edge Swipe Back Handler: detects horizontal swipe starting from left edge (x0 <= 45)
  const edgeSwipeResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_evt, gestureState) => {
        return (
          gestureState.x0 <= 45 &&
          gestureState.dx > 20 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5
        );
      },
      onMoveShouldSetPanResponderCapture: (_evt, gestureState) => {
        return (
          gestureState.x0 <= 45 &&
          gestureState.dx > 20 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5
        );
      },
      onPanResponderRelease: (_evt, gestureState) => {
        if (
          gestureState.x0 <= 45 &&
          (gestureState.dx > 60 || gestureState.vx > 0.4)
        ) {
          Haptics.impactAsync();
          if (navigation?.canGoBack && navigation.canGoBack()) {
            navigation.goBack();
          } else {
            navigation.navigate('Tabs');
          }
        }
      },
    })
  ).current;

  const getHistoryTabConfig = () => {
    const s = subject.toLowerCase();
    if (s === 'polity') {return { icon: 'book-open', label: 'Polity Static' };}
    if (s === 'economy') {return { icon: 'trending-up', label: 'Economy Static' };}
    if (s === 'geography') {return { icon: 'globe', label: 'Geography Static' };}
    if (s === 'environment') {return { icon: 'feather', label: 'Env Static' };}
    if (s === 'science') {return { icon: 'cpu', label: 'Science Static' };}
    return { icon: 'clock', label: 'History' };
  };

  const getHistoryHeaderLabel = () => {
    const s = subject.toLowerCase();
    if (s === 'polity') {return 'Constitutional Evolution & Static Linkages';}
    if (s === 'economy') {return 'Economic Background & Static Linkages';}
    if (s === 'geography') {return 'Geographical Context & Static Linkages';}
    if (s === 'environment') {return 'Environmental Context & Static Linkages';}
    if (s === 'science') {return 'Scientific Background & Static Linkages';}
    return 'Historical Evolution & Static Linkages';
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
        let finalName = asset.fileName || 'scan.jpg';
        if (!finalName.includes('.')) {finalName = `${finalName}.jpg`;}

        setSelectedFile({
          uri: asset.uri || '',
          name: finalName,
          type: 'image/jpeg',
        });
        Haptics.notificationAsync();
      }
    } catch {
      Alert.alert('Error', 'Could not select image from gallery.');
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
          name: file.name || 'document.pdf',
          type: file.type || 'application/pdf',
        });
        Haptics.notificationAsync();
      }
    } catch (err) {
      if (!DocumentPicker.isCancel(err)) {
        Alert.alert('Error', 'Could not pick PDF document.');
      }
    }
  }

  const selectedFileRef = useRef<{ uri: string; name: string; type: string } | null>(null);
  selectedFileRef.current = selectedFile;

  const triggerAnalysis = useCallback(async (fileOverride?: { uri: string; name: string; type: string }) => {
    const file = fileOverride || selectedFileRef.current;
    if (!file) {
      Alert.alert('No File Selected', 'Please pick an image or PDF document first.');
      return;
    }

    if (fileOverride) {
      setSelectedFile(fileOverride);
    }
    setIsUploading(true);
    isUploadingRef.current = true;
    Haptics.impactAsync();

    try {
      const data = await xrayProcessFileAPI(
        file.uri,
        file.name,
        file.type,
        subject.toLowerCase()
      );

      if (data) {
        triggerProgressSuccess();
        Haptics.notificationAsync();
        // 350ms buffer so user sees 100% completion checkmark
        await new Promise((resolve) => setTimeout(resolve, 350));
        setParsedData(data);
        setIsUploading(false);
        isUploadingRef.current = false;

        // Background sync to Firestore — non-blocking so UI transitions immediately!
        syncActiveSession(data);
        const currentAuthUser = auth.currentUser;
        if (currentAuthUser) {
          addDoc(collection(db, 'users', currentAuthUser.uid, 'xray_history'), {
            subject: displaySubject,
            sentenceExtracted: data.document_title || file.name,
            payload: data,
            createdAt: serverTimestamp(),
          }).catch((histErr) => console.warn('History save error:', histErr));
        }
      } else {
        throw new Error('No data returned from X-Ray analysis.');
      }
    } catch (err: any) {
      console.warn('X-Ray Analysis Warning:', err?.message || err);
      Alert.alert('Analysis Notice', err?.message || 'Could not process X-Ray document. Please try a clear study document or image.');
    } finally {
      setIsUploading(false);
      isUploadingRef.current = false;
    }
  }, [subject, displaySubject, triggerProgressSuccess, syncActiveSession]);

  // Listen for shared files passed via route params
  useEffect(() => {
    if (route?.params?.sharedFile && route?.params?.autoStart !== false) {
      const fileKey = `${route.params.sharedFile.uri}_${route.params.sharedAt || route.params.timestamp || ''}`;
      if (lastHandledFileKeyRef.current !== fileKey) {
        lastHandledFileKeyRef.current = fileKey;
        const sharedFile = route.params.sharedFile;
        navigation.setParams({ sharedFile: undefined, autoStart: undefined, sharedAt: undefined, timestamp: undefined });
        const fileObj = parseSharedFile(sharedFile);
        if (fileObj) {
          setParsedData(null);
          setSelectedFile(fileObj);
          setIsUploading(true);
          isUploadingRef.current = true;
          triggerAnalysis(fileObj);
        }
      }
    }
  }, [route?.params?.sharedFile, route?.params?.sharedAt, route?.params?.timestamp, route?.params?.autoStart, navigation, triggerAnalysis]);

  // Pre-computed dictionary map for instant O(1) lookup — Merges UPSC Standard + Document Extracted
  const dictionaryMap = useMemo(() => {
    const map = new Map<string, string>();
    // 1. Seed with UPSC Standard statutory dictionary definitions
    Object.entries(DEFAULT_DICTIONARY).forEach(([term, def]) => {
      map.set(term.toLowerCase().trim(), def);
    });
    // 2. Merge document-specific dictionary terms from extraction payload
    if (parsedData?.dictionary && Array.isArray(parsedData.dictionary)) {
      parsedData.dictionary.forEach((item: any) => {
        if (item.word && item.meaning) {
          map.set(item.word.toLowerCase().trim(), item.meaning);
        }
      });
    }
    return map;
  }, [parsedData]);

    // Clean list of blue statutory terms — 100% Identical Parity with Website
  const blueTerms = useMemo<string[]>(() => {
    const combined = new Set<string>();

    // 1. ONLY use backend-provided blue_highlights — do NOT dump all static dict keys
    if (parsedData?.blue_highlights && Array.isArray(parsedData.blue_highlights)) {
      parsedData.blue_highlights.forEach((t: string) => {
        const lower = (t || '').trim().toLowerCase();
        if (lower && !STOP_WORDS.has(lower) && lower.length >= 3 && !isBylineBlock(t || '')) {
          combined.add(lower);
        }
      });
    }
    // 2. Backend dictionary words (document-specific)
    if (parsedData?.dictionary && Array.isArray(parsedData.dictionary)) {
      parsedData.dictionary.forEach((d: any) => {
        const lower = (d.word || '').trim().toLowerCase();
        if (lower && !STOP_WORDS.has(lower) && lower.length >= 3 && !isBylineBlock(d.word || '')) {
          combined.add(lower);
        }
      });
    }

    const rawText = parsedData?.extracted_text || parsedData?.plain_text || '';
    const cleanText = getMarkdownContent(rawText);
    const textLower = cleanText.toLowerCase();

    const validTerms = Array.from(combined).filter(term =>
      term && term.length >= 3 && term.length < 50 && !STOP_WORDS.has(term)
    );

    const appearingTerms = validTerms.filter(term => {
      const escaped = term.replace(/[-\/\\^$*+?.()|[\]{}]/g, (m) => '\\' + m);
      return new RegExp(`\\b${escaped}\\b`, 'i').test(textLower);
    });

    // Fallback: harvest uppercase acronyms from text if fewer than 5 blues
    if (appearingTerms.length < 5 && cleanText) {
      const seenFallback = new Set(appearingTerms.map(t => t.toLowerCase()));
      const acronymMatches = cleanText.match(/\b[A-Z]{2,6}\b/g) || [];
      for (const acr of acronymMatches) {
        if (appearingTerms.length >= 15) break;
        const lower = acr.toLowerCase();
        if (!STOP_WORDS.has(lower) && !seenFallback.has(lower) && lower.length >= 2) {
          if (!dictionaryMap.has(lower)) {
            dictionaryMap.set(lower, `UPSC Concept: ${acr} is a key institutional/statutory entity relevant to this document.`);
          }
          seenFallback.add(lower);
          appearingTerms.push(lower);
        }
      }
    }

    appearingTerms.sort((a, b) => b.length - a.length);
    return appearingTerms.slice(0, 25);
  }, [parsedData, dictionaryMap]);

  // Clean list of yellow key insight sentences (Filter spokesperson and byline quotes)
  const yellowSentences = useMemo<string[]>(() => {
    const chosen = new Set<string>();

    if (parsedData?.yellow_highlights && Array.isArray(parsedData.yellow_highlights)) {
      parsedData.yellow_highlights.forEach((s: string) => {
        const t = (s || '').trim();
        if (
          t.length >= 25 &&
          !t.startsWith('#') &&
          !(t === t.toUpperCase() && t.length < 120) &&
          !/transcribed into markdown|text from (?:the )?image/i.test(t) &&
          !isSpokesPerson(t) &&
          !isBylineBlock(t)
        ) {
          chosen.add(t);
        }
      });
    }
    if (parsedData?.sentences && Array.isArray(parsedData.sentences)) {
      parsedData.sentences.forEach((sObj: any) => {
        if (sObj.is_key_insight || sObj.type === 'yellow') {
          const t = (sObj.text || '').trim();
          if (
            t.length >= 25 &&
            !t.startsWith('#') &&
            !(t === t.toUpperCase() && t.length < 120) &&
            !/transcribed into markdown|text from (?:the )?image/i.test(t) &&
            !isSpokesPerson(t) &&
            !isBylineBlock(t)
          ) {
            chosen.add(t);
          }
        }
      });
    }

    return Array.from(chosen);
  }, [parsedData]);

  // Helper to open Sentence X-Ray Modal
  const handleSentenceClick = (sentObj: any) => {
    Haptics.selectionAsync();
    setActiveSentence(sentObj);
    setActiveSubTab('DEPTH');
    setIsSentenceModalOpen(true);
    if (parsedData) {
      syncActiveSession({
        ...parsedData,
        activeSentence: sentObj,
        activeSubTab: 'DEPTH',
        activeWord: null,
      });
    }
  };

  // Helper to change active sub-tab and sync
  const handleTabChange = (tab: 'DEPTH' | 'STATIC' | 'PRELIMS' | 'CURRENT' | 'REFERENCES') => {
    Haptics.selectionAsync();
    setActiveSubTab(tab);
    if (parsedData && activeSentence) {
      syncActiveSession({
        ...parsedData,
        activeSentence,
        activeSubTab: tab,
      });
    }
  };

  // Helper to open Dictionary Modal
  const handleWordClick = (word: string) => {
    Haptics.selectionAsync();
    const meaning = dictionaryMap.get(word.toLowerCase().trim()) || `UPSC Concept: ${word} is a key statutory entity.`;
    const wordObj = { word, meaning };
    setActiveWord(wordObj);
    setIsWordModalOpen(true);
    if (parsedData) {
      syncActiveSession({
        ...parsedData,
        activeWord: wordObj,
        activeSentence: null,
      });
    }
  };

  // Reset function — Clears session locally & syncs across devices
  const handleReset = () => {
    setParsedData(null);
    setSelectedFile(null);
    setIsUploading(false);
    isUploadingRef.current = false;
    lastHandledFileKeyRef.current = null;
    setActiveSentence(null);
    setIsSentenceModalOpen(false);
    setActiveWord(null);
    setIsWordModalOpen(false);
    syncActiveSession(null);
  };

  // Helper: Tokenize and render inline Markdown (**bold**, *italic*, bullets) into native styled Text nodes
  const renderInlineMarkdown = (
    text: string,
    baseStyle?: any,
    keyPrefix: string = 'md'
  ): React.ReactNode[] => {
    if (!text) {return [];}

    // Replace leading bullet points (*, -, •) with clean bullet symbol
    // AND safeguard: Strip any unparsed raw highlight tags so raw tags NEVER leak into text
    const cleaned = text
      .replace(/<<<YELLOW_START_\d+>>>/g, '')
      .replace(/<<<YELLOW_END>>>/g, '')
      .replace(/<<<BLUE_START_[^>]+>>>/g, '')
      .replace(/<<<BLUE_END>>>/g, '')
      .replace(/^[\s]*[\*\-•]\s+/gm, '')
      .replace(/(\s+)[\*\-•]\s+\*\*/g, '$1**');

    // Tokenize by **bold** and *italic* / _italic_
    const tokenRegex = /(\*\*[^\n*]+\*\*|\*[^\n*]+\*|_[^\n_]+_)/g;
    const parts = cleaned.split(tokenRegex);

    return parts.filter(Boolean).map((part, idx) => {
      const key = `${keyPrefix}-${idx}`;

      if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
        const boldContent = part.slice(2, -2);
        return (
          <Text key={key} style={[baseStyle, { fontWeight: '700' }]}>
            {boldContent}
          </Text>
        );
      }

      if (
        (part.startsWith('*') && part.endsWith('*') && part.length >= 2) ||
        (part.startsWith('_') && part.endsWith('_') && part.length >= 2)
      ) {
        const italicContent = part.slice(1, -1);
        return (
          <Text key={key} style={[baseStyle, { fontStyle: 'italic' }]}>
            {italicContent}
          </Text>
        );
      }

      // CRITICAL: Strip any stray/unmatched asterisks and raw tags
      const sanitizedPart = part
        .replace(/<<<YELLOW_START_\d+>>>/g, '')
        .replace(/<<<YELLOW_END>>>/g, '')
        .replace(/<<<BLUE_START_[^>]+>>>/g, '')
        .replace(/<<<BLUE_END>>>/g, '')
        .replace(/\*\*/g, '')
        .replace(/(^|\s)\*(?!\S)/g, '$1');

      return (
        <Text key={key} style={baseStyle}>
          {sanitizedPart}
        </Text>
      );
    });
  };

  // Helper: Clean and format the active target sentence quote banner
  const renderCleanTargetSentence = (text: string): React.ReactNode => {
    if (!text || typeof text !== 'string') {return 'Selected Academic Sentence';}

    const cleaned = text
      .replace(/^[\s*\-•"']+|["'\s]+$/g, '')
      .replace(/\s*\*\s*\*\*/g, '  —  **')
      .replace(/\s*\*\s+/g, '  •  ');

    return renderInlineMarkdown(
      cleaned,
      { color: '#EEF2FF', fontSize: 13, lineHeight: 19, fontStyle: 'italic', fontWeight: '500' },
      'target-quote'
    );
  };

  // Helper: Token Splitter for Preprocessed Inline Spans
  const TOKEN_SPLIT_REGEX = /(<<<YELLOW_START_\d+>>>[\s\S]*?<<<YELLOW_END>>>|<<<BLUE_START_[^>]+>>>[\s\S]*?<<<BLUE_END>>>)/g;

  // Render Document with 100% Visual and Highlight Parity with Website (Two-Phase Highlight Engine)
  const renderDocumentContent = () => {
    if (!parsedData) {return null;}

    const rawText: string = parsedData.extracted_text || parsedData.plain_text || '';
    if (!rawText) {
      return (
        <Text style={[s.plainParagraph, { color: colors.foreground }]}>
          No extracted text available for this document.
        </Text>
      );
    }

    // Step 1: Pre-process OCR / line-breaks identically to Website (PdfHighlightCanvas.tsx)
    const cleanText = trimIncompleteTrailingSentence(rawText);
    let md = cleanText.replace(/([^\n\s])\s*#{1,6}\s*/g, '$1\n\n### ');
    md = md.replace(/(?<!\n)(#{1,6}\s+[^\n]+)/g, '\n\n$1\n\n');
    md = md.replace(/#{2,}/g, '');
    md = md.replace(/-\s*\n\s*/g, '');
    md = md.replace(/^[ \t]+/gm, '');
    md = md.replace(/<\/?mark[^>]*>/gi, '');
    md = md.replace(/^--#\s*/gm, '');

    // Step 2: Inject Yellow Insight Tags using makeFlexibleSentenceRegex
    const injectedYellows: string[] = [];
    yellowSentences.forEach((yh) => {
      if (!yh || yh.trim().length < 5) {return;}
      try {
        const regex = makeFlexibleSentenceRegex(yh);
        if (regex.test(md)) {
          md = md.replace(regex, `<<<YELLOW_START_${injectedYellows.length}>>>$1<<<YELLOW_END>>>`);
          injectedYellows.push(yh);
        }
      } catch {}
    });

    // Step 2b: Fallback if fewer than 5 yellow highlights matched
    if (injectedYellows.length < 5) {
      const candidates = cleanText
        .split(/(?<=[.!?])\s+|\n\n+/)
        .map((s: string) => s.replace(/^[\s*\-•\d+.)]+/, '').trim())
        .filter((s: string) =>
          s.length >= 20 &&
          s.length <= 400 &&
          !s.startsWith('#') &&
          !s.startsWith('|') &&
          !(s === s.toUpperCase() && s.length < 120) &&
          !(s.length < 90 && !/[.!?]["'”’\)]*$/.test(s)) &&
          /[a-z]/.test(s) &&
          !isSpokesPerson(s) &&
          !isBylineBlock(s)
        );
      for (const cand of candidates) {
        if (injectedYellows.length >= 5) break;
        if (injectedYellows.includes(cand)) continue;
        try {
          const regex = makeFlexibleSentenceRegex(cand);
          if (regex.test(md)) {
            md = md.replace(regex, `<<<YELLOW_START_${injectedYellows.length}>>>$1<<<YELLOW_END>>>`);
            injectedYellows.push(cand);
          }
        } catch {}
      }
    }

    // Step 2c: Handle multiline yellow tags matching Website rehype-raw behavior
    md = md.replace(/(<<<YELLOW_START_\d+>>>)([\s\S]*?)(<<<YELLOW_END>>>)/g, (full: string, start: string, content: string, end: string) => {
      if (!content.includes('\n')) {return full;}
      const lines = content.split('\n');
      if (lines.length > 1 && /^[\s*•\-]/.test(lines[1])) {
        return `${start}${lines[0]}${end}\n${lines.slice(1).join('\n')}`;
      }
      return lines.map((line: string) => line.trim() ? `${start}${line}${end}` : line).join('\n');
    });

    // Step 3: Inject Blue Tags ONLY OUTSIDE Yellow Tags (Identical to Website)
    const parts = md.split(/(<<<YELLOW_START_\d+>>>[\s\S]*?<<<YELLOW_END>>>)/);
    const sortedBlue = [...blueTerms].sort((a, b) => b.length - a.length);
    const escapedBlue = sortedBlue.map((t) => t.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'));
    const blueRegex = escapedBlue.length > 0 ? new RegExp(`\\b(${escapedBlue.join('|')})\\b`, 'gi') : null;
    const seenBlue = new Set<string>();
    const maxBlueAllowed = Math.max(5, injectedYellows.length);

    const markedParts = parts.map((part: string) => {
      if (part.startsWith('<<<YELLOW_START_')) {return part;} // protected yellow block!
      if (!blueRegex) {return part;}
      return part.replace(blueRegex, (match: string) => {
        if (seenBlue.size >= maxBlueAllowed) return match;
        const lower = match.toLowerCase();
        let alreadySeen = false;
        for (const seen of seenBlue) {
          if (seen.includes(lower) || lower.includes(seen)) {
            alreadySeen = true;
            break;
          }
        }
        if (alreadySeen) {return match;}
        seenBlue.add(lower);
        return `<<<BLUE_START_${encodeURIComponent(match)}>>>${match}<<<BLUE_END>>>`;
      });
    });

    const markedDoc = markedParts.join('');

    const renderAnnotatedLine = (lineText: string, baseStyle: any, keyPrefix: string, isBullet: boolean = false) => {
      const segments = lineText.split(TOKEN_SPLIT_REGEX);

      return (
        <Text key={keyPrefix} style={baseStyle}>
          {segments.map((seg, sIdx) => {
            if (!seg) {return null;}
            const subKey = `${keyPrefix}-s-${sIdx}`;

            // Yellow Highlight Token
            if (seg.includes('<<<YELLOW_START_')) {
              const match = seg.match(/<<<YELLOW_START_(\d+)>>>([\s\S]*?)<<<YELLOW_END>>>/);
              if (match) {
                const yhIdx = parseInt(match[1]);
                let inner = match[2];
                if (isBullet && sIdx === 0) {
                  inner = inner.replace(/^[\s*•\-]+/, '');
                }

                const targetYh = injectedYellows[yhIdx] || yellowSentences[yhIdx] || inner;
                const sentObj = parsedData.sentences?.find(
                  (s: any) =>
                    s.text &&
                    (s.text === targetYh || s.text.includes(targetYh) ||
                      targetYh.includes(s.text) ||
                      s.text.includes(inner) ||
                      inner.includes(s.text))
                ) || {
                  text: inner,
                  payload:
                    parsedData.sentences?.[yhIdx]?.payload ||
                    parsedData.sentences?.[0]?.payload ||
                    parsedData,
                };

                return (
                  <Text
                    key={subKey}
                    onPress={() => handleSentenceClick(sentObj)}
                    style={[
                      s.yellowHighlight,
                      baseStyle && baseStyle.fontSize ? { fontSize: baseStyle.fontSize, lineHeight: baseStyle.lineHeight } : null,
                    ]}
                  >
                    {renderInlineMarkdown(
                      inner,
                      [s.yellowHighlightText, baseStyle && baseStyle.fontSize ? { fontSize: baseStyle.fontSize } : null],
                      `${subKey}-yh`
                    )}
                  </Text>
                );
              }
            }

            // Blue Statutory Entity Token
            if (seg.includes('<<<BLUE_START_')) {
              const match = seg.match(/<<<BLUE_START_([^>]+)>>>([\s\S]*?)<<<BLUE_END>>>/);
              if (match) {
                let term = match[1]; try { term = decodeURIComponent(match[1]); } catch { term = match[1]; }
                const inner = match[2];
                return (
                  <Text
                    key={subKey}
                    onPress={() => handleWordClick(term)}
                    style={[
                      s.blueTermHighlight,
                      baseStyle && baseStyle.fontSize ? { fontSize: baseStyle.fontSize, lineHeight: baseStyle.lineHeight } : null,
                    ]}
                  >
                    {inner}
                  </Text>
                );
              }
            }

            // Plain Text Segment
            let plain = seg;
            if (isBullet && sIdx === 0) {
              plain = plain.replace(/^[\s*•\-]+/, '');
            }
            return renderInlineMarkdown(plain, baseStyle, `${subKey}-p`);
          })}
        </Text>
      );
    };

    // Step 5: Render Lines & Blocks
    const rawLines = markedDoc.split('\n');

    return rawLines.map((line: string, lIdx: number) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return <View key={lIdx} style={{ height: 6 }} />;
      }

      // 1. Heading (# Title or **Introduction:**)
      if (trimmed.startsWith('#') || (trimmed.startsWith('**') && trimmed.endsWith(':**') && !/^\*\*\d+\./.test(trimmed))) {
        const cleanHeading = trimmed.replace(/^[#*]+\s*/, '').replace(/[*:]+$/, '').trim();
        return (
          <View key={lIdx} style={s.headingRow}>
            {renderAnnotatedLine(
              cleanHeading.endsWith(':') ? cleanHeading : `${cleanHeading}:`,
              s.sheetHeading,
              `heading-${lIdx}`
            )}
          </View>
        );
      }

      // 2. Numbered Subheading e.g. **1. Government of India Act...** or 1. Government of India Act...
      if (/^\*\*\d+\./.test(trimmed) || /^#+\s*\d+\./.test(trimmed) || /^\d+\./.test(trimmed)) {
        return (
          <View key={lIdx} style={s.subheadingRow}>
            {renderAnnotatedLine(
              trimmed,
              s.sheetSubheading,
              `sub-${lIdx}`
            )}
          </View>
        );
      }

      // 3. Single-line Italic Callout e.g. *Almost 75% of the Constitution...*
      if (
        (trimmed.startsWith('*Almost') || (trimmed.startsWith('*') && trimmed.endsWith('*'))) &&
        !trimmed.startsWith('* ') &&
        !trimmed.startsWith('*   ') &&
        !trimmed.includes('**')
      ) {
        const cleanCallout = trimmed.slice(1, -1).trim();
        return (
          <View key={lIdx} style={s.italicCalloutContainer}>
            {renderAnnotatedLine(
              cleanCallout,
              [s.italicCallout, { color: colors.mutedForeground }],
              `callout-${lIdx}`
            )}
          </View>
        );
      }

      // 4. Bullet List Item e.g. `*   **Quote to use:**` or `* Federal Scheme:`
      const isBullet =
        trimmed.startsWith('* ') ||
        trimmed.startsWith('- ') ||
        trimmed.startsWith('• ') ||
        trimmed.startsWith('*   ') ||
        /^(<<<YELLOW_START_\d+>>>)?\s*[\*\-•]/.test(trimmed);

      if (isBullet) {
        return (
          <View key={lIdx} style={s.bulletRow}>
            <Text style={s.bulletDot}>•</Text>
            <View style={s.bulletContent}>
              {renderAnnotatedLine(
                trimmed,
                [s.plainParagraph, { color: colors.foreground }],
                `bullet-${lIdx}`,
                true
              )}
            </View>
          </View>
        );
      }

      // 5. Standard Paragraph
      return (
        <View key={lIdx} style={s.paragraphBlock}>
          {renderAnnotatedLine(
            trimmed,
            [s.plainParagraph, { color: colors.foreground }],
            `p-${lIdx}`
          )}
        </View>
      );
    });
  };

  // Prelims MCQs for the active clicked sentence
  const prelimsMCQs = useMemo(() => {
    const p = activeSentence?.payload || activeSentence || {};
    const raw = p.prelims_practice || parsedData?.prelims_practice;
    if (!raw) {
      return [];
    }
    return parseRawPrelimsMCQs(raw);
  }, [activeSentence, parsedData]);

  const mdStyles = useMemo(() => ({
    body: { color: colors.foreground, fontSize: 15, lineHeight: 24 },
    heading1: { fontSize: 20, color: colors.foreground, fontWeight: '900' as const, marginTop: 14, marginBottom: 6, letterSpacing: -0.3 },
    heading2: { fontSize: 17, color: colors.foreground, fontWeight: '800' as const, marginTop: 12, marginBottom: 4, letterSpacing: -0.2 },
    heading3: { fontSize: 15, color: colors.foreground, fontWeight: '700' as const, marginTop: 10, marginBottom: 4 },
    strong: { fontWeight: '700' as const, color: colors.foreground },
    em: { fontStyle: 'italic' as const, color: colors.mutedForeground },
    blockquote: {
      backgroundColor: '#EEF2FF',
      borderLeftColor: '#4F46E5',
      borderLeftWidth: 4,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginVertical: 10,
      borderRadius: 8,
    },
    bullet_list: { marginTop: 6, marginBottom: 10 },
    ordered_list: { marginTop: 6, marginBottom: 10 },
    list_item: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, marginVertical: 4 },
    code_inline: {
      backgroundColor: '#F1F5F9',
      color: '#4338CA',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 13,
      fontWeight: '600' as const,
    },
    code_block: {
      backgroundColor: '#0F172A',
      color: '#F8FAFC',
      padding: 12,
      borderRadius: 10,
      marginVertical: 8,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 13,
    },
    table: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, marginVertical: 8 },
    th: { backgroundColor: '#F8FAFC', padding: 8, fontWeight: '700' as const },
    td: { padding: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  }), [colors]);

  return (
    <SafeAreaView
      style={[s.root, { backgroundColor: colors.background }]}
      edges={['top']}
      {...edgeSwipeResponder.panHandlers}
    >
      <ScrollView
        style={s.scroll}
        contentContainerStyle={[s.scrollContent, { paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={s.headerRow}>
          <View style={s.headerIconContainer}>
            <LinearGradient
              colors={['#4F46E5', '#3730A3']}
              style={s.headerIconGradient}
            >
              <Feather name="cpu" size={24} color="#FFFFFF" />
            </LinearGradient>
          </View>
          <View style={{ flex: 1 }}>
            <View style={s.badgeRow}>
              <View style={s.scannerBadge}>
                <Text style={s.scannerBadgeText}>SMART X-RAY MATRIX</Text>
              </View>
              <View style={s.pulseDot} />
            </View>
            <Text style={[s.title, { color: colors.foreground }]}>
              {displaySubject} X-Ray
            </Text>
            <Text style={[s.subtitle, { color: colors.mutedForeground }]}>
              Interactive Broadsheet Scanner & UPSC Mentorship Engine
            </Text>
          </View>
        </View>

        {/* Subject Selector Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={s.subjectScroll}
          contentContainerStyle={s.subjectContainer}
        >
          {CORE_SUBJECTS.map((sub) => {
            const active = subject === sub;
            return (
              <TouchableOpacity
                key={sub}
                activeOpacity={0.7}
                onPress={() => {
                  setSubject(sub);
                  Haptics.selectionAsync();
                }}
                style={[
                  s.subjectPill,
                  active
                    ? { backgroundColor: '#4F46E5', borderColor: '#4F46E5' }
                    : { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Text
                  style={[
                    s.subjectPillText,
                    active ? { color: '#FFFFFF', fontWeight: '700' } : { color: colors.foreground },
                  ]}
                >
                  {sub}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* ─── 1. ACTIVE SYNTHESIS / ANALYZING STATE (Continuous Percentage) ─── */}
        {isUploading && !parsedData && (
          <View style={[s.uploadCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={s.analyzingFileRow}>
              <View
                style={[
                  s.analyzingIconCircle,
                  {
                    backgroundColor: selectedFile?.type?.includes('pdf') ? '#FEF2F2' : '#EEF2FF',
                  },
                ]}
              >
                <Feather
                  name={selectedFile?.type?.includes('pdf') ? 'file-text' : 'image'}
                  size={24}
                  color={selectedFile?.type?.includes('pdf') ? '#EF4444' : '#4F46E5'}
                />
              </View>
              <View style={{ flex: 1, marginHorizontal: 12 }}>
                <Text style={[s.analyzingFileName, { color: colors.foreground }]} numberOfLines={1}>
                  {selectedFile?.name || 'Processing Document'}
                </Text>
                <Text style={[s.analyzingSubTag, { color: colors.mutedForeground }]}>
                  {displaySubject} X-Ray Matrix · Semantic Scan
                </Text>
              </View>
              {isCompleting ? (
                <Feather name="check-circle" size={22} color="#10B981" />
              ) : (
                <ActivityIndicator size="small" color="#4F46E5" />
              )}
            </View>

            {/* Continuous Progress Bar Track */}
            <View style={[s.progressTrack, { backgroundColor: colors.border }]}>
              <View
                style={[
                  s.progressFill,
                  {
                    width: `${Math.min(100, Math.max(5, simulatedProgress))}%`,
                    backgroundColor: isCompleting ? '#10B981' : '#4F46E5',
                  },
                ]}
              />
            </View>

            {/* Percentage & Status Meta Row */}
            <View style={s.progressMetaRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <Text style={[s.progressPercentText, { color: isCompleting ? '#10B981' : colors.foreground }]}>
                  {Math.round(simulatedProgress)}%
                </Text>
                <Text style={[s.progressStatusLabel, { color: colors.mutedForeground, flex: 1 }]} numberOfLines={1}>
                  {isCompleting || simulatedProgress >= 100
                    ? 'Analysis Complete!'
                    : simulatedProgress < 25
                    ? 'Step 1/4: Ingesting & OCR Document...'
                    : simulatedProgress < 52
                    ? 'Step 2/4: AI Concept & Topic Extraction...'
                    : simulatedProgress < 78
                    ? 'Step 3/4: Synthesizing Syllabus Linkages...'
                    : 'Step 4/4: Compiling X-Ray Matrix...'}
                </Text>
              </View>
              {elapsedSeconds > 0 && (
                <Text style={[s.progressElapsedText, { color: colors.mutedForeground }]}>
                  {elapsedSeconds}s
                </Text>
              )}
            </View>
          </View>
        )}

        {/* ─── 2. SELECTED FILE READY TO ANALYZE ─── */}
        {!isUploading && selectedFile && !parsedData && (
          <View style={[s.uploadCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={s.analyzingFileRow}>
              <View
                style={[
                  s.analyzingIconCircle,
                  {
                    backgroundColor: selectedFile.type?.includes('pdf') ? '#FEF2F2' : '#EEF2FF',
                  },
                ]}
              >
                <Feather
                  name={selectedFile.type?.includes('pdf') ? 'file-text' : 'image'}
                  size={24}
                  color={selectedFile.type?.includes('pdf') ? '#EF4444' : '#4F46E5'}
                />
              </View>
              <View style={{ flex: 1, marginHorizontal: 12 }}>
                <Text style={[s.analyzingFileName, { color: colors.foreground }]} numberOfLines={1}>
                  {selectedFile.name}
                </Text>
                <Text style={[s.analyzingSubTag, { color: colors.mutedForeground }]}>
                  Ready for {displaySubject} Deep X-Ray
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setSelectedFile(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Feather name="x-circle" size={20} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              style={s.analyzeBtn}
              onPress={() => triggerAnalysis()}
            >
              <LinearGradient
                colors={['#4F46E5', '#3730A3']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.analyzeBtnGradient}
              >
                <View style={s.analyzingRow}>
                  <Feather name="zap" size={18} color="#FFFFFF" />
                  <Text style={s.analyzeBtnText}>Execute Semantic Analysis</Text>
                </View>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              style={{ marginTop: 12, paddingVertical: 4 }}
              onPress={() => setSelectedFile(null)}
            >
              <Text style={{ fontSize: 13, color: colors.mutedForeground, textAlign: 'center' }}>
                Choose a different document
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ─── 3. IDLE DEPLOY SOURCE MATERIAL CARD (Only when no file & not uploading) ─── */}
        {!isUploading && !selectedFile && !parsedData && (
          <View style={[s.uploadCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={s.uploadIconCircle}>
              <Feather name="upload-cloud" size={32} color="#4F46E5" />
            </View>
            <Text style={[s.uploadTitle, { color: colors.foreground }]}>Deploy Source Material</Text>
            <Text style={[s.uploadSubtitle, { color: colors.mutedForeground }]}>
              Scan any textbook page, coaching snippet, or upload a multi-page PDF.
            </Text>

            <View style={s.btnRow}>
              <TouchableOpacity
                activeOpacity={0.75}
                style={[s.pickBtn, { backgroundColor: '#4F46E5' }]}
                onPress={handlePickImage}
              >
                <Feather name="image" size={16} color="#FFFFFF" />
                <Text style={s.pickBtnText}>Camera / Gallery</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                style={[s.pickBtn, { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }]}
                onPress={handlePickDocument}
              >
                <Feather name="file-text" size={16} color={colors.foreground} />
                <Text style={[s.pickBtnText, { color: colors.foreground }]}>PDF Document</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ─── INTERACTIVE DOCUMENT SHEET (75%+ Plain Text Balance) ─── */}
        {parsedData && (
          <View style={s.sheetWrapper}>
            {/* Sheet Control Header */}
            <View style={[s.sheetTopBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={s.sheetLegendRow}>
                <View style={s.legendItem}>
                  <View style={[s.legendDot, { backgroundColor: '#FACC15' }]} />
                  <Text style={s.legendText}>Yellow: Key Insights</Text>
                </View>
                <View style={s.legendItem}>
                  <View style={[s.legendDot, { backgroundColor: '#38BDF8' }]} />
                  <Text style={s.legendText}>Cyan: Statutory Terms</Text>
                </View>
              </View>
            </View>

            {/* Document Canvas Card */}
            <View style={[s.canvasCard, { backgroundColor: '#FFFFFF', borderColor: '#CBD5E1' }]}>
              <View style={s.documentHeader}>
                <View style={s.documentHeaderTopRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={s.documentTitleText}>
                      {parsedData.document_title || 'UPSC Document Analysis'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={handleReset}
                    style={s.sheetCloseBtn}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                    <Feather name="x" size={20} color="#475569" />
                  </TouchableOpacity>
                </View>
                <Text style={s.instructionSubtext}>
                  Tap any yellow sentence for 5-tab UPSC mentorship or cyan terms for dictionary meanings.
                </Text>
              </View>

              <View style={s.contentCanvas}>
                {renderDocumentContent()}
              </View>
            </View>
          </View>
        )}

        {/* History Ledger Section */}
        {history.length > 0 && !parsedData && (
          <View style={s.historySection}>
            <View style={s.historyHeaderRow}>
              <Feather name="clock" size={16} color="#4F46E5" />
              <Text style={[s.historySectionTitle, { color: colors.foreground }]}>
                Past {displaySubject} Scans
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.historyList}
            >
              {history.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.75}
                  onPress={() => {
                    Haptics.selectionAsync();
                    if (item.payload) {
                      setParsedData(item.payload);
                      syncActiveSession(item.payload);
                    }
                  }}
                  style={[s.historyCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={s.historyBadgeRow}>
                    <Text style={s.historyDate}>
                      {item.createdAt ? new Date(item.createdAt.toDate?.() || item.createdAt).toLocaleDateString() : 'Saved'}
                    </Text>
                    <View style={s.historyPill}>
                      <Text style={s.historyPillText}>READY</Text>
                    </View>
                  </View>
                  <Text style={[s.historyTitle, { color: colors.foreground }]} numberOfLines={2}>
                    {item.sentenceExtracted || 'Textbook Extraction'}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </ScrollView>

      {/* ─── 5-TAB SENTENCE X-RAY MODAL (Full Deep Depth Context & Pedagogical Parity) ─── */}
      <Modal
        visible={isSentenceModalOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setIsSentenceModalOpen(false)}
      >
        <SafeAreaView style={[s.modalRoot, { backgroundColor: colors.background }]} edges={['top']}>
          {/* Header */}
          <View style={[s.modalHeader, { borderBottomColor: colors.border, backgroundColor: colors.card }]}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <View style={s.modalTitleBadgeRow}>
                <View style={s.modalPulseDot} />
                <Text style={[s.modalSubjectBadge, { color: colors.foreground }]}>
                  UPSC SENTENCE X-RAY
                </Text>
                {parsedData?.document_title && (
                  <View style={s.docTitlePill}>
                    <Text style={s.docTitlePillText} numberOfLines={1}>
                      📄 {parsedData.document_title}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={[s.modalSubHeaderLabel, { color: colors.mutedForeground }]}>
                Master Mentor Synthesis & Static Linkages
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setIsSentenceModalOpen(false);
                if (parsedData) {syncActiveSession({ ...parsedData, activeSentence: null });}
              }}
              style={[s.modalCloseBtn, { backgroundColor: colors.background }]}
            >
              <Feather name="x" size={20} color={colors.foreground} />
            </TouchableOpacity>
          </View>

          {/* Target Sentence Banner */}
          <View style={s.targetSentenceBanner}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <Feather name="bookmark" size={12} color="#A5B4FC" />
              <Text style={s.targetSentenceLabel}>SELECTED SENTENCE</Text>
            </View>
            <Text style={s.targetSentenceQuote}>
              "{renderCleanTargetSentence(activeSentence?.text || 'Selected Academic Sentence')}"
            </Text>
          </View>

          {/* 5-Tab Bar */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={s.tabScroll}
            contentContainerStyle={s.tabContainer}
          >
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTabChange('DEPTH')}
              style={[s.tabButton, activeSubTab === 'DEPTH' && s.tabButtonActive]}
            >
              <Feather name="layers" size={14} color={activeSubTab === 'DEPTH' ? '#4F46E5' : colors.mutedForeground} />
              <Text style={[s.tabButtonText, activeSubTab === 'DEPTH' ? s.tabButtonTextActive : { color: colors.mutedForeground }]}>
                Context Depth
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTabChange('STATIC')}
              style={[s.tabButton, activeSubTab === 'STATIC' && s.tabButtonActive]}
            >
              <Feather name={getHistoryTabConfig().icon as any} size={14} color={activeSubTab === 'STATIC' ? '#4F46E5' : colors.mutedForeground} />
              <Text style={[s.tabButtonText, activeSubTab === 'STATIC' ? s.tabButtonTextActive : { color: colors.mutedForeground }]}>
                {getHistoryTabConfig().label}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTabChange('PRELIMS')}
              style={[s.tabButton, activeSubTab === 'PRELIMS' && s.tabButtonActive]}
            >
              <Feather name="target" size={14} color={activeSubTab === 'PRELIMS' ? '#4F46E5' : colors.mutedForeground} />
              <Text style={[s.tabButtonText, activeSubTab === 'PRELIMS' ? s.tabButtonTextActive : { color: colors.mutedForeground }]}>
                Prelims MCQs
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTabChange('CURRENT')}
              style={[s.tabButton, activeSubTab === 'CURRENT' && s.tabButtonActive]}
            >
              <Feather name="globe" size={14} color={activeSubTab === 'CURRENT' ? '#4F46E5' : colors.mutedForeground} />
              <Text style={[s.tabButtonText, activeSubTab === 'CURRENT' ? s.tabButtonTextActive : { color: colors.mutedForeground }]}>
                Current Affairs
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTabChange('REFERENCES')}
              style={[s.tabButton, activeSubTab === 'REFERENCES' && s.tabButtonActive]}
            >
              <Feather name="book-open" size={14} color={activeSubTab === 'REFERENCES' ? '#4F46E5' : colors.mutedForeground} />
              <Text style={[s.tabButtonText, activeSubTab === 'REFERENCES' ? s.tabButtonTextActive : { color: colors.mutedForeground }]}>
                References
              </Text>
            </TouchableOpacity>
          </ScrollView>

          {/* Tab Content Body */}
          {(() => {
            const p = activeSentence?.payload || activeSentence || {};
            const deepText = p.deep_dive || p.context_depth || p.content || parsedData?.deep_dive || parsedData?.context_depth;
            const historyText = p.history || parsedData?.history;
            const prelimsText = p.prelims_practice || parsedData?.prelims_practice;
            const currentText = p.current_affairs || parsedData?.current_affairs;
            const refText = (Array.isArray(p.references) ? p.references.map((r: any) => `- ${r}`).join('\n') : p.references) ||
                            (Array.isArray(parsedData?.references) ? parsedData.references.map((r: any) => `- ${r}`).join('\n') : parsedData?.references);

            return (
              <ScrollView
                style={s.modalBody}
                contentContainerStyle={[s.modalBodyContent, { paddingBottom: insets.bottom + 40 }]}
              >
                {/* 1. Context Depth (DEPTH) */}
                {activeSubTab === 'DEPTH' && (
                  <View style={s.tabSection}>
                    <View style={[s.sectionHeaderBanner, { borderBottomColor: '#C7D2FE', backgroundColor: '#EEF2FF' }]}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name="layers" size={14} color="#4338CA" />
                          <Text style={[s.sectionHeaderTitle, { color: '#312E81' }]}>
                            CONTEXTUAL DEPTH & ANALYTICAL BREAKDOWN
                          </Text>
                        </View>
                      </View>
                      <View style={[s.provenanceBadge, { backgroundColor: '#E0E7FF', borderColor: '#C7D2FE' }]}>
                        <Text style={[s.provenanceBadgeText, { color: '#3730A3' }]}>
                          Cross-Source Deep Synthesis
                        </Text>
                      </View>
                    </View>
                    <Markdown style={mdStyles}>
                      {getMarkdownContent(deepText || 'Detailed analytical mentorship breakdown for this concept.')}
                    </Markdown>
                  </View>
                )}

                {/* 2. Static / History Linkages (STATIC) */}
                {activeSubTab === 'STATIC' && (
                  <View style={s.tabSection}>
                    <View style={[s.sectionHeaderBanner, { borderBottomColor: '#FDE68A', backgroundColor: '#FEF3C7' }]}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name={getHistoryTabConfig().icon as any} size={14} color="#B45309" />
                          <Text style={[s.sectionHeaderTitle, { color: '#78350F' }]}>
                            {getHistoryHeaderLabel().toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <View style={[s.provenanceBadge, { backgroundColor: '#FEEBC8', borderColor: '#FDE68A' }]}>
                        <Text style={[s.provenanceBadgeText, { color: '#92400E' }]}>
                          Static Foundations & Authorities
                        </Text>
                      </View>
                    </View>
                    <Markdown style={mdStyles}>
                      {getMarkdownContent(historyText || 'Static syllabus linkages and historical evolution for this topic.')}
                    </Markdown>
                  </View>
                )}

                {/* 3. Statement-Based Prelims MCQs (PRELIMS) */}
                {activeSubTab === 'PRELIMS' && (
                  <View style={s.tabSection}>
                    <View style={[s.sectionHeaderBanner, { borderBottomColor: '#FDE68A', backgroundColor: '#FEF3C7' }]}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name="target" size={14} color="#B45309" />
                          <Text style={[s.sectionHeaderTitle, { color: '#78350F' }]}>
                            EXPECTED PRELIMS MCQ (1 QUESTION)
                          </Text>
                        </View>
                      </View>
                      <View style={[s.provenanceBadge, { backgroundColor: '#FEEBC8', borderColor: '#FDE68A' }]}>
                        <Text style={[s.provenanceBadgeText, { color: '#92400E' }]}>
                          Statement-Based Active Recall
                        </Text>
                      </View>
                    </View>
                    {prelimsMCQs.length > 0 ? (
                      prelimsMCQs.map((mcq, idx) => (
                        <InteractiveMCQCard
                          key={idx}
                          idx={idx}
                          questionText={mcq.questionText}
                          options={mcq.options}
                          answerText={mcq.answerText}
                          explanationText={mcq.explanationText}
                        />
                      ))
                    ) : (
                      <Markdown style={mdStyles}>
                        {getMarkdownContent(prelimsText || 'Prelims practice questions are being calibrated.')}
                      </Markdown>
                    )}
                  </View>
                )}

                {/* 4. Current Affairs & Editorial Linkages (CURRENT) */}
                {activeSubTab === 'CURRENT' && (
                  <View style={s.tabSection}>
                    <View style={[s.sectionHeaderBanner, { borderBottomColor: '#BAE6FD', backgroundColor: '#F0F9FF' }]}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name="globe" size={14} color="#0369A1" />
                          <Text style={[s.sectionHeaderTitle, { color: '#075985' }]}>
                            RECENT CURRENT AFFAIRS & DAILY CA MATCHES
                          </Text>
                        </View>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <View style={[s.provenanceBadge, { backgroundColor: '#E0F2FE', borderColor: '#BAE6FD' }]}>
                          <Text style={[s.provenanceBadgeText, { color: '#0369A1' }]}>
                            📰 Daily News & PIB
                          </Text>
                        </View>
                        <View style={[s.provenanceBadge, { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }]}>
                          <Text style={[s.provenanceBadgeText, { color: '#4338CA' }]}>
                            ✍️ Editorial Blogs
                          </Text>
                        </View>
                      </View>
                    </View>
                    <Markdown style={mdStyles}>
                      {getMarkdownContent(currentText || 'Current affairs developments related to this concept.')}
                    </Markdown>
                  </View>
                )}

                {/* 5. Authoritative References (REFERENCES) */}
                {activeSubTab === 'REFERENCES' && (
                  <View style={s.tabSection}>
                    <View style={[s.sectionHeaderBanner, { borderBottomColor: '#A7F3D0', backgroundColor: '#ECFDF5' }]}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name="file-text" size={14} color="#047857" />
                          <Text style={[s.sectionHeaderTitle, { color: '#065F46' }]}>
                            REFERENCES & EXTERNAL MATERIALS
                          </Text>
                        </View>
                      </View>
                      <View style={[s.provenanceBadge, { backgroundColor: '#D1FAE5', borderColor: '#A7F3D0' }]}>
                        <Text style={[s.provenanceBadgeText, { color: '#065F46' }]}>
                          Authoritative Citations & Reports
                        </Text>
                      </View>
                    </View>
                    <Markdown style={mdStyles}>
                      {getMarkdownContent(refText || 'Official statutory and standard textbook references.')}
                    </Markdown>
                  </View>
                )}
              </ScrollView>
            );
          })()}
        </SafeAreaView>
      </Modal>

      {/* ─── UPSC DICTIONARY CARD MODAL (Blue Statutory Terms - Rule 7) ─── */}
      <Modal
        visible={isWordModalOpen}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setIsWordModalOpen(false)}
      >
        <View style={s.dictOverlay}>
          <View style={[s.dictCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <View style={s.dictHeader}>
              <View style={s.dictBadge}>
                <Feather name="book-open" size={14} color="#0284C7" />
                <Text style={s.dictBadgeText}>UPSC STATUTORY DICTIONARY</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setIsWordModalOpen(false);
                  if (parsedData) {syncActiveSession({ ...parsedData, activeWord: null });}
                }}
                style={s.dictCloseBtn}
              >
                <Feather name="x" size={18} color={colors.foreground} />
              </TouchableOpacity>
            </View>

            <View style={s.dictWordBox}>
              <Text style={s.dictWordTitle}>{activeWord?.word}</Text>
            </View>

            <ScrollView style={s.dictBodyScroll}>
              <Text style={[s.dictMeaningText, { color: colors.foreground }]}>
                {activeWord?.meaning}
              </Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  headerIconContainer: {
    width: 52,
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
  },
  headerIconGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  scannerBadge: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  scannerBadgeText: {
    color: '#4338CA',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  subjectScroll: {
    flexGrow: 0,
    marginBottom: 16,
  },
  subjectContainer: {
    gap: 8,
    paddingVertical: 2,
  },
  subjectPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  subjectPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  uploadCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    marginBottom: 24,
  },
  uploadIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  uploadTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
  },
  uploadSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
    paddingHorizontal: 16,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  pickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
  },
  pickBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  analyzingFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginBottom: 16,
  },
  analyzingIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  analyzingFileName: {
    fontSize: 15,
    fontWeight: '700',
  },
  analyzingSubTag: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 10,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  progressPercentText: {
    fontSize: 15,
    fontWeight: '800',
  },
  progressStatusLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  progressElapsedText: {
    fontSize: 12,
    fontWeight: '600',
  },
  selectedFileBox: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 14,
    gap: 8,
  },
  selectedFileName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  analyzeBtn: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 14,
  },
  analyzeBtnGradient: {
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  analyzingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  analyzeBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  sheetWrapper: {
    marginBottom: 24,
  },
  sheetTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  sheetLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  resetBtnText: {
    color: '#EF4444',
    fontSize: 11,
    fontWeight: '700',
  },
  canvasCard: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  documentHeader: {
    borderBottomWidth: 3,
    borderBottomColor: '#0F172A',
    paddingBottom: 12,
    marginBottom: 16,
  },
  documentHeaderTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  sheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  documentTitleText: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0F172A',
    lineHeight: 26,
  },
  instructionSubtext: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
    fontStyle: 'italic',
  },
  contentCanvas: {
    gap: 12,
  },
  paragraphBlock: {
    marginBottom: 8,
  },
  headingRow: {
    marginTop: 14,
    marginBottom: 8,
  },
  sheetHeading: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 14,
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  sheetHeadingYellow: {
    backgroundColor: '#FEF08A',
    color: '#713F12',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  subheadingRow: {
    marginTop: 12,
    marginBottom: 6,
  },
  sheetSubheading: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E293B',
    letterSpacing: -0.2,
  },
  sheetSubheadingYellow: {
    backgroundColor: '#FEF08A',
    color: '#713F12',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  italicCalloutContainer: {
    marginBottom: 10,
    marginTop: 4,
    paddingLeft: 12,
    borderLeftWidth: 3,
    borderLeftColor: '#94A3B8',
  },
  italicCallout: {
    fontSize: 14,
    fontStyle: 'italic',
    lineHeight: 22,
    color: '#475569',
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
    paddingLeft: 4,
  },
  bulletDot: {
    fontSize: 16,
    lineHeight: 25,
    marginRight: 8,
    color: '#64748B',
    fontWeight: '700',
  },
  bulletContent: {
    flex: 1,
  },
  plainParagraph: {
    fontSize: 15,
    lineHeight: 25,
    fontWeight: '400',
  },
  yellowHighlight: {
    backgroundColor: '#FEF08A',
    borderRadius: 4,
    overflow: 'hidden',
  },
  yellowHighlightText: {
    color: '#713F12',
    fontSize: 15,
    lineHeight: 25,
    fontWeight: '600',
  },
  blueTermHighlight: {
    backgroundColor: '#E0F2FE',
    color: '#0284C7',
    fontWeight: '700',
    textDecorationLine: 'underline',
    borderRadius: 3,
    paddingHorizontal: 2,
  },
  historySection: {
    marginTop: 16,
  },
  historyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  historySectionTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  historyList: {
    gap: 12,
  },
  historyCard: {
    width: 220,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  historyBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  historyDate: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
  },
  historyPill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  historyPillText: {
    color: '#16A34A',
    fontSize: 9,
    fontWeight: '900',
  },
  historyTitle: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  modalRoot: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  modalTitleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  modalPulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#4F46E5',
  },
  modalSubjectBadge: {
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  docTitlePill: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    maxWidth: 160,
  },
  docTitlePillText: {
    color: '#4338CA',
    fontSize: 10,
    fontWeight: '700',
  },
  modalSubHeaderLabel: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: 2,
  },
  modalCloseBtn: {
    padding: 6,
    borderRadius: 20,
  },
  targetSentenceBanner: {
    backgroundColor: '#1E1B4B',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  targetSentenceLabel: {
    color: '#A5B4FC',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  targetSentenceQuote: {
    color: '#EEF2FF',
    fontSize: 13,
    lineHeight: 19,
    fontStyle: 'italic',
    fontWeight: '500',
  },
  tabScroll: {
    flexGrow: 0,
    height: 46,
    maxHeight: 46,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  tabContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
    height: 46,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    paddingHorizontal: 12,
    gap: 6,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabButtonActive: {
    borderBottomColor: '#4F46E5',
  },
  tabButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  tabButtonTextActive: {
    color: '#4F46E5',
    fontWeight: '800',
  },
  modalBody: {
    flex: 1,
  },
  modalBodyContent: {
    padding: 20,
  },
  tabSection: {
    gap: 12,
  },
  sectionHeaderBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderBottomWidth: 1.5,
    marginBottom: 6,
  },
  sectionHeaderTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  provenanceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  provenanceBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  dictOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  dictCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 10,
  },
  dictHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  dictBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    gap: 6,
  },
  dictBadgeText: {
    color: '#0284C7',
    fontSize: 10,
    fontWeight: '900',
  },
  dictCloseBtn: {
    padding: 4,
  },
  dictWordBox: {
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 10,
    marginBottom: 12,
  },
  dictWordTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0369A1',
  },
  dictBodyScroll: {
    maxHeight: 250,
  },
  dictMeaningText: {
    fontSize: 15,
    lineHeight: 24,
    fontWeight: '500',
  },
});
