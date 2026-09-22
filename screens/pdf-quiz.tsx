import Feather from 'react-native-vector-icons/Feather';
import DocumentPicker, { types } from 'react-native-document-picker';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'), notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'), selectionAsync: () => ReactNativeHapticFeedback.trigger('selection') };
import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Text,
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

export function stripQuestionPrefix(text: string): string {
  if (!text) {return '';}
  return text
    .replace(/^(?:Question\s*(?:#|\d+|no\.?)*[:.\s-]*|Q\.?\s*\d+[:.\s-]*|\d+[:.)-]\s*)+/i, '')
    .trim();
}

export default function PdfQuizScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { addQuiz } = useApp();
  const { profile, user, loading: authLoading } = useAuth();
  const isWeb = Platform.OS === 'web';

  const [pdfName, setPdfName] = useState<string | null>(null);
  const [pdfUri, setPdfUri] = useState<string | null>(null);
  const [pdfSize, setPdfSize] = useState<number>(0);
  const route = useRoute<any>();

  const handledSharedQuizUriRef = useRef<string | null>(null);

  // Auth guard is placed below state declarations (line ~110)
  // so processing is in scope.


  const [selectedLanguage, setSelectedLanguage] = useState<'English' | 'Hindi'>('English');
  const [hasSavedSession, setHasSavedSession] = useState(false);
  const [savedSessionData, setSavedSessionData] = useState<any>(null);

  const [processing, setProcessing] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);
  const [quizProgress, setQuizProgress] = useState(0);
  const [quizProgressText, setQuizProgressText] = useState('');
  const tipTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Strict Authentication Guard — skip redirect while processing quiz
  useEffect(() => {
    if (!authLoading && !user && !processing) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    }
  }, [user, authLoading, navigation, processing]);

  useEffect(() => {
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
  }, []);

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
      if (tipTimerRef.current) {clearInterval(tipTimerRef.current);}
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
      });
    }
  };

  const handleExtract = useCallback(async (uriOverride?: string, nameOverride?: string, sizeOverride?: number) => {
    const activeUri = uriOverride || pdfUri;
    const activeName = nameOverride || pdfName;
    const activeSize = sizeOverride !== undefined ? sizeOverride : pdfSize;
    if (!activeUri) {return;}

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
      if (!userId) {throw new Error('Must be logged in.');}

      // File-Level Extraction Cache Key (consistent across picks via name, size and language)
      const fileCacheKey = `pdf_quiz_extract_${activeName || 'doc'}_${activeSize}_${selectedLanguage}`;
      let questions = await cacheManager.get<any[]>(fileCacheKey);

      // Strict 100-Question Enforcement: if cache has > 100, slice; if < 100, discard stale cache and fetch from server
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

        // Call Chunked & Multi-Tier Cached Extractor (hitting /quiz/init-extract server cache)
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

        const rawQuestions = (response?.results || []).slice(0, 100);

        questions = rawQuestions.map((q: any) => {
          const mappedOptions = Array.isArray(q.options)
            ? q.options.map((o: any) => (typeof o === 'object' && o !== null ? (o.text || String(o)) : String(o)))
            : [];

          let correctIndex = 0;
          if (q.correctOptionId) {
            const idx = Array.isArray(q.options)
              ? q.options.findIndex((o: any) => (typeof o === 'object' && o !== null ? o.id === q.correctOptionId : false))
              : -1;
            if (idx !== -1) {
              correctIndex = idx;
            } else if (typeof q.correctOptionId === 'string' && q.correctOptionId.length === 1) {
              const charCode = q.correctOptionId.toUpperCase().charCodeAt(0);
              if (charCode >= 65 && charCode <= 68) {
                correctIndex = charCode - 65;
              }
            }
          } else if (typeof q.correctIndex === 'number') {
            correctIndex = q.correctIndex;
          }

          const rawPrompt = q.questionText || q.prompt || 'Question';

          return {
            id: Math.random().toString(36).substring(7),
            prompt: rawPrompt,
            options: mappedOptions.length === 4 ? mappedOptions : [
              mappedOptions[0] || 'Option A',
              mappedOptions[1] || 'Option B',
              mappedOptions[2] || 'Option C',
              mappedOptions[3] || 'Option D',
            ],
            correctIndex: Math.max(0, Math.min(3, correctIndex)),
            explanation: q.explanation || 'No explanation provided.',
            subject: q.subject || 'General Studies',
            topic: q.topic || 'UPSC Exam',
          };
        });

        // Store extracted questions in cache for 7 days if exactly 100 questions
        if (questions && questions.length === 100) {
          await cacheManager.set(fileCacheKey, questions, 7 * 24 * 60 * 60 * 1000);
        }
      }

      if (!questions || !questions.length) {
        Alert.alert(
          'No questions found',
          "The AI couldn't find any MCQs in this PDF. Make sure it contains text-based questions (not a scanned image).",
        );
        return;
      }

      const quiz = addQuiz({
        topic: (activeName || 'PDF Quiz').replace(/\.[^/.]+$/, ''),
        title: (activeName || 'PDF Quiz').replace(/\.[^/.]+$/, ''),
        source: 'pdf',
        questions,
        answers: [],
        score: 0,
        durationSec: 0,
        completed: false,
      });

      Haptics.notificationAsync();

      if (auth.currentUser) {
        const userRef = doc(db, 'users', auth.currentUser.uid);
        await updateDoc(userRef, {
          credits: increment(-5),
        });
      }

      navigation.replace('QuizSession', { id: quiz.id } as never);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message.length < 300 ? err.message : '';
      Alert.alert(
        'Extraction failed',
        msg || 'Something went wrong. Check your connection and try again.',
      );
    } finally {
      setProcessing(false);
    }
  }, [pdfUri, pdfName, pdfSize, profile, navigation, selectedLanguage, addQuiz]);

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
            PDF Quiz Extractor
          </Text>
          <Text
            style={{
              color: colors.mutedForeground,
              fontFamily: 'Inter_400Regular',
              fontSize: 12,
              marginTop: 1,
            }}
          >
            Multi-tier cache · Exactly 100 Questions
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 20,
          paddingBottom: insets.bottom + 40,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {processing ? (
          /* ── Processing state ── */
          <View style={{ alignItems: 'center', paddingTop: 48, paddingBottom: 32 }}>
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
            <Card>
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
              Compiling complete 100-question test series.{'\n'}Cached files load in under 1 second.
            </Text>
          </View>
        ) : (
          /* ── Upload state ── */
          <>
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
                    Converts test series into an exact 100-question UPSC exam session. PDFs are cached globally so re-attempts load instantly.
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
                    backgroundColor: pdfName
                      ? colors.primary + '15'
                      : colors.secondary,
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
                      Test series papers · Question banks · Previous year papers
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
                        if (Platform.OS !== 'web') {Haptics.selectionAsync();}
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
                "Use text-based PDFs — scanned images or camera photos of papers won\'t work.",
                'Both digital question banks and copy-pasted test series papers work well.',
                'The system auto-isolates multi-lingual versions using your Language toggle.',
                'Answer keys at the end of the PDF are detected and calibrated to exactly 100 MCQs.',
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
              label={processing ? 'Compiling 100-Question Exam... Please wait' : (pdfName ? 'Extract Exact 100-Question Exam' : 'Select a PDF first')}
              icon="zap"
              onPress={() => handleExtract()}
              disabled={!pdfName || processing}
              size="lg"
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}
