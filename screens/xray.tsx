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
  TextInput,
  Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Feather from 'react-native-vector-icons/Feather';
import { LinearGradient } from 'react-native-linear-gradient';
import { BlurView } from '@react-native-community/blur';
import DocumentPicker from 'react-native-document-picker';
import { launchImageLibrary } from 'react-native-image-picker';
import Markdown from 'react-native-markdown-display';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';

import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/contexts/AuthContext';
import { auth, db } from '@/lib/firebase';
import { collection, addDoc, serverTimestamp, query, orderBy, onSnapshot, doc, setDoc } from 'firebase/firestore';
import { deductCredit } from '@/lib/credits';
import { xrayProcessFileAPI, xrayQueryAPI } from '@/lib/api';
import { getMarkdownContent, trimIncompleteTrailingSentence } from '@/lib/normalize-content';
import cacheManager from '@/lib/cacheManager';
import { usePipelineProgress } from '@/hooks/usePipelineProgress';
import InteractiveMCQCard, { parseRawPrelimsMCQs } from '@/components/InteractiveMCQCard';

const FONTS = {
  heading: Platform.select({
    ios: 'System',
    android: 'sans-serif-medium',
    default: 'System',
  }),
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


const STOP_WORDS = new Set([
  'quota', 'police', 'reservation', 'guard', 'forest guard', 'mining', 'warden',
  'job', 'jobs', 'loan', 'loans', 'post', 'posts', 'haryana', 'chandigarh', 'panchkula',
  'delhi', 'new delhi', 'punjab', 'mumbai', 'bengaluru', 'kolkata', 'chennai', 'india', 'indian',
  'state', 'states', 'country', 'countries', 'people', 'city', 'cities', 'hospital', 'hospitals',
  'year', 'years', 'month', 'months', 'week', 'weeks', 'day', 'days', 'today', 'yesterday', 'tomorrow',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'during december', 'during january', 'during february', 'during march', 'during april', 'during may', 'during june',
  'during july', 'during august', 'during september', 'during october', 'during november',
  'winter', 'summer', 'monsoon', 'spring', 'autumn', 'season', 'seasons', 'weekend', 'weekends', 'holiday', 'holidays',
  'other places', 'other', 'places', 'properties', 'property', 'rooms', 'room', 'segment', 'segments',
  'industry speak', 'industry', 'speak', 'story', 'staycation story', 'meet', 'seller', 'sellers', 'buyer', 'buyers',
  'client', 'clients', 'footfall', 'footfalls', 'occupancy', 'occupancies', 'growth', 'positioning', 'flourishing',
  'inflow', 're-writing', 'rewriting', 'escapes', 'escape', 'spur-of-the-moment', 'packed', 'strong', 'consistent',
  'especially', 'festive', 'periods', 'period', 'weekday', 'demand', 'improving', 'year-on-year', 'experienced',
  'experiencing', 'annually', 'average', 'dominated', 'peak', 'senior', 'booked', 'living', 'outside', 'locals', 'local',
  'future', 'depends', 'initiatives', 'initiative',
  'party', 'parties', 'time', 'times', 'court', 'courts', 'news', 'event', 'events', 'order', 'orders',
  'case', 'cases', 'report', 'reports', 'source', 'sources', 'flight', 'flights', 'citizen', 'citizens',
  'person', 'persons', 'issue', 'issues', 'service', 'services', 'express', 'express news service',
  'press trust of india', 'pti', 'reuters', 'ani', 'ians', 'afp', 'bloomberg', 'hindu', 'the hindu',
  'indian express', 'times of india', 'hindustan times', 'special correspondent', 'staff reporter',
  'author', 'former', 'private', 'limited', 'printed', 'edition', 'rights', 'reserved', 'published',
  'http', 'https', 'telegram', 'targetgovtjobs', 'which', 'there', 'their', 'these', 'those', 'would',
  'could', 'should', 'government', 'ministry', 'minister', 'modi', 'shah', 'general', 'chief', 'spokesperson',
  'spokesman', 'official', 'officials', 'leader', 'leaders', 'special', 'protocols', 'established',
  'maintain', 'maintains', 'maintaining', 'announced', 'announces', 'announcement', 'decision',
  'decisions', 'meeting', 'meetings', 'policy', 'policies', 'scheme', 'schemes', 'program', 'programs',
  'project', 'projects', 'sector', 'sectors', 'fund', 'funds', 'money', 'rupees', 'crore', 'lakh',
  'percent', 'percentage', 'number', 'numbers', 'total', 'rate', 'rates', 'level', 'levels',
  'high', 'higher', 'highest', 'low', 'lower', 'lowest', 'increase', 'increased', 'increasing',
  'decrease', 'decreased', 'decreasing', 'action', 'actions', 'plan', 'plans',
  'rule', 'rules', 'law', 'laws', 'act', 'acts', 'centre', 'center', 'central', 'national', 'international',
  'public', 'common', 'major', 'minor', 'important', 'significant',
  'department', 'departments', 'infrastructure', 'guidelines', 'compliance', 'mechanisms', 'provisions',
  'governance', 'procurement', 'allocations', 'self-employment', 'doda', 'rajouri', 'the', 'a', 'an',
  'under', 'in', 'of', 'and', 'to', 'from', 'for', 'with', 'by', 'at', 'as', 'on', 'sandr', 'anil', 'sharma',
  'deepak', 'chowdhury', 'ramesh', 'agarwal', 'paul', 'director', 'gm', 'md', 'the sandr',
  'arvind', 'sahay', 'arvind sahay', 'anand', 'kumar', 'singh', 'verma', 'gupta', 'mishra',
  'pandey', 'tiwari', 'joshi', 'rao', 'nair', 'menon', 'iyer', 'pillai', 'krishna', 'suresh', 'mahesh',
  'rajesh', 'naresh', 'ganesh', 'lokesh', 'mukesh', 'dinesh', 'ritesh',
]);

function getSubjectIconName(sub: string): string {
  const s = (sub || '').toLowerCase();
  if (s.includes('polity')) return 'shield';
  if (s.includes('history')) return 'book-open';
  if (s.includes('economy')) return 'trending-up';
  if (s.includes('geography')) return 'globe';
  if (s.includes('environment')) return 'feather';
  if (s.includes('science')) return 'cpu';
  return 'folder';
}

function formatScanDate(raw: any): string {
  if (!raw) return 'Recent';
  try {
    let d: Date | null = null;
    if (typeof raw?.toDate === 'function') {
      d = raw.toDate();
    } else if (typeof raw?.seconds === 'number') {
      d = new Date(raw.seconds * 1000);
    } else if (typeof raw === 'number') {
      d = new Date(raw);
    } else if (typeof raw === 'string') {
      const parsed = Date.parse(raw);
      if (!isNaN(parsed)) d = new Date(parsed);
    }
    if (!d || isNaN(d.getTime())) return 'Recent';

    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    if (isToday) return 'Today';
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return 'Recent';
  }
}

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
  const { user, profile, loading: authLoading } = useAuth();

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
  const activeSentenceRef = useRef<any | null>(null);
  activeSentenceRef.current = activeSentence;
  const [isSentenceModalOpen, setIsSentenceModalOpen] = useState(false);
  const [isSentenceLoading, setIsSentenceLoading] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'DEPTH' | 'STATIC' | 'PRELIMS' | 'CURRENT' | 'REFERENCES'>('DEPTH');

  // Dictionary Modal State
  const [activeWord, setActiveWord] = useState<{ word: string; meaning: string } | null>(null);
  const [isWordModalOpen, setIsWordModalOpen] = useState(false);

  // PDF Page Selection Modal State (Parity with Website)
  const [isPageModalOpen, setIsPageModalOpen] = useState(false);
  const [pageRangeInput, setPageRangeInput] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);
  const [showInsufficientCreditsModal, setShowInsufficientCreditsModal] = useState(false);

  const displaySubject = subject.charAt(0).toUpperCase() + subject.slice(1);

  const validHistory = useMemo(() => {
    return history.filter((item) => {
      const text = (item.sentenceExtracted || '').toLowerCase();
      const sentences = item.payload?.sentences || [];
      return (
        !text.includes('does not contain') &&
        !text.includes('failed') &&
        !text.includes('fallback') &&
        !text.includes('error') &&
        sentences.length > 0
      );
    });
  }, [history]);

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
      activeSentenceRef.current = null;
      setIsSentenceModalOpen(false);
      setIsSentenceLoading(false);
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
          setShowSuccess(true);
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
        setIsSentenceLoading(false);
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

  const triggerAnalysis = useCallback(async (fileOverride?: { uri: string; name: string; type: string }, pagesTarget?: string) => {
    const file = fileOverride || selectedFileRef.current;
    if (!file) {
      Alert.alert('No File Selected', 'Please pick an image or PDF document first.');
      return;
    }

    const currentAuthUser = auth.currentUser;
    if (!currentAuthUser) {
      Alert.alert('Authentication Required', 'Please log in to analyze documents with X-Ray.');
      return;
    }

    if (profile && profile.credits !== undefined && profile.credits < 5) {
      Alert.alert(
        'Insufficient AI Credits',
        'X-Ray Document Analysis requires 5 AI Credits. Please recharge or upgrade to continue.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Get Credits', onPress: () => navigation.navigate('Upgrade') },
        ]
      );
      return;
    }

    // Authoritative Credit Deduction Transaction before processing
    try {
      await deductCredit(currentAuthUser.uid, 5, `X-Ray Reading Analysis (${displaySubject})`);
    } catch (credErr: any) {
      if (credErr.message === 'INSUFFICIENT_CREDITS') {
        setShowInsufficientCreditsModal(true);
        return;
      } else {
        Alert.alert('Credit Ledger Error', credErr?.message || 'Credit deduction failed.');
      }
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
        subject.toLowerCase(),
        pagesTarget
      );

      if (data) {
        triggerProgressSuccess();
        Haptics.notificationAsync();
        // 350ms buffer so user sees 100% completion checkmark
        await new Promise((resolve) => setTimeout(resolve, 350));
        setParsedData(data);
        setShowSuccess(true);
        setTimeout(() => setShowSuccess(false), 6000);
        setIsUploading(false);
        isUploadingRef.current = false;

        // Background sync to Firestore — non-blocking so UI transitions immediately!
        syncActiveSession(data);
        addDoc(collection(db, 'users', currentAuthUser.uid, 'xray_history'), {
          subject: displaySubject,
          sentenceExtracted: data.document_title || file.name,
          payload: data,
          createdAt: serverTimestamp(),
        }).catch((histErr) => console.warn('History save error:', histErr));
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
  }, [subject, displaySubject, triggerProgressSuccess, syncActiveSession, profile, navigation]);

  const handleExecuteClick = useCallback(() => {
    const file = selectedFileRef.current;
    if (!file) {
      Alert.alert('No File Selected', 'Please pick an image or PDF document first.');
      return;
    }
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      setIsPageModalOpen(true);
    } else {
      triggerAnalysis();
    }
  }, [triggerAnalysis]);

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

  // Helper to open Sentence X-Ray Modal with On-Demand RAG Query support
  const handleSentenceClick = async (sentObj: any) => {
    Haptics.selectionAsync();
    setActiveSentence(sentObj);
    activeSentenceRef.current = sentObj;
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

    const p = sentObj?.payload;
    if (!p || (!p.deep_dive && !p.context_depth)) {
      setIsSentenceLoading(true);
      try {
        const allSentences = [...(parsedData?.sentences || [])];
        const sIdx = allSentences.findIndex((s: any) => s.text === sentObj.text);
        let localWindow = '';

        if (sIdx !== -1) {
          const start = Math.max(0, sIdx - 3);
          const end = Math.min(allSentences.length, sIdx + 4);
          localWindow = allSentences.slice(start, end).map((s: any) => s.text).join(' ');
        } else {
          const fullText = parsedData?.extracted_text || parsedData?.plain_text || '';
          const pos = fullText.indexOf(sentObj.text);
          if (pos !== -1) {
            const start = Math.max(0, pos - 400);
            const end = Math.min(fullText.length, pos + sentObj.text.length + 400);
            localWindow = fullText.slice(start, end);
          } else {
            localWindow = sentObj.text;
          }
        }

        const heading = sentObj.section_heading || null;

        const data = await xrayQueryAPI({
          sentence: sentObj.text,
          subject: subject.toLowerCase(),
          local_context: localWindow,
          section_heading: heading,
        });

        if (data) {
          const updatedSent = { ...sentObj, payload: data };
          if (activeSentenceRef.current?.text === sentObj.text) {
            setActiveSentence(updatedSent);
          }
          if (sIdx !== -1) {
            allSentences[sIdx] = updatedSent;
          } else {
            allSentences.push(updatedSent);
          }
          const updatedParsed = { ...parsedData, sentences: [...allSentences] };
          setParsedData(updatedParsed);
          if (activeSentenceRef.current?.text === sentObj.text) {
            syncActiveSession({
              ...updatedParsed,
              activeSentence: updatedSent,
              activeSubTab: 'DEPTH',
              activeWord: null,
            });
          }
        }
      } catch (err) {
        console.warn('On-demand sentence query warning:', err);
      } finally {
        setIsSentenceLoading(false);
      }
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
    setShowSuccess(false);
    setIsUploading(false);
    isUploadingRef.current = false;
    lastHandledFileKeyRef.current = null;
    setActiveSentence(null);
    activeSentenceRef.current = null;
    setIsSentenceModalOpen(false);
    setIsSentenceLoading(false);
    setActiveWord(null);
    setIsWordModalOpen(false);
    setIsPageModalOpen(false);
    setPageRangeInput('');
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
                  is_key_insight: true,
                  payload: (parsedData.sentences?.[yhIdx]?.text === inner ? parsedData.sentences?.[yhIdx]?.payload : null),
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

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      {/* Luminous Ambient White & Blue Refraction Canvas */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient
          colors={['#FFFFFF', '#F0F9FF', '#E0F2FE', '#BAE6FD', '#F0F9FF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.6, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {/* Soft Ambient Blue Refraction Orbs */}
        <View style={{ position: 'absolute', top: -40, right: -30, width: 360, height: 360, borderRadius: 180, backgroundColor: '#38BDF8', opacity: 0.22 }} />
        <View style={{ position: 'absolute', top: 240, left: -50, width: 340, height: 340, borderRadius: 170, backgroundColor: '#60A5FA', opacity: 0.18 }} />
        <View style={{ position: 'absolute', top: 580, right: -40, width: 320, height: 320, borderRadius: 160, backgroundColor: '#38BDF8', opacity: 0.16 }} />
        <View style={{ position: 'absolute', bottom: -40, left: -30, width: 360, height: 360, borderRadius: 180, backgroundColor: '#0284C7', opacity: 0.14 }} />
        <BlurView
          style={StyleSheet.absoluteFill}
          blurType="light"
          blurAmount={Platform.OS === 'ios' ? 30 : 20}
          reducedTransparencyFallbackColor="#FFFFFF"
        />
      </View>

      <SafeAreaView
        style={s.root}
        edges={['top']}
        {...edgeSwipeResponder.panHandlers}
      >
        <ScrollView
          style={s.scroll}
          contentContainerStyle={[s.scrollContent, { paddingBottom: insets.bottom + 40 }]}
          showsVerticalScrollIndicator={false}
        >
          {/* Top Navigation Row: Frosted Circular Back Button & Pill Badge */}
          <View style={s.topNavRow}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={s.backBtn}
              hitSlop={8}
              activeOpacity={0.8}
            >
              <Feather name="arrow-left" size={20} color="#0F172A" />
            </TouchableOpacity>
            <View style={s.topStatusBadge}>
              <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(224, 242, 254, 0.70)']}
                style={StyleSheet.absoluteFill}
              />
              <Feather name="cpu" size={12} color="#0284C7" />
              <Text style={s.topStatusText}>AI NEURAL X-RAY</Text>
              <View style={s.pulseDot} />
            </View>
          </View>

          {/* Hero Block */}
          <View style={s.heroBlock}>
            <Text style={s.heroTitle}>
              {displaySubject} X-Ray
            </Text>
            <Text style={s.heroSubtitle}>
              Syllabus mapping, Prelims MCQs & statutory lexicon
            </Text>
          </View>

          {/* Subject Selector Pills with Icons */}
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
                  activeOpacity={0.75}
                  onPress={() => {
                    setSubject(sub);
                    Haptics.selectionAsync();
                  }}
                  style={[
                    s.subjectPill,
                    active && s.subjectPillActive,
                  ]}
                >
                  <BlurView
                    style={StyleSheet.absoluteFill}
                    blurType="light"
                    blurAmount={Platform.OS === 'ios' ? 25 : 20}
                    reducedTransparencyFallbackColor="#FFFFFF"
                  />
                  {active ? (
                    <>
                      <LinearGradient
                        colors={['rgba(2, 132, 199, 0.90)', 'rgba(3, 105, 161, 0.95)']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 0.3, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      <LinearGradient
                        colors={['rgba(255, 255, 255, 0.70)', 'rgba(255, 255, 255, 0.15)']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={s.pillSpecularSheen}
                      />
                    </>
                  ) : (
                    <>
                      <LinearGradient
                        colors={['rgba(255, 255, 255, 0.88)', 'rgba(240, 249, 255, 0.55)']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 0.3, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      <LinearGradient
                        colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={s.pillSpecularSheen}
                      />
                    </>
                  )}
                  <Text
                    style={[
                      s.subjectPillText,
                      active ? s.subjectPillTextActive : s.subjectPillTextInactive,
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
            <View style={s.uploadCard}>
              <BlurView
                style={StyleSheet.absoluteFill}
                blurType="light"
                blurAmount={20}
                reducedTransparencyFallbackColor="#FFFFFF"
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.88)', 'rgba(240, 249, 255, 0.65)', 'rgba(224, 242, 254, 0.25)']}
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

              <View style={s.analyzingFileRow}>
                {/* Floating Outline Icon: NO background, NO border */}
                <View style={s.floatingIcon}>
                  <Feather
                    name={selectedFile?.type?.includes('pdf') ? 'file-text' : 'image'}
                    size={24}
                    color="#0284C7"
                  />
                </View>
                <View style={{ flex: 1, marginHorizontal: 12 }}>
                  <Text style={s.analyzingFileName} numberOfLines={1}>
                    {selectedFile?.name || 'Processing Document'}
                  </Text>
                  <Text style={s.analyzingSubTag}>
                    {displaySubject} X-Ray Matrix · Semantic Scan
                  </Text>
                </View>
                {isCompleting ? (
                  <Feather name="check-circle" size={22} color="#059669" />
                ) : (
                  <ActivityIndicator size="small" color="#0284C7" />
                )}
              </View>

              {/* Continuous Progress Bar Track */}
              <View style={s.progressTrack}>
                <LinearGradient
                  colors={['#38BDF8', '#0284C7']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[
                    s.progressFill,
                    {
                      width: `${Math.min(100, Math.max(5, simulatedProgress))}%`,
                    },
                  ]}
                />
              </View>

              {/* Percentage & Status Meta Row */}
              <View style={s.progressMetaRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <Text style={[s.progressPercentText, { color: isCompleting ? '#059669' : '#0F172A' }]}>
                    {Math.round(simulatedProgress)}%
                  </Text>
                  <Text style={s.progressStatusLabel} numberOfLines={1}>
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
                  <Text style={s.progressElapsedText}>
                    {elapsedSeconds}s
                  </Text>
                )}
              </View>
            </View>
          )}

          {/* ─── 2. SELECTED FILE READY TO ANALYZE ─── */}
          {!isUploading && selectedFile && !parsedData && (
            <View style={s.uploadCard}>
              <BlurView
                style={StyleSheet.absoluteFill}
                blurType="light"
                blurAmount={20}
                reducedTransparencyFallbackColor="#FFFFFF"
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.88)', 'rgba(240, 249, 255, 0.65)', 'rgba(224, 242, 254, 0.25)']}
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

              <View style={s.analyzingFileRow}>
                {/* Floating Outline Icon: NO background, NO border */}
                <View style={s.floatingIcon}>
                  <Feather
                    name={selectedFile.type?.includes('pdf') ? 'file-text' : 'image'}
                    size={24}
                    color="#0284C7"
                  />
                </View>
                <View style={{ flex: 1, marginHorizontal: 12 }}>
                  <Text style={s.analyzingFileName} numberOfLines={1}>
                    {selectedFile.name}
                  </Text>
                  <Text style={s.analyzingSubTag}>
                    Ready for {displaySubject} Deep X-Ray
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setSelectedFile(null)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Feather name="x-circle" size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              {/* Target Image Preview Window */}
              {(selectedFile.type?.includes('image') || selectedFile.name?.match(/\.(jpg|jpeg|png)$/i)) && selectedFile.uri ? (
                <View style={s.stagedImageWrap}>
                  <View style={s.targetIsolatedBadge}>
                    <Feather name="crosshair" size={11} color="#0284C7" />
                    <Text style={s.targetIsolatedText}>Target Isolated</Text>
                  </View>
                  <Image source={{ uri: selectedFile.uri }} style={s.stagedImagePreview} resizeMode="contain" />
                </View>
              ) : null}

              <TouchableOpacity
                activeOpacity={0.85}
                style={s.analyzeBtn}
                onPress={handleExecuteClick}
              >
                <BlurView
                  style={StyleSheet.absoluteFill}
                  blurType="light"
                  blurAmount={Platform.OS === 'ios' ? 25 : 20}
                  reducedTransparencyFallbackColor="#0284C7"
                />
                <LinearGradient
                  colors={['rgba(2, 132, 199, 0.90)', 'rgba(3, 105, 161, 0.95)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0.3, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.35)', 'rgba(255, 255, 255, 0.08)', 'transparent']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0.8, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0.15)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.btnSpecularSheen}
                />
                <View style={s.analyzingRow}>
                  <Feather name="zap" size={18} color="#FFFFFF" />
                  <Text style={s.analyzeBtnText}>Execute Semantic Analysis</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.7}
                style={{ marginTop: 12, paddingVertical: 4 }}
                onPress={() => setSelectedFile(null)}
              >
                <Text style={{ fontSize: 13, color: '#64748B', textAlign: 'center' }}>
                  Choose a different document
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ─── 3. IDLE DEEP VISION APERTURE STUDIO ─── */}
          {!isUploading && !selectedFile && !parsedData && (
            <View style={s.uploadCard}>
              <BlurView
                style={StyleSheet.absoluteFill}
                blurType="light"
                blurAmount={Platform.OS === 'ios' ? 28 : 20}
                reducedTransparencyFallbackColor="#FFFFFF"
              />
              <LinearGradient
                colors={[
                  'rgba(255, 255, 255, 0.96)',
                  'rgba(240, 249, 255, 0.82)',
                  'rgba(224, 242, 254, 0.45)',
                  'rgba(186, 230, 253, 0.35)',
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0.3, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              {/* Specular Diagonal Sheen */}
              <LinearGradient
                colors={[
                  'rgba(255, 255, 255, 0.70)',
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
                colors={['rgba(255, 255, 255, 0.98)', 'rgba(255, 255, 255, 0.25)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
              />

              {/* Top Studio Eyebrow */}
              <Text style={s.studioHeaderPillText}>DEEP VISION OCR • {displaySubject.toUpperCase()}</Text>

              {/* Studio Title & Subtitle */}
              <Text style={s.uploadTitle}>Scan Study Material</Text>
              <Text style={s.uploadSubtitle}>
                Snap any textbook page, coaching handout, or multi-page PDF to extract instant syllabus linkages & MCQs.
              </Text>

              {/* Bento Action Cards Row */}
              <View style={s.bentoScanRow}>
                {/* 1. Camera / Photo OCR Bento Card (Primary Azure) */}
                <TouchableOpacity
                  activeOpacity={0.88}
                  style={s.scanBentoCard}
                  onPress={handlePickImage}
                >
                  <BlurView
                    style={StyleSheet.absoluteFill}
                    blurType="light"
                    blurAmount={Platform.OS === 'ios' ? 24 : 16}
                    reducedTransparencyFallbackColor="#FFFFFF"
                  />
                  <LinearGradient
                    colors={[
                      'rgba(255, 255, 255, 0.95)',
                      'rgba(240, 249, 255, 0.88)',
                      'rgba(224, 242, 254, 0.75)',
                      'rgba(186, 230, 253, 0.65)',
                    ]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 0.3, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <LinearGradient
                    colors={[
                      'rgba(255, 255, 255, 0.70)',
                      'rgba(255, 255, 255, 0.15)',
                      'transparent',
                    ]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 0.85, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <LinearGradient
                    colors={['rgba(255, 255, 255, 0.98)', 'rgba(255, 255, 255, 0.25)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                  />

                  <View style={s.bentoCardTop}>
                    <View style={s.bentoIconCapsulePrimary}>
                      <LinearGradient
                        colors={['#0284C7', '#0369A1']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      <Feather name="camera" size={14} color="#FFFFFF" />
                    </View>
                    <View style={s.bentoTitleWrap}>
                      <Text style={s.bentoCardTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                        Snap Page
                      </Text>
                    </View>
                  </View>

                  <Text style={s.bentoCardSub}>Camera or gallery book capture</Text>

                  <View style={s.bentoCardFooter}>
                    <Text style={s.bentoCardHintPrimary}>Instant OCR</Text>
                    <View style={s.bentoArrowWrapPrimary}>
                      <Feather name="arrow-up-right" size={13} color="#0284C7" />
                    </View>
                  </View>
                </TouchableOpacity>

                {/* 2. PDF Document Bento Card (Secondary Frosted Crystal) */}
                <TouchableOpacity
                  activeOpacity={0.88}
                  style={s.scanBentoCard}
                  onPress={handlePickDocument}
                >
                  <BlurView
                    style={StyleSheet.absoluteFill}
                    blurType="light"
                    blurAmount={Platform.OS === 'ios' ? 24 : 16}
                    reducedTransparencyFallbackColor="#FFFFFF"
                  />
                  <LinearGradient
                    colors={[
                      'rgba(255, 255, 255, 0.95)',
                      'rgba(248, 250, 252, 0.90)',
                      'rgba(241, 245, 249, 0.80)',
                      'rgba(224, 231, 255, 0.50)',
                    ]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 0.3, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <LinearGradient
                    colors={[
                      'rgba(255, 255, 255, 0.70)',
                      'rgba(255, 255, 255, 0.15)',
                      'transparent',
                    ]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 0.85, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <LinearGradient
                    colors={['rgba(255, 255, 255, 0.98)', 'rgba(255, 255, 255, 0.25)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                  />

                  <View style={s.bentoCardTop}>
                    <View style={s.bentoIconCapsuleSecondary}>
                      <LinearGradient
                        colors={['#4F39F6', '#6366F1']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      <Feather name="file-text" size={14} color="#FFFFFF" />
                    </View>
                    <View style={s.bentoTitleWrap}>
                      <Text style={s.bentoCardTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                        PDF Document
                      </Text>
                    </View>
                  </View>

                  <Text style={s.bentoCardSub}>Coaching notes, digests & reports</Text>

                  <View style={s.bentoCardFooter}>
                    <Text style={s.bentoCardHintSecondary}>Multi-page split</Text>
                    <View style={s.bentoArrowWrapSecondary}>
                      <Feather name="arrow-up-right" size={13} color="#4F39F6" />
                    </View>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Value Feature Capabilities Strip */}
              <View style={s.valuePropsStrip}>
                <View style={s.valuePropItem}>
                  <View style={s.valuePropDot} />
                  <Text style={s.valuePropText}>Syllabus Map</Text>
                </View>
                <View style={s.valuePropDivider} />
                <View style={s.valuePropItem}>
                  <View style={s.valuePropDot} />
                  <Text style={s.valuePropText}>Statutory Lexicon</Text>
                </View>
                <View style={s.valuePropDivider} />
                <View style={s.valuePropItem}>
                  <View style={s.valuePropDot} />
                  <Text style={s.valuePropText}>Prelims MCQs</Text>
                </View>
              </View>
            </View>
          )}

          {/* ─── EXTRACTION COMPLETE SUCCESS BANNER ─── */}
          {showSuccess && (
            <View style={s.successBanner}>
              <Feather name="check-circle" size={20} color="#059669" style={{ marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <Text style={s.successBannerTitle}>✅ Extraction Complete — Your X-Ray Analysis is Ready!</Text>
                <Text style={s.successBannerSub}>
                  Scroll down to see the highlighted text sheet. Tap any <Text style={{ backgroundColor: 'rgba(254, 240, 138, 0.65)', color: '#713F12', fontWeight: '700' }}>yellow sentence</Text> for UPSC analysis or any <Text style={{ color: '#0284C7', textDecorationLine: 'underline', fontWeight: '700' }}>blue word</Text> for its meaning.
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowSuccess(false)} hitSlop={8}>
                <Feather name="x" size={16} color="#059669" />
              </TouchableOpacity>
            </View>
          )}

          {/* ─── INTERACTIVE DOCUMENT SHEET (75%+ Plain Text Balance) ─── */}
          {parsedData && (
            <View style={s.sheetWrapper}>
              {/* Sheet Control Header */}
              <View style={s.sheetTopBar}>
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.85)', 'rgba(240, 249, 255, 0.65)']}
                  style={StyleSheet.absoluteFill}
                />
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
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={handleReset}
                  style={s.resetBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={s.resetBtnText}>Reset</Text>
                </TouchableOpacity>
              </View>

              {/* Document Canvas Card */}
              <View style={s.canvasCard}>
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.90)', 'rgba(240, 249, 255, 0.70)', 'rgba(224, 242, 254, 0.30)']}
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
                      <Feather name="x" size={18} color="#0F172A" />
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

          {/* ─── 4. RECENT SUBJECT SCANS CAROUSEL ─── */}
          {/* ─── 4A. RECENT SUBJECT SCANS CAROUSEL (When scans exist) ─── */}
          {validHistory.length > 0 && !parsedData && (
            <View style={s.historySection}>
              <View style={s.historyHeaderRow}>
                <View>
                  <Text style={s.historySectionTitle}>Recent {displaySubject} Scans</Text>
                  <Text style={s.historySectionSub}>Pick up previous analysis sessions</Text>
                </View>
                <View style={s.historyCountPill}>
                  <Text style={s.historyCountPillText}>{validHistory.length} saved</Text>
                </View>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.historyList}
              >
                {validHistory
                  .slice(0, 8)
                  .map((item) => {
                    const insightsCount =
                      item.payload?.yellow_highlights?.length ||
                      item.payload?.sentences?.filter((st: any) => st.is_key_insight)?.length ||
                      0;
                    const termsCount = item.payload?.dictionary?.length || 0;
                    const scanDateLabel = formatScanDate(item.createdAt);
                    const cardSub = item.subject || displaySubject;
                    const cardSubIcon = getSubjectIconName(cardSub);

                    return (
                      <TouchableOpacity
                        key={item.id}
                        activeOpacity={0.82}
                        onPress={() => {
                          Haptics.selectionAsync();
                          if (item.payload) {
                            setParsedData(item.payload);
                            setShowSuccess(true);
                            syncActiveSession(item.payload);
                          }
                        }}
                        style={s.historyCard}
                      >
                        <BlurView
                          style={StyleSheet.absoluteFill}
                          blurType="light"
                          blurAmount={Platform.OS === 'ios' ? 24 : 16}
                          reducedTransparencyFallbackColor="#FFFFFF"
                        />
                        <LinearGradient
                          colors={[
                            'rgba(255, 255, 255, 0.95)',
                            'rgba(240, 249, 255, 0.85)',
                            'rgba(224, 242, 254, 0.70)',
                            'rgba(147, 197, 253, 0.65)',
                          ]}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 0.3, y: 1 }}
                          style={StyleSheet.absoluteFill}
                        />
                        <LinearGradient
                          colors={[
                            'rgba(255, 255, 255, 0.65)',
                            'rgba(255, 255, 255, 0.15)',
                            'transparent',
                          ]}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 0.85, y: 1 }}
                          style={StyleSheet.absoluteFill}
                        />
                        <LinearGradient
                          colors={['rgba(255, 255, 255, 0.98)', 'rgba(255, 255, 255, 0.25)']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                        />

                        {/* Top Metadata Row */}
                        <View style={s.historyBadgeRow}>
                          <View style={s.historySubjectBadge}>
                            <Feather name={cardSubIcon as any} size={11} color="#0284C7" />
                            <Text style={s.historySubjectText}>{cardSub}</Text>
                          </View>
                          <View style={s.historyDatePill}>
                            <View style={s.historyDateDot} />
                            <Text style={s.historyDateText}>{scanDateLabel}</Text>
                          </View>
                        </View>

                        {/* Scan Title / Excerpt */}
                        <Text style={s.historyTitle} numberOfLines={2}>
                          {item.sentenceExtracted || 'Textbook Extraction'}
                        </Text>

                        {/* Metrics Tags Row */}
                        <View style={s.historyMetricsRow}>
                          <View style={s.historyMetricPillYellow}>
                            <Text style={s.historyMetricTextYellow}>
                              ⚡ {insightsCount} Insights
                            </Text>
                          </View>
                          <View style={s.historyMetricPillBlue}>
                            <Text style={s.historyMetricTextBlue}>
                              📖 {termsCount} Terms
                            </Text>
                          </View>
                        </View>

                        {/* Card Footer with Glass Arrow */}
                        <View style={s.historyCardFooter}>
                          <Text style={s.historyTapPrompt}>Review X-Ray</Text>
                          <View style={s.historyArrowWrap}>
                            <Feather name="arrow-right" size={13} color="#0284C7" />
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
              </ScrollView>
            </View>
          )}

          {/* ─── 4B. HOW IT WORKS / CAPABILITIES PREVIEW (When no past scans yet) ─── */}
          {validHistory.length === 0 && !parsedData && (
            <View style={s.capabilitiesCard}>
              <BlurView
                style={StyleSheet.absoluteFill}
                blurType="light"
                blurAmount={Platform.OS === 'ios' ? 24 : 16}
                reducedTransparencyFallbackColor="#FFFFFF"
              />
              <LinearGradient
                colors={[
                  'rgba(255, 255, 255, 0.95)',
                  'rgba(240, 249, 255, 0.82)',
                  'rgba(224, 242, 254, 0.50)',
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0.3, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.98)', 'rgba(255, 255, 255, 0.25)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
              />

              <View style={s.capabilitiesHeader}>
                <View style={s.capabilitiesBadge}>
                  <Feather name="zap" size={11} color="#0284C7" />
                  <Text style={s.capabilitiesBadgeText}>HOW IT WORKS</Text>
                </View>
                <Text style={s.capabilitiesTitle}>High-Yield UPSC Extraction</Text>
                <Text style={s.capabilitiesSubtitle}>
                  Upload any page or PDF above. The AI highlights and extracts 3 core pedagogical layers:
                </Text>
              </View>

              <View style={s.capabilitiesGrid}>
                <View style={s.capabilityRow}>
                  <View style={s.capabilityIconAmber}>
                    <Feather name="bookmark" size={15} color="#D97706" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.capabilityRowTitle}>Yellow Sentences • Key Insights</Text>
                    <Text style={s.capabilityRowDesc}>
                      High-yield facts, commissions, committees & Prelims statements with 5-tab analysis.
                    </Text>
                  </View>
                </View>

                <View style={s.capabilityRow}>
                  <View style={s.capabilityIconBlue}>
                    <Feather name="book-open" size={15} color="#0284C7" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.capabilityRowTitle}>Cyan Terms • Legal & Statutory Lexicon</Text>
                    <Text style={s.capabilityRowDesc}>
                      Administrative jargon, constitutional articles & economic formulas with contextual glossary.
                    </Text>
                  </View>
                </View>

                <View style={s.capabilityRow}>
                  <View style={s.capabilityIconGreen}>
                    <Feather name="check-circle" size={15} color="#059669" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.capabilityRowTitle}>Instant Prelims MCQs & Mains Frameworks</Text>
                    <Text style={s.capabilityRowDesc}>
                      Auto-generated test questions directly mapped to UPSC CSE GS syllabus standards.
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          )}
        </ScrollView>

      {/* ─── 5-TAB SENTENCE X-RAY MODAL (Full Deep Depth Context & Pedagogical Parity) ─── */}
      <Modal
        visible={isSentenceModalOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          setIsSentenceModalOpen(false);
          setActiveSentence(null);
          activeSentenceRef.current = null;
          setIsSentenceLoading(false);
          if (parsedData) {syncActiveSession({ ...parsedData, activeSentence: null });}
        }}
      >
        <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
          {/* Luminous Ambient White & Blue Refraction Canvas */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <LinearGradient
              colors={['#FFFFFF', '#F0F9FF', '#E0F2FE', '#BAE6FD', '#F0F9FF']}
              start={{ x: 0, y: 0 }}
              end={{ x: 0.6, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            {/* Soft Ambient Refraction Orbs */}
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

          {/* Frosted Header */}
          <View style={s.modalHeader}>
            <TouchableOpacity
              onPress={() => {
                setIsSentenceModalOpen(false);
                setActiveSentence(null);
                activeSentenceRef.current = null;
                setIsSentenceLoading(false);
                if (parsedData) {syncActiveSession({ ...parsedData, activeSentence: null });}
              }}
              style={s.modalNavBtn}
              hitSlop={8}
              activeOpacity={0.8}
            >
              <Feather name="x" size={19} color="#0F172A" />
            </TouchableOpacity>

            <View style={s.modalSubjectPill}>
              <View style={s.modalSubjectDot} />
              <Text style={s.modalSubjectText}>UPSC SENTENCE X-RAY</Text>
            </View>

            {parsedData?.document_title ? (
              <View style={s.docTitlePill}>
                <Text style={s.docTitlePillText} numberOfLines={1}>
                  {parsedData.document_title}
                </Text>
              </View>
            ) : <View style={{ width: 38 }} />}
          </View>

          {/* Target Sentence Banner */}
          <View style={s.targetSentenceBanner}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(240, 249, 255, 0.90)', 'rgba(224, 242, 254, 0.75)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <Feather name="bookmark" size={12} color="#0284C7" />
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
              <Feather name="layers" size={14} color={activeSubTab === 'DEPTH' ? '#0284C7' : '#64748B'} />
              <Text style={[s.tabButtonText, activeSubTab === 'DEPTH' ? s.tabButtonTextActive : s.tabButtonTextInactive]}>
                Context Depth
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTabChange('STATIC')}
              style={[s.tabButton, activeSubTab === 'STATIC' && s.tabButtonActive]}
            >
              <Feather name={getHistoryTabConfig().icon as any} size={14} color={activeSubTab === 'STATIC' ? '#0284C7' : '#64748B'} />
              <Text style={[s.tabButtonText, activeSubTab === 'STATIC' ? s.tabButtonTextActive : s.tabButtonTextInactive]}>
                {getHistoryTabConfig().label}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTabChange('PRELIMS')}
              style={[s.tabButton, activeSubTab === 'PRELIMS' && s.tabButtonActive]}
            >
              <Feather name="target" size={14} color={activeSubTab === 'PRELIMS' ? '#0284C7' : '#64748B'} />
              <Text style={[s.tabButtonText, activeSubTab === 'PRELIMS' ? s.tabButtonTextActive : s.tabButtonTextInactive]}>
                Prelims MCQs
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTabChange('CURRENT')}
              style={[s.tabButton, activeSubTab === 'CURRENT' && s.tabButtonActive]}
            >
              <Feather name="globe" size={14} color={activeSubTab === 'CURRENT' ? '#0284C7' : '#64748B'} />
              <Text style={[s.tabButtonText, activeSubTab === 'CURRENT' ? s.tabButtonTextActive : s.tabButtonTextInactive]}>
                Current Affairs
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTabChange('REFERENCES')}
              style={[s.tabButton, activeSubTab === 'REFERENCES' && s.tabButtonActive]}
            >
              <Feather name="book-open" size={14} color={activeSubTab === 'REFERENCES' ? '#0284C7' : '#64748B'} />
              <Text style={[s.tabButtonText, activeSubTab === 'REFERENCES' ? s.tabButtonTextActive : s.tabButtonTextInactive]}>
                References
              </Text>
            </TouchableOpacity>
          </ScrollView>

          {/* Tab Content Body: Seamless Luxury Editorial Reading Flow */}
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
                showsVerticalScrollIndicator={false}
              >
                {isSentenceLoading && (
                  <View style={{ padding: 18, backgroundColor: 'rgba(224, 242, 254, 0.75)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(186, 230, 253, 0.85)', marginHorizontal: 16, marginVertical: 12, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color="#0284C7" />
                    <Text style={{ marginTop: 8, fontSize: 13, fontWeight: '700', color: '#0F172A' }}>
                      Synthesizing 5-Layer UPSC RAG Insight...
                    </Text>
                    <Text style={{ marginTop: 4, fontSize: 12, color: '#0284C7' }}>
                      Retrieving standard textbook vectors & Gemini synthesis
                    </Text>
                  </View>
                )}
                {/* 1. Context Depth (DEPTH) */}
                {activeSubTab === 'DEPTH' && (
                  <View style={s.tabSection}>
                    <View style={[s.sectionHeaderBanner, { borderColor: 'rgba(186, 230, 253, 0.85)', backgroundColor: 'rgba(240, 249, 255, 0.80)' }]}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name="layers" size={14} color="#0284C7" />
                          <Text style={[s.sectionHeaderTitle, { color: '#0F172A' }]}>
                            CONTEXTUAL DEPTH & ANALYTICAL BREAKDOWN
                          </Text>
                        </View>
                      </View>
                      <View style={[s.provenanceBadge, { backgroundColor: 'rgba(224, 242, 254, 0.85)', borderColor: 'rgba(186, 230, 253, 0.85)' }]}>
                        <Text style={[s.provenanceBadgeText, { color: '#0284C7' }]}>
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
                    <View style={[s.sectionHeaderBanner, { borderColor: 'rgba(253, 230, 138, 0.80)', backgroundColor: 'rgba(254, 243, 199, 0.70)' }]}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name={getHistoryTabConfig().icon as any} size={14} color="#B45309" />
                          <Text style={[s.sectionHeaderTitle, { color: '#78350F' }]}>
                            {getHistoryHeaderLabel().toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <View style={[s.provenanceBadge, { backgroundColor: 'rgba(254, 243, 199, 0.90)', borderColor: 'rgba(253, 230, 138, 0.90)' }]}>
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
                    <View style={[s.sectionHeaderBanner, { borderColor: 'rgba(253, 230, 138, 0.80)', backgroundColor: 'rgba(254, 243, 199, 0.70)' }]}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name="target" size={14} color="#B45309" />
                          <Text style={[s.sectionHeaderTitle, { color: '#78350F' }]}>
                            EXPECTED PRELIMS MCQ (1 QUESTION)
                          </Text>
                        </View>
                      </View>
                      <View style={[s.provenanceBadge, { backgroundColor: 'rgba(254, 243, 199, 0.90)', borderColor: 'rgba(253, 230, 138, 0.90)' }]}>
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
                    <View style={[s.sectionHeaderBanner, { borderColor: 'rgba(186, 230, 253, 0.85)', backgroundColor: 'rgba(240, 249, 255, 0.80)' }]}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name="globe" size={14} color="#0284C7" />
                          <Text style={[s.sectionHeaderTitle, { color: '#075985' }]}>
                            RECENT CURRENT AFFAIRS & DAILY CA MATCHES
                          </Text>
                        </View>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <View style={[s.provenanceBadge, { backgroundColor: 'rgba(224, 242, 254, 0.85)', borderColor: 'rgba(186, 230, 253, 0.85)' }]}>
                          <Text style={[s.provenanceBadgeText, { color: '#0284C7' }]}>
                            📰 Daily News & PIB
                          </Text>
                        </View>
                        <View style={[s.provenanceBadge, { backgroundColor: 'rgba(240, 249, 255, 0.85)', borderColor: 'rgba(186, 230, 253, 0.80)' }]}>
                          <Text style={[s.provenanceBadgeText, { color: '#0369A1' }]}>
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
                    <View style={[s.sectionHeaderBanner, { borderColor: 'rgba(167, 243, 208, 0.85)', backgroundColor: 'rgba(236, 253, 245, 0.75)' }]}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Feather name="file-text" size={14} color="#059669" />
                          <Text style={[s.sectionHeaderTitle, { color: '#065F46' }]}>
                            REFERENCES & EXTERNAL MATERIALS
                          </Text>
                        </View>
                      </View>
                      <View style={[s.provenanceBadge, { backgroundColor: 'rgba(209, 250, 229, 0.85)', borderColor: 'rgba(167, 243, 208, 0.85)' }]}>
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
        </View>
      </Modal>

      {/* ─── UPSC DICTIONARY CARD MODAL (Blue Statutory Terms - Rule 7) ─── */}
      <Modal
        visible={isWordModalOpen}
        animationType="fade"
        transparent={true}
        onRequestClose={() => {
          setIsWordModalOpen(false);
          setActiveWord(null);
          if (parsedData) {syncActiveSession({ ...parsedData, activeWord: null });}
        }}
      >
        <View style={s.dictOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => {
              Haptics.selectionAsync();
              setIsWordModalOpen(false);
              setActiveWord(null);
              if (parsedData) {syncActiveSession({ ...parsedData, activeWord: null });}
            }}
          />
          <View style={s.dictCard}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.85)']}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
            />
            <View style={s.dictHeader}>
              <View style={s.dictBadge}>
                <Feather name="book-open" size={14} color="#0284C7" />
                <Text style={s.dictBadgeText}>UPSC STATUTORY DICTIONARY</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  setIsWordModalOpen(false);
                  setActiveWord(null);
                  if (parsedData) {syncActiveSession({ ...parsedData, activeWord: null });}
                }}
                style={s.dictCloseBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Feather name="x" size={18} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <View style={s.dictWordBox}>
              <Text style={s.dictWordTitle}>{activeWord?.word}</Text>
            </View>

            <ScrollView
              style={s.dictBodyScroll}
              contentContainerStyle={{ paddingBottom: 6 }}
              showsVerticalScrollIndicator={false}
            >
              <Text style={s.dictMeaningText}>
                {activeWord?.meaning}
              </Text>
            </ScrollView>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.selectionAsync();
                setIsWordModalOpen(false);
                setActiveWord(null);
                if (parsedData) {syncActiveSession({ ...parsedData, activeWord: null });}
              }}
              style={s.dictActionCloseBtn}
            >
              <LinearGradient
                colors={['#0284C7', '#0369A1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.dictActionCloseGradient}
              >
                <Text style={s.dictActionCloseBtnText}>Close Definition</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ─── PDF PAGE SELECTION MODAL (Parity with Website) ─── */}
      <Modal
        visible={isPageModalOpen}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setIsPageModalOpen(false)}
      >
        <TouchableOpacity
          style={s.pageModalOverlay}
          activeOpacity={1}
          onPress={() => setIsPageModalOpen(false)}
        >
          <TouchableOpacity
            style={s.pageModalCard}
            activeOpacity={1}
            onPress={(e) => e.stopPropagation()}
          >
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.85)']}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
            />
            <View style={s.pageModalHeader}>
              <View style={s.floatingIcon}>
                <Feather name="file-text" size={22} color="#0284C7" />
              </View>
              <Text style={s.pageModalTitle}>Specify Pages Target</Text>
            </View>
            <Text style={s.pageModalSubtitle}>
              Enter the exact page numbers you want to extract and analyze with X-Ray. (Leave blank to process the whole document)
            </Text>
            <TextInput
              style={s.pageModalInput}
              value={pageRangeInput}
              onChangeText={setPageRangeInput}
              placeholder="e.g. 5-7, 10, or leave empty"
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={s.pageModalButtonRow}>
              <TouchableOpacity
                style={s.pageModalBtnCancel}
                onPress={() => setIsPageModalOpen(false)}
              >
                <Text style={s.pageModalBtnCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.pageModalBtnProceed}
                onPress={() => {
                  setIsPageModalOpen(false);
                  triggerAnalysis(undefined, pageRangeInput);
                }}
              >
                <LinearGradient
                  colors={['#0284C7', '#0369A1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={s.pageModalProceedGradient}
                >
                  <Text style={s.pageModalBtnProceedText}>Proceed</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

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
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(254, 242, 242, 0.85)']}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
            />
            <View style={s.insufficientHeaderRow}>
              <Feather name="alert-circle" size={20} color="#EF4444" />
              <Text style={s.insufficientTitle}>Insufficient AI Credits</Text>
            </View>
            <Text style={s.insufficientBody}>
              X-Ray Document Analysis requires 5 AI Credits. Your current balance is too low to continue.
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
                <LinearGradient
                  colors={['#0284C7', '#0369A1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={s.insufficientPurchaseGradient}
                >
                  <Text style={s.insufficientPurchaseText}>Purchase Credits</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      </SafeAreaView>
    </View>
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
    padding: 18,
  },
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    marginTop: 4,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  topPillsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scannerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(224, 242, 254, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  scannerBadgeText: {
    color: '#0284C7',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  topStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  topStatusText: {
    color: '#0284C7',
    fontSize: 10.5,
    fontWeight: '800',
    fontFamily: FONTS.ui,
    letterSpacing: 0.5,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#38BDF8',
  },
  heroBlock: {
    marginBottom: 16,
  },
  heroTitle: {
    fontFamily: FONTS.heading,
    fontSize: 28,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  heroSubtitle: {
    fontFamily: FONTS.ui,
    fontSize: 13.5,
    color: '#475569',
    lineHeight: 19,
  },
  subjectScroll: {
    flexGrow: 0,
    marginBottom: 20,
  },
  subjectContainer: {
    gap: 8,
    paddingVertical: 2,
  },
  pillSpecularSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.2,
  },
  subjectPill: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.90)',
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
  },
  subjectPillActive: {
    borderColor: 'rgba(255, 255, 255, 0.45)',
    shadowColor: '#0284C7',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  subjectPillText: {
    fontSize: 13,
    fontWeight: '600',
    fontFamily: FONTS.ui,
  },
  subjectPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  subjectPillTextInactive: {
    color: '#64748B',
  },
  uploadCard: {
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    padding: 20,
    alignItems: 'center',
    marginBottom: 24,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.16,
    shadowRadius: 22,
    elevation: 6,
  },
  studioHeaderPillText: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: FONTS.ui,
    color: '#0284C7',
    letterSpacing: 0.6,
    marginBottom: 6,
    textAlign: 'center',
  },
  floatingUploadIcon: {
    width: 66,
    height: 66,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  uploadIconOuter: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: 'rgba(2, 132, 199, 0.08)',
    borderWidth: 1.2,
    borderColor: 'rgba(56, 189, 248, 0.30)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadIconInner: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  floatingIcon: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadTitle: {
    fontFamily: FONTS.heading,
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  uploadSubtitle: {
    fontFamily: FONTS.ui,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18.5,
    marginBottom: 18,
    paddingHorizontal: 6,
  },
  bentoScanRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginBottom: 16,
  },
  scanBentoCard: {
    flex: 1,
    borderRadius: 22,
    padding: 13,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 4,
    justifyContent: 'space-between',
    minHeight: 136,
    overflow: 'hidden',
    position: 'relative',
  },
  bentoCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 6,
  },
  bentoTitleWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  bentoIconCapsulePrimary: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.20,
    shadowRadius: 4,
    elevation: 2,
  },
  bentoIconCapsuleSecondary: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#4F39F6',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.20,
    shadowRadius: 4,
    elevation: 2,
  },
  bentoCardTitle: {
    fontFamily: FONTS.heading,
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  bentoCardSub: {
    fontFamily: FONTS.ui,
    fontSize: 11,
    color: '#64748B',
    lineHeight: 15,
    marginBottom: 8,
  },
  bentoCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.60)',
    paddingTop: 10,
  },
  bentoCardHintPrimary: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
    fontFamily: FONTS.ui,
  },
  bentoCardHintSecondary: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F39F6',
    fontFamily: FONTS.ui,
  },
  bentoArrowWrapPrimary: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.98)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
  },
  bentoArrowWrapSecondary: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.98)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#4F39F6',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
  },
  valuePropsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    width: '100%',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
  },
  valuePropItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  valuePropDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#0284C7',
  },
  valuePropText: {
    fontSize: 10.5,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#334155',
  },
  valuePropDivider: {
    width: 1,
    height: 10,
    backgroundColor: 'rgba(203, 213, 225, 0.8)',
  },
  capabilitiesCard: {
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    padding: 18,
    marginBottom: 24,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.10,
    shadowRadius: 16,
    elevation: 3,
  },
  capabilitiesHeader: {
    marginBottom: 14,
  },
  capabilitiesBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.98)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 10,
    alignSelf: 'flex-start',
    marginBottom: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
  },
  capabilitiesBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: FONTS.ui,
    color: '#0284C7',
    letterSpacing: 0.4,
  },
  capabilitiesTitle: {
    fontFamily: FONTS.heading,
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  capabilitiesSubtitle: {
    fontFamily: FONTS.ui,
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 17,
  },
  capabilitiesGrid: {
    gap: 10,
  },
  capabilityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 16,
    padding: 12,
  },
  capabilityIconAmber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(254, 243, 199, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.90)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  capabilityIconBlue: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(224, 242, 254, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.90)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  capabilityIconGreen: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(220, 252, 231, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(187, 247, 208, 0.90)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  capabilityRowTitle: {
    fontFamily: FONTS.heading,
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
    letterSpacing: -0.2,
  },
  capabilityRowDesc: {
    fontFamily: FONTS.ui,
    fontSize: 11.5,
    color: '#64748B',
    lineHeight: 16,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  btnSpecularSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
  },
  btnInnerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  primaryBtnIconBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.20)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnIconBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(2, 132, 199, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.70)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickBtnPrimary: {
    flex: 1,
    height: 50,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 4,
  },
  pickBtnTextPrimary: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    letterSpacing: -0.2,
  },
  pickBtnSecondary: {
    flex: 1,
    height: 50,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 2,
  },
  pickBtnTextSecondary: {
    color: '#0F172A',
    fontSize: 13.5,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    letterSpacing: -0.2,
  },
  analyzingFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginBottom: 16,
  },
  analyzingFileName: {
    fontFamily: FONTS.heading,
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  analyzingSubTag: {
    fontSize: 12,
    fontWeight: '500',
    color: '#64748B',
    marginTop: 2,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(186, 230, 253, 0.40)',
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
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
    flex: 1,
  },
  progressElapsedText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  analyzeBtn: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 14,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  analyzeBtnGradient: {
    width: '100%',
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
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    marginBottom: 12,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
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
    paddingHorizontal: 6,
    paddingVertical: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  resetBtnText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
  },
  canvasCard: {
    borderRadius: 24,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.80)',
    padding: 22,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 3,
  },
  documentHeader: {
    borderBottomWidth: 1.5,
    borderBottomColor: 'rgba(186, 230, 253, 0.70)',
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
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.70)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  documentTitleText: {
    fontFamily: FONTS.heading,
    fontSize: 21,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  instructionSubtext: {
    fontFamily: FONTS.ui,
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
    fontFamily: FONTS.heading,
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 14,
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  sheetHeadingYellow: {
    backgroundColor: 'rgba(254, 240, 138, 0.75)',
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
    fontFamily: FONTS.heading,
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    letterSpacing: -0.2,
  },
  sheetSubheadingYellow: {
    backgroundColor: 'rgba(254, 240, 138, 0.75)',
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
    borderLeftColor: '#0284C7',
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
    color: '#0284C7',
    fontWeight: '700',
  },
  bulletContent: {
    flex: 1,
  },
  plainParagraph: {
    color: '#334155',
    fontSize: 15.5,
    lineHeight: 25,
    fontWeight: '400',
  },
  yellowHighlight: {
    backgroundColor: 'rgba(254, 240, 138, 0.65)',
    borderRadius: 4,
    paddingHorizontal: 2,
    overflow: 'hidden',
  },
  yellowHighlightText: {
    color: '#713F12',
    fontSize: 15.5,
    lineHeight: 25,
    fontWeight: '600',
  },
  blueTermHighlight: {
    backgroundColor: 'rgba(224, 242, 254, 0.75)',
    color: '#0284C7',
    fontWeight: '700',
    textDecorationLine: 'underline',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  historySection: {
    marginBottom: 28,
  },
  historyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  historySectionTitle: {
    fontFamily: FONTS.heading,
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  historySectionSub: {
    fontFamily: FONTS.ui,
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  historyCountPill: {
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
  historyCountPillText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#64748B',
  },
  historyList: {
    gap: 12,
    paddingRight: 16,
  },
  historyCard: {
    width: 236,
    borderRadius: 24,
    padding: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 4,
    justifyContent: 'space-between',
    minHeight: 168,
    overflow: 'hidden',
    position: 'relative',
  },
  historyBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  historySubjectBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
  },
  historySubjectText: {
    fontSize: 10.5,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#0284C7',
  },
  historyDatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    paddingHorizontal: 7.5,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
  },
  historyDateDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#10B981',
  },
  historyDateText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    color: '#64748B',
  },
  historyTitle: {
    fontFamily: FONTS.heading,
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 19,
    letterSpacing: -0.2,
    marginBottom: 10,
  },
  historyMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  historyMetricPillYellow: {
    backgroundColor: 'rgba(254, 243, 199, 0.85)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.85)',
  },
  historyMetricTextYellow: {
    fontSize: 10,
    fontWeight: '700',
    color: '#92400E',
    fontFamily: FONTS.ui,
  },
  historyMetricPillBlue: {
    backgroundColor: 'rgba(224, 242, 254, 0.85)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.85)',
  },
  historyMetricTextBlue: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0369A1',
    fontFamily: FONTS.ui,
  },
  historyCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.65)',
    paddingTop: 8,
  },
  historyTapPrompt: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    fontFamily: FONTS.ui,
  },
  historyArrowWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.98)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.10,
    shadowRadius: 4,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(186, 230, 253, 0.50)',
  },
  modalNavBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
  },
  modalSubjectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: 'rgba(224, 242, 254, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.75)',
  },
  modalSubjectDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#0284C7',
  },
  modalSubjectText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  docTitlePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    maxWidth: 160,
  },
  docTitlePillText: {
    color: '#0F172A',
    fontSize: 10.5,
    fontWeight: '700',
  },
  targetSentenceBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.85)',
    borderLeftWidth: 4,
    borderLeftColor: '#0284C7',
    padding: 14,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
  },
  targetSentenceLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.8,
  },
  targetSentenceQuote: {
    fontFamily: FONTS.heading,
    fontSize: 14,
    lineHeight: 21,
    fontStyle: 'italic',
    color: '#0F172A',
    marginTop: 2,
  },
  tabScroll: {
    flexGrow: 0,
    height: 48,
    maxHeight: 48,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(186, 230, 253, 0.60)',
    backgroundColor: 'rgba(255, 255, 255, 0.60)',
    marginTop: 8,
  },
  tabContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
    height: 48,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    paddingHorizontal: 14,
    gap: 6,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabButtonActive: {
    borderBottomColor: '#0284C7',
  },
  tabButtonText: {
    fontSize: 13,
  },
  tabButtonTextActive: {
    color: '#0284C7',
    fontWeight: '800',
  },
  tabButtonTextInactive: {
    color: '#64748B',
    fontWeight: '600',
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
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.2,
    marginBottom: 8,
  },
  sectionHeaderTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  provenanceBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  provenanceBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  dictOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  dictCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.80)',
    padding: 22,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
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
    backgroundColor: 'rgba(224, 242, 254, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 6,
  },
  dictBadgeText: {
    color: '#0284C7',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  dictCloseBtn: {
    padding: 4,
  },
  dictWordBox: {
    borderBottomWidth: 1.5,
    borderBottomColor: 'rgba(186, 230, 253, 0.70)',
    paddingBottom: 10,
    marginBottom: 12,
  },
  dictWordTitle: {
    fontFamily: FONTS.heading,
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
  },
  dictBodyScroll: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 240,
  },
  dictMeaningText: {
    color: '#334155',
    fontSize: 15,
    lineHeight: 24,
    fontWeight: '400',
  },
  dictActionCloseBtn: {
    marginTop: 20,
    width: '100%',
    height: 46,
    borderRadius: 14,
    overflow: 'hidden',
    flexShrink: 0,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  dictActionCloseGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dictActionCloseBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  pageModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  pageModalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 24,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.80)',
    padding: 24,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 10,
  },
  pageModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  pageModalTitle: {
    fontFamily: FONTS.heading,
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
  },
  pageModalSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
    marginBottom: 18,
  },
  pageModalInput: {
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.85)',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 20,
  },
  pageModalButtonRow: {
    flexDirection: 'row',
    gap: 12,
  },
  pageModalBtnCancel: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.80)',
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.70)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageModalBtnCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  pageModalBtnProceed: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  pageModalProceedGradient: {
    width: '100%',
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageModalBtnProceedText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(236, 253, 245, 0.80)',
    borderWidth: 1.2,
    borderColor: 'rgba(167, 243, 208, 0.80)',
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    gap: 12,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  successBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#065F46',
    marginBottom: 3,
  },
  successBannerSub: {
    fontSize: 12,
    fontWeight: '500',
    color: '#047857',
    lineHeight: 17,
  },
  stagedImageWrap: {
    width: '100%',
    height: 220,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    marginTop: 12,
    marginBottom: 6,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  targetIsolatedBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    zIndex: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.80)',
  },
  targetIsolatedText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0284C7',
  },
  stagedImagePreview: {
    width: '100%',
    height: '100%',
  },
  insufficientCreditsOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  insufficientCreditsCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1.2,
    borderColor: 'rgba(254, 202, 202, 0.80)',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 18,
    elevation: 10,
  },
  insufficientHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  insufficientTitle: {
    fontFamily: FONTS.heading,
    fontSize: 18,
    fontWeight: '700',
    color: '#991B1B',
  },
  insufficientBody: {
    fontSize: 13,
    color: '#334155',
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
    paddingVertical: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.80)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.80)',
    borderRadius: 12,
  },
  insufficientDismissText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
  },
  insufficientPurchaseBtn: {
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
  },
  insufficientPurchaseGradient: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  insufficientPurchaseText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
