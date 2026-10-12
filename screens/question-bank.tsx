import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Modal,
  ScrollView,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from '@react-native-community/blur';
import LinearGradient from 'react-native-linear-gradient';
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  limit,
  startAfter,
  getCountFromServer,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';

const Haptics = {
  impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'),
  notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'),
  selectionAsync: () => ReactNativeHapticFeedback.trigger('selection'),
};

const FONTS = {
  heading: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  title: Platform.select({
    ios: 'System',
    android: 'sans-serif-medium',
    default: 'System',
  }),
  ui: Platform.OS === 'ios' ? 'System' : 'sans-serif',
};

export interface Question {
  id?: string;
  language?: 'English' | 'Hindi';
  question: string;
  keywords?: string[];
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctAnswer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  createdAt?: any;
}

export default function QuestionBankScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const s = useMemo(() => styles(colors), [colors]);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [language, setLanguage] = useState<'English' | 'Hindi'>('English');

  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});
  const [solvedTimestamps, setSolvedTimestamps] = useState<Record<string, number>>({});
  const [showAnalytics, setShowAnalytics] = useState(false);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [lastDocSnapshot, setLastDocSnapshot] = useState<any>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loadingNext, setLoadingNext] = useState(false);
  const [totalQuestionsCount, setTotalQuestionsCount] = useState<number | null>(null);

  const [selectedDateQuestions, setSelectedDateQuestions] = useState<Question[] | null>(null);
  const [loadingHistoryQuestions, setLoadingHistoryQuestions] = useState(false);
  const [_selectedDateStr, setSelectedDateStr] = useState<string | null>(null);

  const handleViewDateQuestions = async (blockTs: number, dateStr: string) => {
    setLoadingHistoryQuestions(true);
    setSelectedDateStr(dateStr);
    try {
      const ids = Object.keys(solvedTimestamps).filter((qid) => {
        const ts = solvedTimestamps[qid];
        const date = new Date(ts);
        date.setHours(0, 0, 0, 0);
        return date.getTime() === blockTs;
      });

      const qList = await Promise.all(
        ids.map(async (id) => {
          const docRef = doc(db, 'question_bank', id);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            return { id: docSnap.id, ...docSnap.data() } as Question;
          }
          return null;
        })
      );

      setSelectedDateQuestions(qList.filter((q) => q !== null) as Question[]);
    } catch (err) {
      console.error('Failed to fetch history questions:', err);
    } finally {
      setLoadingHistoryQuestions(false);
    }
  };

  const fetchInitialQuestions = useCallback(
    async (currentRevealed: Record<string, boolean>) => {
      setLoading(true);
      setCurrentIndex(0);
      try {
        const countQuery = query(
          collection(db, 'question_bank'),
          where('language', '==', language)
        );
        getCountFromServer(countQuery)
          .then((snap) => {
            setTotalQuestionsCount(snap.data().count);
          })
          .catch((err) => console.error('Failed to fetch count:', err));

        let loadedQuestions: Question[] = [];
        let tempLastDocSnapshot: any = null;
        let tempHasMore = true;

        let currentQuery = query(
          collection(db, 'question_bank'),
          where('language', '==', language),
          limit(50)
        );

        while (loadedQuestions.length < 15 && tempHasMore) {
          const querySnapshot = await getDocs(currentQuery);
          const fetched = querySnapshot.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          })) as Question[];

          if (querySnapshot.docs.length > 0) {
            tempLastDocSnapshot = querySnapshot.docs[querySnapshot.docs.length - 1];
          } else {
            tempLastDocSnapshot = null;
          }
          tempHasMore = querySnapshot.docs.length === 50;

          // Filter out solved questions
          const unsolved = fetched.filter((q) => !currentRevealed[q.id!]);
          loadedQuestions = [...loadedQuestions, ...unsolved];

          // If target initialQuestionId was requested, ensure it is at the front
          if (route.params?.initialQuestionId) {
            try {
              const targetDocRef = doc(db, 'question_bank', route.params.initialQuestionId);
              const targetSnap = await getDoc(targetDocRef);
              if (targetSnap.exists()) {
                const targetQ = { id: targetSnap.id, ...targetSnap.data() } as Question;
                loadedQuestions = [targetQ, ...loadedQuestions.filter((q) => q.id !== targetQ.id)];
              }
            } catch (err) {
              console.error('Failed to load target initial question:', err);
            }
          }

          if (tempHasMore && tempLastDocSnapshot) {
            currentQuery = query(
              collection(db, 'question_bank'),
              where('language', '==', language),
              startAfter(tempLastDocSnapshot),
              limit(50)
            );
          } else {
            break;
          }
        }

        setQuestions(loadedQuestions);
        setLastDocSnapshot(tempLastDocSnapshot);
        setHasMore(tempHasMore);
      } catch (err) {
        console.error('Failed to fetch initial questions:', err);
      } finally {
        setLoading(false);
      }
    },
    [language, route.params?.initialQuestionId]
  );

  const fetchNextPage = async () => {
    if (!lastDocSnapshot || loadingNext || !hasMore) {
      return;
    }
    setLoadingNext(true);
    try {
      let loadedQuestions: Question[] = [];
      let tempLastDocSnapshot = lastDocSnapshot;
      let tempHasMore: boolean = hasMore;

      let currentQuery = query(
        collection(db, 'question_bank'),
        where('language', '==', language),
        startAfter(tempLastDocSnapshot),
        limit(50)
      );

      while (loadedQuestions.length < 15 && tempHasMore) {
        const querySnapshot = await getDocs(currentQuery);
        const fetched = querySnapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as Question[];

        if (querySnapshot.docs.length > 0) {
          tempLastDocSnapshot = querySnapshot.docs[querySnapshot.docs.length - 1];
        }
        tempHasMore = querySnapshot.docs.length === 50;

        // Filter out solved questions
        const unsolved = fetched.filter((q) => !revealedAnswers[q.id!]);
        loadedQuestions = [...loadedQuestions, ...unsolved];

        if (tempHasMore) {
          currentQuery = query(
            collection(db, 'question_bank'),
            where('language', '==', language),
            startAfter(tempLastDocSnapshot),
            limit(50)
          );
        } else {
          break;
        }
      }

      if (loadedQuestions.length > 0) {
        setQuestions((prev) => [...prev, ...loadedQuestions]);
        setLastDocSnapshot(tempLastDocSnapshot);
        setCurrentIndex((prev) => prev + 1);
      } else {
        Alert.alert('End of Questions', 'You have reached the end of the question bank.');
      }
      setHasMore(tempHasMore);
    } catch (err) {
      console.error('Failed to fetch next page:', err);
    } finally {
      setLoadingNext(false);
    }
  };

  const handleNextQuestion = async () => {
    if (currentIndex < questions.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      if (hasMore) {
        await fetchNextPage();
      } else {
        Alert.alert('End of Questions', 'You have reached the end of the question bank.');
      }
    }
  };

  useEffect(() => {
    let mounted = true;
    let unsubscribeSnapshot = () => {};

    const loadData = async () => {
      let rev = {};
      if (user?.uid) {
        const progressRef = doc(db, 'users', user.uid, 'progress', 'questionBank');
        const progressSnap = await getDoc(progressRef);
        if (progressSnap.exists() && mounted) {
          const p = progressSnap.data();
          rev = p.revealedAnswers || {};
          setRevealedAnswers(rev);
          setSelectedOptions(p.selectedOptions || {});
          setSolvedTimestamps(p.solvedTimestamps || {});
        }
      }
      if (mounted) {
        await fetchInitialQuestions(rev);
      }
    };

    loadData();

    if (user?.uid) {
      const progressRef = doc(db, 'users', user.uid, 'progress', 'questionBank');
      unsubscribeSnapshot = onSnapshot(progressRef, (snap) => {
        if (snap.exists() && mounted) {
          const p = snap.data();
          setRevealedAnswers(p.revealedAnswers || {});
          setSelectedOptions(p.selectedOptions || {});
          setSolvedTimestamps(p.solvedTimestamps || {});
        }
      });
    }

    return () => {
      mounted = false;
      unsubscribeSnapshot();
    };
  }, [user?.uid, language, fetchInitialQuestions]);

  const handleSelectOption = (questionId: string, option: string) => {
    if (revealedAnswers[questionId]) {
      return;
    }
    Haptics.impactAsync();
    setSelectedOptions((prev) => ({ ...prev, [questionId]: option }));
  };

  const handleReveal = async (questionId: string) => {
    if (!selectedOptions[questionId]) {
      return;
    }
    Haptics.notificationAsync();

    const now = Date.now();
    const updatedRevealed = { ...revealedAnswers, [questionId]: true };
    setRevealedAnswers(updatedRevealed);
    setSolvedTimestamps((prev) => ({ ...prev, [questionId]: now }));

    if (user?.uid) {
      try {
        const progressRef = doc(db, 'users', user.uid, 'progress', 'questionBank');
        await setDoc(
          progressRef,
          {
            revealedAnswers: { [questionId]: true },
            selectedOptions: { [questionId]: selectedOptions[questionId] },
            solvedTimestamps: { [questionId]: now },
          },
          { merge: true }
        );
      } catch (error) {
        console.error('Failed to save progress', error);
      }
    }
  };

  const renderOption = (item: Question, optionKey: 'A' | 'B' | 'C' | 'D', optionText: string) => {
    const isSelected = selectedOptions[item.id!] === optionKey;
    const isRevealed = revealedAnswers[item.id!];
    const isCorrect = item.correctAnswer === optionKey;

    let badgeBg = 'rgba(241, 245, 249, 0.95)';
    let badgeBorder = 'rgba(203, 213, 225, 0.8)';
    let badgeTextColor = '#475569';
    let cardBgColors = ['rgba(255, 255, 255, 0.90)', 'rgba(248, 250, 252, 0.75)'];
    let cardBorderColor = 'rgba(255, 255, 255, 0.85)';
    let textColor = '#1E293B';

    if (isRevealed) {
      if (isCorrect) {
        badgeBg = '#10B981';
        badgeBorder = '#10B981';
        badgeTextColor = '#FFFFFF';
        cardBgColors = ['rgba(236, 253, 245, 0.95)', 'rgba(209, 250, 229, 0.70)'];
        cardBorderColor = 'rgba(16, 185, 129, 0.35)';
        textColor = '#065F46';
      } else if (isSelected) {
        badgeBg = '#EF4444';
        badgeBorder = '#EF4444';
        badgeTextColor = '#FFFFFF';
        cardBgColors = ['rgba(254, 242, 242, 0.95)', 'rgba(254, 226, 226, 0.70)'];
        cardBorderColor = 'rgba(239, 68, 68, 0.35)';
        textColor = '#991B1B';
      }
    } else if (isSelected) {
      badgeBg = '#0284C7';
      badgeBorder = '#0284C7';
      badgeTextColor = '#FFFFFF';
      cardBgColors = ['rgba(224, 242, 254, 0.95)', 'rgba(186, 230, 253, 0.70)'];
      cardBorderColor = 'rgba(2, 132, 199, 0.40)';
      textColor = '#0369A1';
    }

    return (
      <TouchableOpacity
        key={optionKey}
        onPress={() => handleSelectOption(item.id!, optionKey)}
        style={[s.optionTile, { borderColor: cardBorderColor }]}
        disabled={isRevealed}
        activeOpacity={0.82}
      >
        <LinearGradient
          colors={cardBgColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {/* Specular rim */}
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.15)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={s.optionSpecular}
        />
        <View style={s.optionRow}>
          <View style={[s.optionBadgeCircle, { backgroundColor: badgeBg, borderColor: badgeBorder }]}>
            <Text style={[s.optionBadgeLetter, { color: badgeTextColor }]}>{optionKey}</Text>
          </View>
          <Text style={[s.optionText, { color: textColor }]} selectable>
            {optionText}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderCard = ({ item, index }: { item: Question; index: number }) => {
    const isRevealed = revealedAnswers[item.id!];
    const hasSelected = !!selectedOptions[item.id!];
    const isCorrect = isRevealed && selectedOptions[item.id!] === item.correctAnswer;

    const totalCount =
      totalQuestionsCount !== null
        ? Math.max(questions.length, totalQuestionsCount - Object.keys(revealedAnswers).length)
        : questions.length;

    return (
      <View style={s.questionBentoCard}>
        {/* Frosted Glass Layer */}
        <BlurView
          style={StyleSheet.absoluteFill}
          blurType="light"
          blurAmount={25}
          reducedTransparencyFallbackColor="#FFFFFF"
        />
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.94)', 'rgba(240, 249, 255, 0.70)']}
          style={StyleSheet.absoluteFill}
        />
        {/* Specular Top Rim */}
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={s.specularSheen}
        />

        {/* ─── CARD TOP BAR (Question Index on Left | Clean Floating Status on Right) ─── */}
        <View style={s.cardTopBar}>
          <View style={s.questionTag}>
            <Text style={s.questionTagText}>
              QUESTION {index + 1} OF {totalCount}
            </Text>
          </View>

          {/* Clean Floating Status Text (No background, No border, No icon) */}
          <View style={s.statusContainer}>
            {isRevealed ? (
              isCorrect ? (
                <Text style={[s.statusText, { color: '#059669' }]}>Solved Correct</Text>
              ) : (
                <Text style={[s.statusText, { color: '#DC2626' }]}>Review Needed</Text>
              )
            ) : (
              <Text style={[s.statusText, { color: '#0284C7' }]}>Active MCQ</Text>
            )}
          </View>
        </View>

        {/* ─── QUESTION HEADLINE (System Title Font with Lining Numerals) ─── */}
        <Text style={s.questionText} selectable>
          {item.question}
        </Text>

        {/* ─── OPTIONS TILES ─── */}
        <View style={s.optionsContainer}>
          {renderOption(item, 'A', item.optionA)}
          {renderOption(item, 'B', item.optionB)}
          {renderOption(item, 'C', item.optionC)}
          {renderOption(item, 'D', item.optionD)}
        </View>

        {/* ─── ACTION STRIP: Check Answer OR Explanation ─── */}
        {!isRevealed ? (
          <TouchableOpacity
            onPress={() => handleReveal(item.id!)}
            disabled={!hasSelected}
            style={[s.revealBtn, !hasSelected && s.revealBtnDisabled]}
            activeOpacity={0.85}
          >
            {hasSelected ? (
              <LinearGradient
                colors={['#0284C7', '#0369A1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.8)', 'rgba(255, 255, 255, 0.1)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.btnSpecular}
            />
            <Text style={[s.revealBtnText, !hasSelected && s.revealBtnTextDisabled]}>
              Check Answer
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={s.explanationCard}>
            <View style={s.explanationAccentBar} />
            <View style={s.explanationContent}>
              <Text style={s.explanationHeader}>EXPLANATION & ANALYSIS</Text>
              <Text style={s.explanationBody} selectable>
                {item.explanation}
              </Text>
            </View>
          </View>
        )}
      </View>
    );
  };

  const renderAnalyticsModal = () => {
    const timestamps = Object.values(solvedTimestamps).sort((a, b) => b - a);
    const blocks: Record<number, number> = {};
    timestamps.forEach((ts) => {
      const date = new Date(ts);
      date.setHours(0, 0, 0, 0);
      const blockStart = date.getTime();
      blocks[blockStart] = (blocks[blockStart] || 0) + 1;
    });

    return (
      <Modal visible={showAnalytics} animationType="slide" transparent>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <BlurView
              style={StyleSheet.absoluteFill}
              blurType="light"
              blurAmount={25}
              reducedTransparencyFallbackColor="#FFFFFF"
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.85)']}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.specularSheen}
            />

            <View style={s.modalHeader}>
              <View style={s.modalHeaderLeft}>
                {selectedDateQuestions ? (
                  <TouchableOpacity
                    onPress={() => setSelectedDateQuestions(null)}
                    style={s.modalBackIconBtn}
                  >
                    <Feather name="arrow-left" size={18} color="#0F172A" />
                  </TouchableOpacity>
                ) : (
                  <View style={s.modalIconCircle}>
                    <Feather name="bar-chart-2" size={18} color="#0284C7" />
                  </View>
                )}
                <Text style={s.modalTitle}>
                  {selectedDateQuestions ? 'Solved Items' : 'Daily Analytics'}
                </Text>
              </View>

              <View style={s.modalHeaderRight}>
                {!selectedDateQuestions && (
                  <View style={s.modalCounterPill}>
                    <Text style={s.modalCounterText}>Total {timestamps.length} Solved</Text>
                  </View>
                )}
                <TouchableOpacity
                  onPress={() => {
                    setShowAnalytics(false);
                    setSelectedDateQuestions(null);
                  }}
                  style={s.modalCloseBtn}
                >
                  <Feather name="x" size={18} color="#64748B" />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              {loadingHistoryQuestions ? (
                <View style={s.modalLoaderBox}>
                  <ActivityIndicator size="large" color="#0284C7" />
                </View>
              ) : selectedDateQuestions ? (
                selectedDateQuestions.length === 0 ? (
                  <Text style={s.modalEmptyText}>No details available.</Text>
                ) : (
                  selectedDateQuestions.map((item, idx) => {
                    const isCorrect = selectedOptions[item.id!] === item.correctAnswer;
                    return (
                      <View key={item.id} style={s.historyItemCard}>
                        <View style={s.historyItemHeader}>
                          <Text style={s.historyItemIndex}>QUESTION {idx + 1}</Text>
                          {/* Clean Floating Status Text (No background, No border, No icon) */}
                          <Text
                            style={[
                              s.statusText,
                              { color: isCorrect ? '#059669' : '#DC2626' },
                            ]}
                          >
                            {isCorrect ? 'Correct' : 'Incorrect'}
                          </Text>
                        </View>
                        <Text style={s.historyItemQuestion}>{item.question}</Text>

                        <View style={{ gap: 8, marginBottom: 12 }}>
                          {['A', 'B', 'C', 'D'].map((key) => {
                            const optText = item[`option${key}` as keyof Question];
                            const isSel = selectedOptions[item.id!] === key;
                            const isAns = item.correctAnswer === key;

                            let bg = 'rgba(255, 255, 255, 0.7)';
                            let border = 'rgba(226, 232, 240, 0.8)';
                            let txt = '#334155';

                            if (isAns) {
                              bg = 'rgba(236, 253, 245, 0.9)';
                              border = 'rgba(16, 185, 129, 0.4)';
                              txt = '#059669';
                            } else if (isSel) {
                              bg = 'rgba(254, 242, 242, 0.9)';
                              border = 'rgba(239, 68, 68, 0.4)';
                              txt = '#DC2626';
                            }

                            return (
                              <View
                                key={key}
                                style={[s.historyOptRow, { backgroundColor: bg, borderColor: border }]}
                              >
                                <View style={[s.historyOptBadge, { borderColor: border }]}>
                                  <Text style={[s.historyOptBadgeText, { color: txt }]}>{key}</Text>
                                </View>
                                <Text style={[s.historyOptText, { color: txt }]}>{optText}</Text>
                              </View>
                            );
                          })}
                        </View>

                        <View style={s.historyExplanationBox}>
                          <Text style={s.historyExplanationLabel}>EXPLANATION</Text>
                          <Text style={s.historyExplanationText}>{item.explanation}</Text>
                        </View>
                      </View>
                    );
                  })
                )
              ) : Object.keys(blocks).length === 0 ? (
                <Text style={s.modalEmptyText}>No questions solved yet.</Text>
              ) : (
                Object.keys(blocks)
                  .sort((a, b) => Number(b) - Number(a))
                  .map((blockTs) => {
                    const date = new Date(Number(blockTs));
                    const dateStr = date.toLocaleDateString(undefined, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    });
                    return (
                      <TouchableOpacity
                        key={blockTs}
                        onPress={() => handleViewDateQuestions(Number(blockTs), dateStr)}
                        style={s.historyBlockRow}
                      >
                        <View>
                          <Text style={s.historyBlockCount}>
                            {blocks[Number(blockTs)]} Questions Solved
                          </Text>
                          <Text style={s.historyBlockDate}>{dateStr}</Text>
                        </View>
                        <View style={s.historyBlockArrow}>
                          <Feather name="chevron-right" size={16} color="#0284C7" />
                        </View>
                      </TouchableOpacity>
                    );
                  })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  };

  const solvedCount = Object.keys(revealedAnswers).length;
  const progressPercent = Math.min((solvedCount / 50) * 100, 100);

  return (
    <View style={s.container}>
      {/* ─── ETHEREAL AMBIENT CANVAS (4 Refraction Orbs) ─── */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View
          style={[
            s.orb,
            {
              top: -60,
              left: -40,
              width: 260,
              height: 260,
              borderRadius: 130,
              backgroundColor: 'rgba(186, 230, 253, 0.40)', // Cyan 200
            },
          ]}
        />
        <View
          style={[
            s.orb,
            {
              top: 140,
              right: -80,
              width: 300,
              height: 300,
              borderRadius: 150,
              backgroundColor: 'rgba(224, 242, 254, 0.45)', // Sky 100
            },
          ]}
        />
        <View
          style={[
            s.orb,
            {
              bottom: 180,
              left: -50,
              width: 280,
              height: 280,
              borderRadius: 140,
              backgroundColor: 'rgba(240, 249, 255, 0.55)', // Light blue
            },
          ]}
        />
        <View
          style={[
            s.orb,
            {
              bottom: -40,
              right: -30,
              width: 240,
              height: 240,
              borderRadius: 120,
              backgroundColor: 'rgba(204, 251, 241, 0.35)', // Teal 100
            },
          ]}
        />
        <BlurView
          style={StyleSheet.absoluteFill}
          blurType="light"
          blurAmount={35}
          reducedTransparencyFallbackColor="#FFFFFF"
        />
      </View>

      {/* ─── TOP NAVIGATION HEADER ─── */}
      <View style={[s.topNav, { paddingTop: Math.max(insets.top, 14) }]}>
        <TouchableOpacity
          style={s.backBtn}
          activeOpacity={0.8}
          onPress={() => {
            if (navigation?.canGoBack && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Tabs');
            }
          }}
        >
          <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
          <Feather name="arrow-left" size={20} color="#0F172A" />
        </TouchableOpacity>

        {/* Right Status Pill */}
        <View style={s.headerCounterPill}>
          <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
          <Feather name="help-circle" size={13} color="#0284C7" />
          <Text style={s.headerCounterText}>
            {totalQuestionsCount !== null ? `${totalQuestionsCount} Questions` : `${questions.length} Questions`}
          </Text>
        </View>
      </View>

      {/* ─── HERO HEADER SECTION ─── */}
      <View style={s.heroSection}>
        <Text style={s.heroTitle}>Prelims Question Bank</Text>
        <Text style={s.heroSubtitle}>
          Adaptive UPSC Prelims MCQ arrays with instant neural explanations
        </Text>
      </View>

      {/* ─── CONTROLS STRIP (Language Switcher + Action Buttons) ─── */}
      <View style={s.controlStrip}>
        {/* Language Segmented Control */}
        <View style={s.langSegmentTrack}>
          <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
          <TouchableOpacity
            onPress={() => setLanguage('English')}
            style={[s.langSegmentBtn, language === 'English' && s.langSegmentBtnActive]}
            activeOpacity={0.85}
          >
            {language === 'English' && (
              <LinearGradient
                colors={['#0284C7', '#0369A1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            )}
            <Text style={[s.langSegmentText, language === 'English' && s.langSegmentTextActive]}>
              English
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setLanguage('Hindi')}
            style={[s.langSegmentBtn, language === 'Hindi' && s.langSegmentBtnActive]}
            activeOpacity={0.85}
          >
            {language === 'Hindi' && (
              <LinearGradient
                colors={['#0284C7', '#0369A1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            )}
            <Text style={[s.langSegmentText, language === 'Hindi' && s.langSegmentTextActive]}>
              हिन्दी
            </Text>
          </TouchableOpacity>
        </View>

        {/* Action Buttons: Reset & History */}
        <View style={s.actionsRow}>
          <TouchableOpacity
            onPress={() => {
              Alert.alert(
                'Reset Progress',
                'Are you sure you want to reset all question progress? This will clear your options and scores.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Reset',
                    style: 'destructive',
                    onPress: async () => {
                      if (user?.uid) {
                        try {
                          const progressRef = doc(db, 'users', user.uid, 'progress', 'questionBank');
                          await updateDoc(progressRef, {
                            revealedAnswers: {},
                            selectedOptions: {},
                            solvedTimestamps: {},
                          });
                        } catch (e) {}
                      }
                      setRevealedAnswers({});
                      setSelectedOptions({});
                      setSolvedTimestamps({});
                      setCurrentIndex(0);
                      Alert.alert('Progress Reset', 'Your question bank progress has been reset.');
                    },
                  },
                ]
              );
            }}
            style={s.actionPillRed}
            activeOpacity={0.8}
          >
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
            <Text style={s.actionPillRedText}>Reset</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setShowAnalytics(true)}
            style={s.actionPillBlue}
            activeOpacity={0.8}
          >
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
            <Text style={s.actionPillBlueText}>History</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ─── PROGRESS BAR TRACK ─── */}
      {questions.length > 0 && (
        <View style={s.progressBarContainer}>
          <View style={s.progressBarTrack}>
            <LinearGradient
              colors={['#10B981', '#059669']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[s.progressBarFill, { width: `${progressPercent}%` }]}
            />
          </View>
        </View>
      )}

      {/* ─── BODY CONTENT ─── */}
      {loading ? (
        <View style={s.centerBox}>
          <ActivityIndicator size="large" color="#0284C7" />
          <Text style={s.loadingText}>Loading UPSC Question Array…</Text>
        </View>
      ) : questions.length === 0 ? (
        <View style={s.centerBox}>
          <View style={s.emptyIconCircle}>
            <Feather name="layers" size={28} color="#0284C7" />
          </View>
          <Text style={s.emptyTitle}>No Questions Found</Text>
          <Text style={s.emptySubtitle}>
            No active nodes have been injected into {language} arrays yet.
          </Text>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {questions[currentIndex] &&
            renderCard({ item: questions[currentIndex], index: currentIndex })}
        </ScrollView>
      )}

      {/* ─── FLOATING BOTTOM NAVIGATION STRIP ─── */}
      {!loading && questions.length > 0 && (
        <View style={[s.bottomFloatingNavWrapper, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={s.navigationCard}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.8)']}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.2)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.specularSheen}
            />

            <TouchableOpacity
              onPress={() => {
                if (currentIndex > 0) {
                  setCurrentIndex(currentIndex - 1);
                }
              }}
              disabled={currentIndex === 0}
              style={[s.navBtn, currentIndex === 0 && { opacity: 0.35 }]}
              activeOpacity={0.8}
            >
              <Feather name="arrow-left" size={16} color="#0F172A" />
              <Text style={s.navBtnText}>Previous</Text>
            </TouchableOpacity>

            <View style={s.navIndicatorPill}>
              <Text style={s.navIndicatorText}>
                {currentIndex + 1} /{' '}
                {totalQuestionsCount !== null
                  ? Math.max(questions.length, totalQuestionsCount - Object.keys(revealedAnswers).length)
                  : questions.length}
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleNextQuestion}
              disabled={loadingNext}
              style={s.navBtn}
              activeOpacity={0.8}
            >
              <Text style={s.navBtnText}>Next</Text>
              {loadingNext ? (
                <ActivityIndicator size="small" color="#0284C7" style={{ marginLeft: 4 }} />
              ) : (
                <Feather name="arrow-right" size={16} color="#0F172A" />
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}

      {renderAnalyticsModal()}
    </View>
  );
}

function styles(_colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: '#FFFFFF',
    },
    orb: {
      position: 'absolute',
      opacity: 0.85,
    },
    topNav: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingBottom: 6,
    },
    backBtn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.9)',
      backgroundColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
      elevation: 3,
    },
    headerCounterPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 18,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.9)',
      backgroundColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
      elevation: 2,
    },
    headerCounterText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#0284C7',
      fontFamily: FONTS.ui,
    },
    heroSection: {
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: 10,
    },
    heroTitle: {
      fontFamily: FONTS.heading,
      fontSize: 27,
      fontWeight: '700',
      color: '#0F172A',
      letterSpacing: -0.5,
    },
    heroSubtitle: {
      fontFamily: FONTS.ui,
      fontSize: 13,
      color: '#64748B',
      marginTop: 4,
      lineHeight: 18,
    },
    controlStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      marginBottom: 8,
      gap: 12,
    },
    langSegmentTrack: {
      flexDirection: 'row',
      borderRadius: 16,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.9)',
      backgroundColor: 'rgba(255, 255, 255, 0.75)',
      padding: 3,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 6,
      elevation: 2,
    },
    langSegmentBtn: {
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 13,
      overflow: 'hidden',
    },
    langSegmentBtnActive: {
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.2,
      shadowRadius: 4,
      elevation: 2,
    },
    langSegmentText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#64748B',
      fontFamily: FONTS.ui,
    },
    langSegmentTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    actionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    actionPillRed: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 18,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.9)',
      backgroundColor: 'rgba(254, 242, 242, 0.8)',
      overflow: 'hidden',
      shadowColor: '#EF4444',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
      elevation: 2,
    },
    actionPillRedText: {
      fontSize: 12,
      fontWeight: '700',
      color: '#EF4444',
      fontFamily: FONTS.ui,
    },
    actionPillBlue: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 18,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.9)',
      backgroundColor: 'rgba(240, 249, 255, 0.8)',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
      elevation: 2,
    },
    actionPillBlueText: {
      fontSize: 12,
      fontWeight: '700',
      color: '#0284C7',
      fontFamily: FONTS.ui,
    },
    progressBarContainer: {
      paddingHorizontal: 20,
      marginBottom: 10,
    },
    progressBarTrack: {
      height: 5,
      backgroundColor: 'rgba(2, 132, 199, 0.10)',
      borderRadius: 3,
      overflow: 'hidden',
    },
    progressBarFill: {
      height: '100%',
      borderRadius: 3,
    },
    scrollContent: {
      paddingHorizontal: 18,
      paddingTop: 4,
      paddingBottom: 95,
    },
    questionBentoCard: {
      borderRadius: 22,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      padding: 18,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.08,
      shadowRadius: 14,
      elevation: 4,
      marginBottom: 16,
    },
    specularSheen: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 1.5,
    },
    cardTopBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    questionTag: {
      paddingHorizontal: 9,
      paddingVertical: 3.5,
      borderRadius: 10,
      backgroundColor: 'rgba(2, 132, 199, 0.08)',
      borderWidth: 1,
      borderColor: 'rgba(2, 132, 199, 0.15)',
    },
    questionTagText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: '#0284C7',
      fontFamily: FONTS.ui,
      letterSpacing: 0.5,
    },
    statusContainer: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    statusText: {
      fontSize: 12,
      fontWeight: '700',
      fontFamily: FONTS.ui,
    },
    questionText: {
      fontSize: 16.5,
      lineHeight: 24,
      color: '#0F172A',
      fontWeight: '700',
      fontFamily: FONTS.title, // Clean lining numerals for dates, stats, sections
      letterSpacing: -0.25,
      marginBottom: 18,
    },
    optionsContainer: {
      gap: 10,
      marginBottom: 16,
    },
    optionTile: {
      borderRadius: 16,
      borderWidth: 1.2,
      padding: 14,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.04,
      shadowRadius: 6,
      elevation: 2,
    },
    optionSpecular: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 1,
    },
    optionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    optionBadgeCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
      borderWidth: 1.2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionBadgeLetter: {
      fontSize: 12.5,
      fontWeight: '800',
      fontFamily: FONTS.ui,
    },
    optionText: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20.5,
      fontFamily: FONTS.ui,
    },
    revealBtn: {
      borderRadius: 16,
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 10,
      elevation: 4,
      backgroundColor: '#0284C7',
    },
    revealBtnDisabled: {
      backgroundColor: 'rgba(226, 232, 240, 0.65)',
      shadowOpacity: 0,
      elevation: 0,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
    },
    btnSpecular: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 1.5,
    },
    revealBtnText: {
      color: '#FFFFFF',
      fontSize: 14.5,
      fontWeight: '700',
      fontFamily: FONTS.ui,
      letterSpacing: 0.2,
    },
    revealBtnTextDisabled: {
      color: '#94A3B8',
    },
    explanationCard: {
      borderRadius: 16,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      backgroundColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      flexDirection: 'row',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 8,
      elevation: 2,
    },
    explanationAccentBar: {
      width: 4,
      backgroundColor: '#0284C7',
    },
    explanationContent: {
      flex: 1,
      padding: 14,
    },
    explanationHeader: {
      fontSize: 11,
      fontWeight: '800',
      color: '#0284C7',
      letterSpacing: 0.8,
      fontFamily: FONTS.ui,
      marginBottom: 6,
    },
    explanationBody: {
      fontSize: 13.5,
      lineHeight: 21,
      color: '#334155',
      fontFamily: FONTS.ui,
    },
    bottomFloatingNavWrapper: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      paddingHorizontal: 18,
      paddingTop: 8,
      backgroundColor: 'transparent',
    },
    navigationCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 20,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      backgroundColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.06,
      shadowRadius: 10,
      elevation: 3,
    },
    navBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    navBtnText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.ui,
    },
    navIndicatorPill: {
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 14,
      backgroundColor: 'rgba(2, 132, 199, 0.08)',
      borderWidth: 1,
      borderColor: 'rgba(2, 132, 199, 0.15)',
    },
    navIndicatorText: {
      fontSize: 12,
      fontWeight: '700',
      color: '#0284C7',
      fontFamily: FONTS.ui,
    },
    centerBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 30,
    },
    loadingText: {
      marginTop: 12,
      fontSize: 13.5,
      color: '#64748B',
      fontFamily: FONTS.ui,
    },
    emptyIconCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: 'rgba(2, 132, 199, 0.08)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    emptyTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.title,
      marginBottom: 6,
    },
    emptySubtitle: {
      fontSize: 13,
      lineHeight: 19,
      color: '#64748B',
      fontFamily: FONTS.ui,
      textAlign: 'center',
      maxWidth: 280,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.55)',
      justifyContent: 'flex-end',
    },
    modalCard: {
      borderTopLeftRadius: 30,
      borderTopRightRadius: 30,
      borderTopWidth: 1.2,
      borderLeftWidth: 1.2,
      borderRightWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.9)',
      paddingHorizontal: 20,
      paddingTop: 18,
      maxHeight: '82%',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.15,
      shadowRadius: 16,
      elevation: 10,
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 18,
    },
    modalHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    modalIconCircle: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: 'rgba(2, 132, 199, 0.1)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalBackIconBtn: {
      padding: 6,
      marginRight: 2,
    },
    modalTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.title,
    },
    modalHeaderRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    modalCounterPill: {
      backgroundColor: 'rgba(2, 132, 199, 0.1)',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 12,
    },
    modalCounterText: {
      color: '#0284C7',
      fontWeight: '700',
      fontSize: 12,
      fontFamily: FONTS.ui,
    },
    modalCloseBtn: {
      padding: 7,
      backgroundColor: 'rgba(255, 255, 255, 0.9)',
      borderRadius: 16,
      borderWidth: 1,
      borderColor: 'rgba(226, 232, 240, 0.8)',
    },
    modalLoaderBox: {
      padding: 40,
      alignItems: 'center',
    },
    modalEmptyText: {
      color: '#64748B',
      fontFamily: FONTS.ui,
      textAlign: 'center',
      marginTop: 20,
      fontSize: 13.5,
    },
    historyItemCard: {
      marginBottom: 14,
      padding: 16,
      backgroundColor: 'rgba(255, 255, 255, 0.8)',
      borderRadius: 18,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
    },
    historyItemHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    historyItemIndex: {
      fontSize: 11,
      fontWeight: '700',
      color: '#0284C7',
      fontFamily: FONTS.ui,
      letterSpacing: 0.5,
    },
    historyItemQuestion: {
      fontSize: 14,
      fontWeight: '700',
      color: '#0F172A',
      marginBottom: 14,
      lineHeight: 20,
      fontFamily: FONTS.title,
    },
    historyOptRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 10,
      borderRadius: 12,
      borderWidth: 1,
    },
    historyOptBadge: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    historyOptBadgeText: {
      fontSize: 10.5,
      fontWeight: '800',
      fontFamily: FONTS.ui,
    },
    historyOptText: {
      flex: 1,
      fontSize: 12.5,
      fontFamily: FONTS.ui,
    },
    historyExplanationBox: {
      padding: 10,
      backgroundColor: 'rgba(240, 249, 255, 0.7)',
      borderRadius: 12,
      borderLeftWidth: 3,
      borderLeftColor: '#0284C7',
      marginTop: 4,
    },
    historyExplanationLabel: {
      fontSize: 10,
      fontWeight: '800',
      color: '#0284C7',
      textTransform: 'uppercase',
      marginBottom: 3,
      fontFamily: FONTS.ui,
    },
    historyExplanationText: {
      fontSize: 12,
      color: '#334155',
      lineHeight: 18,
      fontFamily: FONTS.ui,
    },
    historyBlockRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 14,
      paddingHorizontal: 8,
      borderBottomWidth: 1,
      borderBottomColor: 'rgba(226, 232, 240, 0.6)',
    },
    historyBlockCount: {
      fontFamily: FONTS.title,
      fontSize: 15,
      fontWeight: '700',
      color: '#0F172A',
      marginBottom: 3,
    },
    historyBlockDate: {
      fontFamily: FONTS.ui,
      fontSize: 12,
      color: '#64748B',
    },
    historyBlockArrow: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: 'rgba(2, 132, 199, 0.1)',
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
