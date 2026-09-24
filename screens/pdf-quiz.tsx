import Feather from 'react-native-vector-icons/Feather';
import DocumentPicker, { types } from 'react-native-document-picker';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = {
  impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'),
  notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'),
  selectionAsync: () => ReactNativeHapticFeedback.trigger('selection'),
};
import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, GradientButton, Pill } from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/contexts/AuthContext';
import { auth, db } from '@/lib/firebase';
import { doc, updateDoc, increment } from 'firebase/firestore';
import { extractQuizChunkedAPI_RN } from '@/lib/api';
import cacheManager from '@/lib/cacheManager';
import safeStorage from '@/lib/safeStorage';
import {
  saveUserTestSeries,
  fetchUserTestSeries,
  deleteUserTestSeries,
  TestSeriesItem,
  formatTestSeriesDate,
  convertSeriesQuestionsToQuizQuestions,
  stripQuestionPrefix,
} from '@/lib/quiz';

const UPSC_TIPS = [
  'Strategy: Link static concepts with dynamic current affairs for GS success.',
  'Did you know? UPSC Prelims tests application, not just memory recall.',
  'Exam Hack: Eliminate two options first — it works 80% of the time.',
  'Consistency: 6 hours of focused study beats 12 hours of passive reading.',
  'Tip: Revise 3× — without revision, retention drops below 20% within a week.',
  'Every wrong answer in practice is one less mistake in the actual exam.',
  'Analytical Insight: Study WHY wrong options are wrong, not just the correct one.',
  'UPSC rewards precision — a single word in the question can flip the answer.',
  'PDF is being chunked and processed in parallel — every page is being scanned.',
  'Questions near the end of the PDF are being extracted too, not just the first page.',
];

export default function PdfQuizScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { addQuiz } = useApp();
  const { profile, user, loading: authLoading } = useAuth();
  const isWeb = Platform.OS === 'web';

  // Navigation tab state: 'upload' | 'library'
  const initialTab = route.params?.tab === 'library' ? 'library' : 'upload';
  const [activeTab, setActiveTab] = useState<'upload' | 'library'>(initialTab);

  useEffect(() => {
    if (route.params?.tab) {
      setActiveTab(route.params.tab);
    }
  }, [route.params?.tab]);

  // Upload State
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [pdfUri, setPdfUri] = useState<string | null>(null);
  const [pdfSize, setPdfSize] = useState<number>(0);
  const [selectedLanguage, setSelectedLanguage] = useState<'English' | 'Hindi'>('English');

  // Resume Session State
  const [hasSavedSession, setHasSavedSession] = useState(false);
  const [savedSessionData, setSavedSessionData] = useState<any>(null);

  // Processing & Telemetry State
  const [processing, setProcessing] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);
  const [quizProgress, setQuizProgress] = useState(0);
  const [quizProgressText, setQuizProgressText] = useState('');
  const tipTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Library & Re-attempt State
  const [testSeriesList, setTestSeriesList] = useState<TestSeriesItem[]>([]);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handledSharedQuizUriRef = useRef<string | null>(null);

  const loadTestSeriesLibrary = useCallback(async (uid: string) => {
    setLoadingSeries(true);
    try {
      const list = await fetchUserTestSeries(uid);
      setTestSeriesList(list);
    } catch (e) {
      console.warn('Failed to load test series library:', e);
    } finally {
      setLoadingSeries(false);
    }
  }, []);

  // Strict Authentication Guard — skip redirect while processing quiz
  useEffect(() => {
    if (!authLoading && !user && !processing) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    }
  }, [user, authLoading, navigation, processing]);

  // Load Library & Saved Session on Mount
  useEffect(() => {
    if (user?.uid) {
      loadTestSeriesLibrary(user.uid);
    }

    const checkSavedSession = async () => {
      try {
        const raw = await safeStorage.getItem('prepAssistActiveQuiz');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
            setHasSavedSession(true);
            setSavedSessionData(parsed);
          }
        }
      } catch (e) {
        console.warn('checkSavedSession error:', e);
      }
    };
    checkSavedSession();
  }, [user?.uid, loadTestSeriesLibrary]);

  // Rotating UPSC Tips Timer
  useEffect(() => {
    if (processing) {
      setTipIndex(0);
      tipTimerRef.current = setInterval(() => {
        setTipIndex((i) => (i + 1) % UPSC_TIPS.length);
      }, 3_500);
    } else {
      if (tipTimerRef.current) {
        clearInterval(tipTimerRef.current);
        tipTimerRef.current = null;
      }
    }
    return () => {
      if (tipTimerRef.current) {
        clearInterval(tipTimerRef.current);
      }
    };
  }, [processing]);

  const pickPdf = async () => {
    try {
      const result = await DocumentPicker.pickSingle({
        type: [types.pdf],
        copyTo: 'cachesDirectory',
      });
      setPdfUri(result.fileCopyUri || result.uri);
      setPdfName(result.name || 'document.pdf');
      setPdfSize(result.size ?? 0);
    } catch (err) {
      if (!DocumentPicker.isCancel(err)) {
        Alert.alert('Error', 'Could not read the PDF. Please try another file.');
      }
    }
  };

  const handleResumeSession = () => {
    if (savedSessionData) {
      navigation.navigate('QuizSession', {
        resumedSession: savedSessionData,
        testSeriesId: savedSessionData.testSeriesId,
      });
    }
  };

  // Re-attempt handler: completely FREE with zero credit deduction
  const handleReattempt = useCallback((series: TestSeriesItem) => {
    if (!series.questions || series.questions.length === 0) {
      Alert.alert('Empty Test Series', 'This test series does not contain valid questions stored.');
      return;
    }

    const formattedQuestions = convertSeriesQuestionsToQuizQuestions(series.questions);

    const quiz = addQuiz({
      topic: series.title,
      title: series.title,
      source: 'pdf',
      testSeriesId: series.id,
      questions: formattedQuestions,
      answers: [],
      score: 0,
      durationSec: 0,
      completed: false,
    });

    Haptics.notificationAsync();

    navigation.navigate('QuizSession', {
      id: quiz.id,
      testSeriesId: series.id,
    } as never);
  }, [addQuiz, navigation]);

  // Delete test series from library
  const handleDeleteSeries = useCallback((seriesId: string, seriesTitle: string) => {
    if (!user?.uid) return;

    Alert.alert(
      'Remove Test Series',
      `Are you sure you want to remove "${seriesTitle}" from your test series library?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setDeletingId(seriesId);
            try {
              await deleteUserTestSeries(user.uid, seriesId);
              setTestSeriesList((prev) => prev.filter((s) => s.id !== seriesId));
              Haptics.impactAsync();
            } catch (err) {
              Alert.alert('Error', 'Failed to remove test series from library.');
            } finally {
              setDeletingId(null);
            }
          },
        },
      ]
    );
  }, [user?.uid]);

  // Primary PDF Extraction Pipeline
  const handleExtract = useCallback(async (uriOverride?: string, nameOverride?: string, sizeOverride?: number) => {
    const activeUri = uriOverride || pdfUri;
    const activeName = nameOverride || pdfName;
    const activeSize = sizeOverride !== undefined ? sizeOverride : pdfSize;
    if (!activeUri) return;

    if (!profile || profile.credits < 5) {
      Alert.alert(
        'Insufficient AI Credits',
        'This operation requires 5 AI Credits. Please upgrade to Pro to continue.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Upgrade', onPress: () => navigation.navigate('Pricing' as never) },
        ]
      );
      return;
    }

    setProcessing(true);
    setQuizProgress(10);
    setQuizProgressText('Checking extraction cache...');
    try {
      const userId = auth.currentUser?.uid;
      if (!userId) throw new Error('Must be logged in.');

      // File-Level Extraction Cache Key
      const fileCacheKey = `pdf_quiz_extract_${activeName || 'doc'}_${activeSize}_${selectedLanguage}`;
      let questions = await cacheManager.get<any[]>(fileCacheKey);

      let rawQuestions: any[] = [];

      // Strict 100-Question Enforcement
      if (questions && questions.length > 100) {
        questions = questions.slice(0, 100);
      }

      if (questions && questions.length === 100) {
        setQuizProgress(100);
        setQuizProgressText('Loaded from instant cache!');
      } else {
        questions = null;
        setQuizProgressText('Analyzing document...');

        const jobId = `quiz_${Date.now()}_${Math.random().toString(36).substring(7)}`;

        const response = await extractQuizChunkedAPI_RN(
          activeUri!,
          activeName || 'upload.pdf',
          selectedLanguage,
          jobId,
          (pct, status) => {
            setQuizProgress(pct);
            setQuizProgressText(status);
          }
        );

        rawQuestions = (response?.results || []).slice(0, 100);
        questions = convertSeriesQuestionsToQuizQuestions(rawQuestions);

        // Store in cache for 7 days if exactly 100 questions
        if (questions && questions.length === 100) {
          await cacheManager.set(fileCacheKey, questions, 7 * 24 * 60 * 60 * 1000);
        }
      }

      if (!questions || !questions.length) {
        Alert.alert(
          'No questions found',
          "The AI couldn't find any MCQs in this PDF. Make sure it contains text-based questions (not a scanned image)."
        );
        return;
      }

      // Auto-save test series to user's Firestore library
      let seriesId: string | undefined;
      try {
        seriesId = await saveUserTestSeries(userId, {
          title: (activeName || 'Test Series').replace(/\.pdf$/i, '').replace(/[-_]/g, ' '),
          fileName: activeName || 'Exam_Paper.pdf',
          fileSize: activeSize || 0,
          fileHash: fileCacheKey,
          language: selectedLanguage,
          totalQuestions: questions.length,
          questions: rawQuestions.length > 0 ? rawQuestions : questions,
        });
        loadTestSeriesLibrary(userId);
      } catch (sErr) {
        console.warn('Failed to auto-save test series to library:', sErr);
      }

      const quiz = addQuiz({
        topic: (activeName || 'PDF Quiz').replace(/\.[^/.]+$/, ''),
        title: (activeName || 'PDF Quiz').replace(/\.[^/.]+$/, ''),
        source: 'pdf',
        testSeriesId: seriesId,
        questions,
        answers: [],
        score: 0,
        durationSec: 0,
        completed: false,
      });

      Haptics.notificationAsync();

      // Deduct credits on initial extraction
      if (auth.currentUser) {
        const userRef = doc(db, 'users', auth.currentUser.uid);
        await updateDoc(userRef, {
          credits: increment(-5),
        });
      }

      navigation.replace('QuizSession', {
        id: quiz.id,
        testSeriesId: seriesId,
      } as never);
    } catch (err: unknown) {
      const msg = err instanceof Error && err.message.length < 300 ? err.message : '';
      Alert.alert(
        'Extraction failed',
        msg || 'Something went wrong. Check your connection and try again.'
      );
    } finally {
      setProcessing(false);
    }
  }, [pdfUri, pdfName, pdfSize, profile, navigation, selectedLanguage, addQuiz, loadTestSeriesLibrary]);

  // Handle Share Intent / Shared Files
  useEffect(() => {
    if (route?.params?.sharedFile) {
      const file = route.params.sharedFile;
      const key = `${file?.uri}_${route?.params?.sharedAt || ''}`;
      if (file?.uri && handledSharedQuizUriRef.current !== key) {
        handledSharedQuizUriRef.current = key;
        navigation.setParams({ sharedFile: undefined, sharedAt: undefined, autoStart: undefined });
        const name = file.name || 'shared_test_series.pdf';
        const isPdf = file.mimeType === 'application/pdf' || name.toLowerCase().endsWith('.pdf');
        if (!isPdf) {
          Alert.alert(
            'PDF Required',
            'Test Series to Quiz only converts UPSC Prelims PDF mock test booklets into interactive practice quizzes. Please select a PDF file.',
            [{ text: 'OK' }]
          );
          return;
        }
        const size = file.size || 0;
        setPdfUri(file.uri);
        setPdfName(name);
        setPdfSize(size);
        setProcessing(true);
        handleExtract(file.uri, name, size);
      }
    }
  }, [route?.params?.sharedFile, route?.params?.sharedAt, navigation, handleExtract]);

  // Filtered series by search query
  const filteredSeries = testSeriesList.filter((s) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    const titleMatch = (s.title || '').toLowerCase().includes(q);
    const fileMatch = (s.fileName || '').toLowerCase().includes(q);
    return titleMatch || fileMatch;
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Header */}
      <View
        style={{
          paddingTop: insets.top + (isWeb ? 67 : 16),
          paddingHorizontal: 20,
          paddingBottom: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <Pressable
          onPress={() => {
            if (!processing) {
              if (navigation?.canGoBack && navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.navigate('Tabs');
              }
            }
          }}
          hitSlop={10}
          style={{
            width: 38,
            height: 38,
            borderRadius: 999,
            backgroundColor: colors.secondary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Feather name="x" size={18} color={colors.foreground} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text
            style={{
              color: colors.foreground,
              fontFamily: 'Inter_800ExtraBold',
              fontSize: 20,
              letterSpacing: -0.5,
            }}
          >
            Test Series to Quiz
          </Text>
          <Text
            style={{
              color: colors.mutedForeground,
              fontFamily: 'Inter_400Regular',
              fontSize: 12,
              marginTop: 1,
            }}
          >
            100 Qs UPSC Mock Exam · Free Instant Re-attempts
          </Text>
        </View>
      </View>

      {/* Tab Switcher: Upload vs My Library */}
      {!processing && (
        <View
          style={{
            flexDirection: 'row',
            paddingHorizontal: 20,
            paddingTop: 14,
            paddingBottom: 4,
            gap: 10,
          }}
        >
          <Pressable
            onPress={() => {
              setActiveTab('upload');
              if (Platform.OS !== 'web') Haptics.selectionAsync();
            }}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              paddingVertical: 10,
              borderRadius: 14,
              borderWidth: 1.5,
              borderColor: activeTab === 'upload' ? colors.primary : colors.border,
              backgroundColor: activeTab === 'upload' ? colors.primary + '15' : colors.card,
            }}
          >
            <Feather
              name="upload-cloud"
              size={15}
              color={activeTab === 'upload' ? colors.primary : colors.mutedForeground}
            />
            <Text
              style={{
                color: activeTab === 'upload' ? colors.primary : colors.foreground,
                fontFamily: activeTab === 'upload' ? 'Inter_700Bold' : 'Inter_500Medium',
                fontSize: 13,
              }}
            >
              Upload New
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setActiveTab('library');
              if (Platform.OS !== 'web') Haptics.selectionAsync();
            }}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              paddingVertical: 10,
              borderRadius: 14,
              borderWidth: 1.5,
              borderColor: activeTab === 'library' ? colors.primary : colors.border,
              backgroundColor: activeTab === 'library' ? colors.primary + '15' : colors.card,
            }}
          >
            <Feather
              name="book-open"
              size={15}
              color={activeTab === 'library' ? colors.primary : colors.mutedForeground}
            />
            <Text
              style={{
                color: activeTab === 'library' ? colors.primary : colors.foreground,
                fontFamily: activeTab === 'library' ? 'Inter_700Bold' : 'Inter_500Medium',
                fontSize: 13,
              }}
            >
              My Test Series
            </Text>
            {testSeriesList.length > 0 && (
              <View
                style={{
                  backgroundColor: activeTab === 'library' ? colors.primary : colors.secondary,
                  paddingHorizontal: 7,
                  paddingVertical: 1.5,
                  borderRadius: 999,
                }}
              >
                <Text
                  style={{
                    color: activeTab === 'library' ? '#fff' : colors.mutedForeground,
                    fontFamily: 'Inter_700Bold',
                    fontSize: 11,
                  }}
                >
                  {testSeriesList.length}
                </Text>
              </View>
            )}
          </Pressable>
        </View>
      )}

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: insets.bottom + 40,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {processing ? (
          /* ── Processing state ── */
          <View style={{ alignItems: 'center', paddingTop: 36, paddingBottom: 32 }}>
            <View
              style={{
                width: 88,
                height: 88,
                borderRadius: 999,
                backgroundColor: colors.primary + '15',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 24,
              }}
            >
              <ActivityIndicator color={colors.primary} size="large" />
            </View>

            <Text
              style={{
                color: colors.foreground,
                fontFamily: 'Inter_800ExtraBold',
                fontSize: 22,
                letterSpacing: -0.5,
                marginBottom: 8,
                textAlign: 'center',
              }}
            >
              Compiling Mock Exam…
            </Text>

            {/* Real progress bar */}
            <View style={{ width: '90%', marginBottom: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                <Text style={{ color: colors.mutedForeground, fontFamily: 'Inter_500Medium', fontSize: 12 }}>
                  {quizProgressText || 'Initialising...'}
                </Text>
                <Text style={{ color: colors.primary, fontFamily: 'Inter_700Bold', fontSize: 12 }}>
                  {quizProgress}%
                </Text>
              </View>
              <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 999, overflow: 'hidden' }}>
                <View
                  style={{
                    height: '100%',
                    width: `${Math.min(100, Math.max(5, quizProgress))}%`,
                    backgroundColor: colors.primary,
                    borderRadius: 999,
                  }}
                />
              </View>
            </View>

            {/* Rotating UPSC tip */}
            <Card style={{ marginTop: 16 }}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    backgroundColor: colors.primary + '15',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginTop: 1,
                  }}
                >
                  <Feather name="zap" size={14} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      color: colors.primary,
                      fontFamily: 'Inter_700Bold',
                      fontSize: 10,
                      letterSpacing: 0.5,
                      textTransform: 'uppercase',
                      marginBottom: 4,
                    }}
                  >
                    UPSC Insight
                  </Text>
                  <Text
                    style={{
                      color: colors.foreground,
                      fontFamily: 'Inter_500Medium',
                      fontSize: 14,
                      lineHeight: 21,
                    }}
                  >
                    {UPSC_TIPS[tipIndex]}
                  </Text>
                </View>
              </View>
            </Card>

            <Text
              style={{
                color: colors.mutedForeground,
                fontFamily: 'Inter_400Regular',
                fontSize: 12,
                marginTop: 20,
                textAlign: 'center',
              }}
            >
              Compiling complete 100-question test series.{'\n'}Saved test series load instantly with zero credit cost.
            </Text>
          </View>
        ) : activeTab === 'upload' ? (
          /* ── TAB 1: Upload state ── */
          <>
            {/* Quick Re-attempt Strip for Recent Test Series */}
            {testSeriesList.length > 0 && (
              <View
                style={{
                  backgroundColor: colors.primary + '0a',
                  borderWidth: 1,
                  borderColor: colors.primary + '25',
                  borderRadius: 20,
                  padding: 16,
                  marginBottom: 20,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 12,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Feather name="rotate-ccw" size={14} color={colors.primary} />
                    <Text
                      style={{
                        color: colors.foreground,
                        fontFamily: 'Inter_700Bold',
                        fontSize: 13,
                        textTransform: 'uppercase',
                        letterSpacing: 0.4,
                      }}
                    >
                      Recent Test Series
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setActiveTab('library')}
                    hitSlop={8}
                  >
                    <Text
                      style={{
                        color: colors.primary,
                        fontFamily: 'Inter_700Bold',
                        fontSize: 12,
                      }}
                    >
                      View All ({testSeriesList.length}) →
                    </Text>
                  </Pressable>
                </View>

                <View style={{ gap: 10 }}>
                  {testSeriesList.slice(0, 2).map((series) => (
                    <View
                      key={series.id}
                      style={{
                        backgroundColor: colors.card,
                        borderWidth: 1,
                        borderColor: colors.border,
                        borderRadius: 16,
                        padding: 12,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            color: colors.foreground,
                            fontFamily: 'Inter_700Bold',
                            fontSize: 13,
                            marginBottom: 2,
                          }}
                          numberOfLines={1}
                        >
                          {series.title}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={{ color: colors.mutedForeground, fontSize: 11, fontFamily: 'Inter_500Medium' }}>
                            {series.totalQuestions || 100} Qs
                          </Text>
                          <Text style={{ color: colors.border }}>•</Text>
                          <Text style={{ color: colors.mutedForeground, fontSize: 11, fontFamily: 'Inter_500Medium' }}>
                            Attempted {series.attemptsCount || 1}x
                          </Text>
                          {series.bestAccuracy !== undefined && series.bestAccuracy > 0 ? (
                            <>
                              <Text style={{ color: colors.border }}>•</Text>
                              <Text
                                style={{
                                  color: series.bestAccuracy >= 60 ? colors.success : colors.primary,
                                  fontSize: 11,
                                  fontFamily: 'Inter_700Bold',
                                }}
                              >
                                {series.bestAccuracy}% Best
                              </Text>
                            </>
                          ) : null}
                        </View>
                      </View>

                      <Pressable
                        onPress={() => handleReattempt(series)}
                        style={({ pressed }) => ({
                          transform: pressed ? [{ scale: 0.97 }] : [],
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          backgroundColor: colors.primary,
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 10,
                        })}
                      >
                        <Feather name="rotate-ccw" size={12} color="#fff" />
                        <Text
                          style={{
                            color: '#fff',
                            fontFamily: 'Inter_700Bold',
                            fontSize: 12,
                          }}
                        >
                          Re-attempt
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Resume Active Session Card */}
            {hasSavedSession && (
              <Pressable
                onPress={handleResumeSession}
                style={({ pressed }) => ({
                  transform: pressed ? [{ scale: 0.99 }] : [],
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: 16,
                  borderRadius: 18,
                  borderWidth: 1.5,
                  borderColor: colors.primary + '50',
                  backgroundColor: colors.primary + '12',
                  marginBottom: 20,
                })}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                  <View
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 12,
                      backgroundColor: colors.primary + '20',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Feather name="activity" size={20} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: colors.foreground,
                        fontFamily: 'Inter_700Bold',
                        fontSize: 15,
                        marginBottom: 2,
                      }}
                    >
                      Resume Active Session
                    </Text>
                    <Text
                      style={{
                        color: colors.mutedForeground,
                        fontFamily: 'Inter_400Regular',
                        fontSize: 12,
                      }}
                      numberOfLines={1}
                    >
                      {savedSessionData?.topic || 'Unfinished Quiz'} · Question {(savedSessionData?.currentIndex || 0) + 1} of {savedSessionData?.questions?.length || 100}
                    </Text>
                  </View>
                </View>
                <Feather name="chevron-right" size={20} color={colors.primary} />
              </Pressable>
            )}

            {/* How it works */}
            <Card style={{ marginBottom: 20 }}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    backgroundColor: colors.primary + '15',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Feather name="cpu" size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      color: colors.foreground,
                      fontFamily: 'Inter_700Bold',
                      fontSize: 14,
                      marginBottom: 5,
                    }}
                  >
                    Full-paper extraction & caching
                  </Text>
                  <Text
                    style={{
                      color: colors.mutedForeground,
                      fontFamily: 'Inter_400Regular',
                      fontSize: 13,
                      lineHeight: 19,
                    }}
                  >
                    Converts test series into an exact 100-question UPSC exam session. Saved test series can be re-attempted indefinitely for free.
                  </Text>
                </View>
              </View>
            </Card>

            {/* PDF picker */}
            <Text
              style={{
                color: colors.mutedForeground,
                fontFamily: 'Inter_600SemiBold',
                fontSize: 11,
                letterSpacing: 0.6,
                marginBottom: 8,
              }}
            >
              PDF DOCUMENT
            </Text>
            <Pressable
              onPress={pickPdf}
              style={({ pressed }) => ({
                transform: pressed ? [{ scale: 0.99 }] : [],
                marginBottom: 20,
              })}
            >
              <View
                style={{
                  borderWidth: 2,
                  borderStyle: 'dashed',
                  borderColor: pdfName ? colors.primary + '60' : colors.border,
                  borderRadius: 20,
                  padding: 28,
                  alignItems: 'center',
                  backgroundColor: pdfName ? colors.primary + '06' : colors.card,
                  gap: 12,
                }}
              >
                <View
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 18,
                    backgroundColor: pdfName ? colors.primary + '15' : colors.secondary,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Feather
                    name={pdfName ? 'file-text' : 'upload-cloud'}
                    size={26}
                    color={pdfName ? colors.primary : colors.mutedForeground}
                  />
                </View>

                {pdfName ? (
                  <>
                    <Text
                      style={{
                        color: colors.foreground,
                        fontFamily: 'Inter_700Bold',
                        fontSize: 15,
                        textAlign: 'center',
                        maxWidth: 260,
                      }}
                      numberOfLines={2}
                    >
                      {pdfName}
                    </Text>
                    <Pill
                      label={`${(pdfSize / 1024).toFixed(0)} KB · Tap to change`}
                      color={colors.primary}
                      background={colors.primary + '12'}
                    />
                  </>
                ) : (
                  <>
                    <Text
                      style={{
                        color: colors.foreground,
                        fontFamily: 'Inter_700Bold',
                        fontSize: 16,
                        textAlign: 'center',
                      }}
                    >
                      Tap to upload PDF
                    </Text>
                    <Text
                      style={{
                        color: colors.mutedForeground,
                        fontFamily: 'Inter_500Medium',
                        fontSize: 13,
                        textAlign: 'center',
                        lineHeight: 18,
                        maxWidth: 260,
                      }}
                    >
                      Test series papers · Question banks · Mock test booklets
                    </Text>
                  </>
                )}
              </View>
            </Pressable>

            {/* Language Selection Toggle */}
            <View style={{ marginBottom: 20 }}>
              <Text
                style={{
                  color: colors.mutedForeground,
                  fontFamily: 'Inter_600SemiBold',
                  fontSize: 11,
                  letterSpacing: 0.6,
                  textTransform: 'uppercase',
                  marginBottom: 8,
                }}
              >
                LANGUAGE VERSION
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {(['English', 'Hindi'] as const).map((lang) => {
                  const isSelected = selectedLanguage === lang;
                  return (
                    <Pressable
                      key={lang}
                      onPress={() => {
                        setSelectedLanguage(lang);
                        if (Platform.OS !== 'web') Haptics.selectionAsync();
                      }}
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        paddingVertical: 12,
                        borderRadius: 14,
                        borderWidth: 1.5,
                        borderColor: isSelected ? colors.primary : colors.border,
                        backgroundColor: isSelected ? colors.primary + '15' : colors.card,
                      }}
                    >
                      <Feather
                        name="globe"
                        size={15}
                        color={isSelected ? colors.primary : colors.mutedForeground}
                      />
                      <Text
                        style={{
                          color: isSelected ? colors.primary : colors.foreground,
                          fontFamily: isSelected ? 'Inter_700Bold' : 'Inter_500Medium',
                          fontSize: 14,
                        }}
                      >
                        {lang}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Tips box */}
            <View
              style={{
                backgroundColor: colors.secondary,
                borderRadius: 16,
                padding: 16,
                gap: 10,
                marginBottom: 24,
              }}
            >
              <Text
                style={{
                  color: colors.mutedForeground,
                  fontFamily: 'Inter_700Bold',
                  fontSize: 11,
                  letterSpacing: 0.5,
                  textTransform: 'uppercase',
                  marginBottom: 2,
                }}
              >
                Tips for best results
              </Text>
              {[
                "Use text-based PDFs — scanned images or camera photos won't work.",
                'Both digital question banks and test series booklets are fully supported.',
                'The system auto-isolates multi-lingual versions using your Language toggle.',
                'Completed extractions are auto-saved to your library for instant, free re-attempts.',
              ].map((tip, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                  <View
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 999,
                      backgroundColor: colors.primary + '20',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginTop: 1,
                    }}
                  >
                    <Text
                      style={{
                        color: colors.primary,
                        fontFamily: 'Inter_700Bold',
                        fontSize: 10,
                      }}
                    >
                      {i + 1}
                    </Text>
                  </View>
                  <Text
                    style={{
                      color: colors.mutedForeground,
                      fontFamily: 'Inter_500Medium',
                      fontSize: 13,
                      flex: 1,
                      lineHeight: 19,
                    }}
                  >
                    {tip}
                  </Text>
                </View>
              ))}
            </View>

            <GradientButton
              label={
                processing
                  ? 'Compiling 100-Question Exam... Please wait'
                  : pdfName
                  ? 'Extract Exact 100-Question Exam'
                  : 'Select a PDF first'
              }
              icon="zap"
              onPress={() => handleExtract()}
              disabled={!pdfName || processing}
              size="lg"
            />
          </>
        ) : (
          /* ── TAB 2: Library state (My Attempted Test Series) ── */
          <View style={{ gap: 16 }}>
            {/* Search Bar */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 16,
                paddingHorizontal: 14,
                paddingVertical: Platform.OS === 'ios' ? 12 : 8,
                gap: 10,
              }}
            >
              <Feather name="search" size={16} color={colors.mutedForeground} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search test series by title or PDF..."
                placeholderTextColor={colors.mutedForeground}
                style={{
                  flex: 1,
                  color: colors.foreground,
                  fontSize: 14,
                  fontFamily: 'Inter_500Medium',
                  padding: 0,
                }}
              />
              {searchQuery ? (
                <Pressable onPress={() => setSearchQuery('')} hitSlop={10}>
                  <Feather name="x" size={16} color={colors.mutedForeground} />
                </Pressable>
              ) : null}
            </View>

            {/* Header / Info Badge */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 4,
              }}
            >
              <Text
                style={{
                  color: colors.mutedForeground,
                  fontFamily: 'Inter_600SemiBold',
                  fontSize: 12,
                }}
              >
                Saved Papers: <Text style={{ color: colors.foreground, fontFamily: 'Inter_700Bold' }}>{testSeriesList.length}</Text>
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: colors.success + '15',
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 8,
                }}
              >
                <Feather name="check-circle" size={12} color={colors.success} />
                <Text
                  style={{
                    color: colors.success,
                    fontFamily: 'Inter_700Bold',
                    fontSize: 11,
                  }}
                >
                  Free Re-attempts
                </Text>
              </View>
            </View>

            {/* List or Loading or Empty State */}
            {loadingSeries ? (
              <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 48 }}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={{ color: colors.mutedForeground, fontSize: 13, marginTop: 10, fontFamily: 'Inter_500Medium' }}>
                  Loading your test series library...
                </Text>
              </View>
            ) : filteredSeries.length === 0 ? (
              <View
                style={{
                  backgroundColor: colors.card,
                  borderWidth: 1.5,
                  borderStyle: 'dashed',
                  borderColor: colors.border,
                  borderRadius: 24,
                  padding: 32,
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <View
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 18,
                    backgroundColor: colors.primary + '15',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Feather name="book-open" size={24} color={colors.primary} />
                </View>
                <Text
                  style={{
                    color: colors.foreground,
                    fontFamily: 'Inter_700Bold',
                    fontSize: 16,
                    textAlign: 'center',
                  }}
                >
                  {searchQuery ? 'No matching test series found' : 'No Attempted Test Series Yet'}
                </Text>
                <Text
                  style={{
                    color: colors.mutedForeground,
                    fontFamily: 'Inter_400Regular',
                    fontSize: 13,
                    textAlign: 'center',
                    lineHeight: 19,
                    maxWidth: 280,
                  }}
                >
                  {searchQuery
                    ? `No test series matched "${searchQuery}". Try searching with a different keyword.`
                    : 'Upload your first UPSC Prelims mock test series PDF to build your library with instant free re-attempts.'}
                </Text>
                <Pressable
                  onPress={() => {
                    setSearchQuery('');
                    setActiveTab('upload');
                  }}
                  style={{
                    marginTop: 8,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: colors.primary,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    borderRadius: 12,
                  }}
                >
                  <Feather name="upload-cloud" size={14} color="#fff" />
                  <Text style={{ color: '#fff', fontFamily: 'Inter_700Bold', fontSize: 13 }}>
                    Upload A Test Series PDF
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={{ gap: 14 }}>
                {filteredSeries.map((series) => {
                  const isDeleting = deletingId === series.id;
                  const acc = series.bestAccuracy || 0;
                  const accColor = acc >= 60 ? colors.success : acc >= 40 ? colors.warning : colors.destructive;

                  return (
                    <View
                      key={series.id}
                      style={{
                        backgroundColor: colors.card,
                        borderWidth: 1,
                        borderColor: colors.border,
                        borderRadius: 20,
                        padding: 16,
                        gap: 12,
                      }}
                    >
                      {/* Top Row: Language, Date & Delete */}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <View
                            style={{
                              backgroundColor: colors.primary + '15',
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: 6,
                            }}
                          >
                            <Text
                              style={{
                                color: colors.primary,
                                fontFamily: 'Inter_700Bold',
                                fontSize: 10,
                                textTransform: 'uppercase',
                              }}
                            >
                              {series.language || 'English'}
                            </Text>
                          </View>
                          <Text style={{ color: colors.mutedForeground, fontSize: 11, fontFamily: 'Inter_500Medium' }}>
                            {formatTestSeriesDate(series.lastAttemptedAt)}
                          </Text>
                        </View>

                        <Pressable
                          onPress={() => handleDeleteSeries(series.id, series.title)}
                          disabled={isDeleting}
                          hitSlop={10}
                          style={{
                            padding: 4,
                          }}
                        >
                          {isDeleting ? (
                            <ActivityIndicator size="small" color={colors.destructive} />
                          ) : (
                            <Feather name="trash-2" size={15} color={colors.mutedForeground} />
                          )}
                        </Pressable>
                      </View>

                      {/* Title & File Name */}
                      <View>
                        <Text
                          style={{
                            color: colors.foreground,
                            fontFamily: 'Inter_700Bold',
                            fontSize: 16,
                            lineHeight: 22,
                            marginBottom: 2,
                          }}
                          numberOfLines={2}
                        >
                          {series.title}
                        </Text>
                        <Text
                          style={{
                            color: colors.mutedForeground,
                            fontFamily: 'Inter_400Regular',
                            fontSize: 12,
                          }}
                          numberOfLines={1}
                        >
                          {series.fileName}
                        </Text>
                      </View>

                      {/* Badges Strip */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            backgroundColor: colors.secondary,
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 10,
                          }}
                        >
                          <Feather name="target" size={12} color={colors.mutedForeground} />
                          <Text style={{ color: colors.foreground, fontFamily: 'Inter_600SemiBold', fontSize: 12 }}>
                            {series.totalQuestions || 100} Qs
                          </Text>
                        </View>

                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            backgroundColor: colors.secondary,
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 10,
                          }}
                        >
                          <Feather name="activity" size={12} color={colors.primary} />
                          <Text style={{ color: colors.foreground, fontFamily: 'Inter_600SemiBold', fontSize: 12 }}>
                            Attempted {series.attemptsCount || 1}x
                          </Text>
                        </View>

                        {acc > 0 ? (
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                              backgroundColor: accColor + '15',
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              borderRadius: 10,
                              borderWidth: 1,
                              borderColor: accColor + '30',
                            }}
                          >
                            <Feather name="award" size={12} color={accColor} />
                            <Text style={{ color: accColor, fontFamily: 'Inter_700Bold', fontSize: 12 }}>
                              {acc}% Best Acc
                            </Text>
                          </View>
                        ) : (
                          <View
                            style={{
                              backgroundColor: colors.secondary,
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              borderRadius: 10,
                            }}
                          >
                            <Text style={{ color: colors.mutedForeground, fontFamily: 'Inter_500Medium', fontSize: 12 }}>
                              Not Graded Yet
                            </Text>
                          </View>
                        )}
                      </View>

                      {/* Primary Re-attempt Action Button */}
                      <Pressable
                        onPress={() => handleReattempt(series)}
                        style={({ pressed }) => ({
                          transform: pressed ? [{ scale: 0.98 }] : [],
                          backgroundColor: colors.primary,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          paddingVertical: 12,
                          borderRadius: 14,
                          marginTop: 4,
                        })}
                      >
                        <Feather name="rotate-ccw" size={14} color="#fff" />
                        <Text
                          style={{
                            color: '#fff',
                            fontFamily: 'Inter_700Bold',
                            fontSize: 14,
                          }}
                        >
                          Re-attempt Quiz (Free)
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
