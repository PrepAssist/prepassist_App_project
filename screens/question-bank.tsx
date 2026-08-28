import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from "react-native-haptic-feedback";
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger("impactLight"), notificationAsync: () => ReactNativeHapticFeedback.trigger("notificationSuccess"), selectionAsync: () => ReactNativeHapticFeedback.trigger("selection") };
import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Modal,
  ScrollView,
  Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { collection, query, where, getDocs, Timestamp, doc, getDoc, setDoc, updateDoc, onSnapshot, limit, startAfter, getCountFromServer } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { extractUPSCKeywords, recordUserKeywordAttendance } from "@/lib/keywords";

const memoryCache: Record<string, any[]> = {};

import { useColors } from "@/hooks/useColors";
import { Pill } from "@/components/ui";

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

  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [language, setLanguage] = useState<"English" | "Hindi">("English");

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
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(null);

  const handleViewDateQuestions = async (blockTs: number, dateStr: string) => {
    setLoadingHistoryQuestions(true);
    setSelectedDateStr(dateStr);
    try {
      const ids = Object.keys(solvedTimestamps).filter(qid => {
        const ts = solvedTimestamps[qid];
        const date = new Date(ts);
        date.setHours(0, 0, 0, 0);
        return date.getTime() === blockTs;
      });

      const qList = await Promise.all(
        ids.map(async (id) => {
          const docRef = doc(db, "question_bank", id);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            return { id: docSnap.id, ...docSnap.data() } as Question;
          }
          return null;
        })
      );
      
      setSelectedDateQuestions(qList.filter(q => q !== null) as Question[]);
    } catch (err) {
      console.error("Failed to fetch history questions:", err);
    } finally {
      setLoadingHistoryQuestions(false);
    }
  };

  const fetchInitialQuestions = async (currentRevealed: Record<string, boolean>) => {
    setLoading(true);
    setCurrentIndex(0);
    try {
      const countQuery = query(
        collection(db, "question_bank"),
        where("language", "==", language)
      );
      getCountFromServer(countQuery).then(snap => {
        setTotalQuestionsCount(snap.data().count);
      }).catch(err => console.error("Failed to fetch count:", err));

      let loadedQuestions: Question[] = [];
      let tempLastDocSnapshot: any = null;
      let tempHasMore = true;
      
      let currentQuery = query(
        collection(db, "question_bank"),
        where("language", "==", language),
        limit(50)
      );

      while (loadedQuestions.length < 15 && tempHasMore) {
        const querySnapshot = await getDocs(currentQuery);
        const fetched = querySnapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Question[];

        if (querySnapshot.docs.length > 0) {
          tempLastDocSnapshot = querySnapshot.docs[querySnapshot.docs.length - 1];
        } else {
          tempLastDocSnapshot = null;
        }
        tempHasMore = querySnapshot.docs.length === 50;

        // Filter out solved questions
        const unsolved = fetched.filter(q => !currentRevealed[q.id!]);
        loadedQuestions = [...loadedQuestions, ...unsolved];

        // If target initialQuestionId was requested, ensure it is at the front
        if (route.params?.initialQuestionId) {
          try {
            const targetDocRef = doc(db, "question_bank", route.params.initialQuestionId);
            const targetSnap = await getDoc(targetDocRef);
            if (targetSnap.exists()) {
              const targetQ = { id: targetSnap.id, ...targetSnap.data() } as Question;
              loadedQuestions = [targetQ, ...loadedQuestions.filter(q => q.id !== targetQ.id)];
            }
          } catch (err) {
            console.error("Failed to load target initial question:", err);
          }
        }

        if (tempHasMore && tempLastDocSnapshot) {
          currentQuery = query(
            collection(db, "question_bank"),
            where("language", "==", language),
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
      console.error("Failed to fetch initial questions:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchNextPage = async () => {
    if (!lastDocSnapshot || loadingNext || !hasMore) return;
    setLoadingNext(true);
    try {
      let loadedQuestions: Question[] = [];
      let tempLastDocSnapshot = lastDocSnapshot;
      let tempHasMore: boolean = hasMore;

      let currentQuery = query(
        collection(db, "question_bank"),
        where("language", "==", language),
        startAfter(tempLastDocSnapshot),
        limit(50)
      );

      while (loadedQuestions.length < 15 && tempHasMore) {
        const querySnapshot = await getDocs(currentQuery);
        const fetched = querySnapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Question[];

        if (querySnapshot.docs.length > 0) {
          tempLastDocSnapshot = querySnapshot.docs[querySnapshot.docs.length - 1];
        }
        tempHasMore = querySnapshot.docs.length === 50;

        // Filter out solved questions
        const unsolved = fetched.filter(q => !revealedAnswers[q.id!]);
        loadedQuestions = [...loadedQuestions, ...unsolved];

        if (tempHasMore) {
          currentQuery = query(
            collection(db, "question_bank"),
            where("language", "==", language),
            startAfter(tempLastDocSnapshot),
            limit(50)
          );
        } else {
          break;
        }
      }

      if (loadedQuestions.length > 0) {
        setQuestions(prev => [...prev, ...loadedQuestions]);
        setLastDocSnapshot(tempLastDocSnapshot);
        setCurrentIndex(prev => prev + 1);
      } else {
        Alert.alert("End of Questions", "You have reached the end of the question bank.");
      }
      setHasMore(tempHasMore);
    } catch (err) {
      console.error("Failed to fetch next page:", err);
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
        Alert.alert("End of Questions", "You have reached the end of the question bank.");
      }
    }
  };

  useEffect(() => {
    let mounted = true;
    let unsubscribeSnapshot = () => {};

    const loadData = async () => {
      let rev = {};
      if (user?.uid) {
         const progressRef = doc(db, "users", user.uid, "progress", "questionBank");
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
       const progressRef = doc(db, "users", user.uid, "progress", "questionBank");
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
  }, [user?.uid, language]);

  const handleSelectOption = (questionId: string, option: string) => {
    if (revealedAnswers[questionId]) return;
    Haptics.impactAsync();
    setSelectedOptions(prev => ({ ...prev, [questionId]: option }));
  };

  const handleReveal = async (questionId: string) => {
    if (!selectedOptions[questionId]) return;
    Haptics.notificationAsync();
    
    const now = Date.now();
    const updatedRevealed = { ...revealedAnswers, [questionId]: true };
    setRevealedAnswers(updatedRevealed);
    setSolvedTimestamps(prev => ({ ...prev, [questionId]: now }));

    if (user?.uid) {
       try {
         const progressRef = doc(db, "users", user.uid, "progress", "questionBank");
         await setDoc(progressRef, {
           revealedAnswers: { [questionId]: true },
           selectedOptions: { [questionId]: selectedOptions[questionId] },
           solvedTimestamps: { [questionId]: now }
         }, { merge: true });
       } catch (error) {
         console.error("Failed to save progress", error);
       }
    }
  };

  const renderOption = (item: Question, optionKey: 'A' | 'B' | 'C' | 'D', optionText: string) => {
    const isSelected = selectedOptions[item.id!] === optionKey;
    const isRevealed = revealedAnswers[item.id!];
    const isCorrect = item.correctAnswer === optionKey;

    let bgColor = colors.card;
    let borderColor = colors.border;
    let textColor = colors.text;

    if (isRevealed) {
      if (isCorrect) {
        bgColor = 'rgba(16, 185, 129, 0.1)';
        borderColor = '#10B981';
        textColor = '#10B981';
      } else if (isSelected) {
        bgColor = 'rgba(239, 68, 68, 0.1)';
        borderColor = '#EF4444';
        textColor = '#EF4444';
      }
    } else if (isSelected) {
      bgColor = colors.primary + '20';
      borderColor = colors.primary;
      textColor = colors.primary;
    }

    return (
      <TouchableOpacity
        key={optionKey}
        onPress={() => handleSelectOption(item.id!, optionKey)}
        style={[
          styles.optionButton,
          { backgroundColor: bgColor, borderColor }
        ]}
        disabled={isRevealed}
      >
        <View style={styles.optionRow}>
          <View style={[styles.optionBadge, { borderColor }]}>
            <Text style={[styles.optionBadgeText, { color: textColor }]}>{optionKey}</Text>
          </View>
          <Text style={[styles.optionText, { color: colors.text }]} selectable>{optionText}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderCard = ({ item, index }: { item: Question; index: number }) => {
    const isRevealed = revealedAnswers[item.id!];
    const hasSelected = !!selectedOptions[item.id!];

    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            shadowColor: colors.border,
          },
        ]}
      >
        <View style={styles.cardHeaderRow}>
          <Text style={[styles.cardIndexText, { color: colors.mutedForeground }]}>
            Question {index + 1}
          </Text>
          {isRevealed && (
            <View style={[styles.completedBadge, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}>
              <Text style={styles.completedBadgeText}>COMPLETED</Text>
            </View>
          )}
        </View>

        <Text style={[styles.questionText, { color: colors.text }]} selectable>
          {item.question}
        </Text>

        <View style={styles.optionsContainer}>
          {renderOption(item, 'A', item.optionA)}
          {renderOption(item, 'B', item.optionB)}
          {renderOption(item, 'C', item.optionC)}
          {renderOption(item, 'D', item.optionD)}
        </View>

        {!isRevealed ? (
          <TouchableOpacity
            onPress={() => handleReveal(item.id!)}
            disabled={!hasSelected}
            style={[
              styles.revealButton,
              {
                backgroundColor: hasSelected ? colors.primary : colors.card,
                borderColor: hasSelected ? colors.primary : colors.border
              }
            ]}
          >
            <Text style={[
              styles.revealButtonText,
              { color: hasSelected ? 'white' : colors.mutedForeground }
            ]}>
              Check Answer
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={[styles.explanationBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Text style={[styles.explanationLabel, { color: colors.primary }]}>Explanation</Text>
            <Text style={[styles.explanationText, { color: colors.text }]} selectable>
              {item.explanation}
            </Text>
          </View>
        )}
      </View>
    );
  };

  const renderAnalyticsModal = () => {
    const timestamps = Object.values(solvedTimestamps).sort((a, b) => b - a);
    const blocks: Record<number, number> = {};
    timestamps.forEach(ts => {
      const date = new Date(ts);
      date.setHours(0, 0, 0, 0);
      const blockStart = date.getTime();
      blocks[blockStart] = (blocks[blockStart] || 0) + 1;
    });

    return (
      <Modal visible={showAnalytics} animationType="slide" transparent>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: colors.background, borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 24, maxHeight: '80%' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {selectedDateQuestions ? (
                  <TouchableOpacity onPress={() => setSelectedDateQuestions(null)} style={{ padding: 8, marginRight: 4 }}>
                    <Feather name="arrow-left" size={20} color={colors.text} />
                  </TouchableOpacity>
                ) : (
                  <Feather name="bar-chart-2" size={24} color={colors.primary} />
                )}
                <Text style={{ fontSize: 20, fontFamily: 'Inter-Black', color: colors.text }}>
                  {selectedDateQuestions ? "Solved Items" : "Daily Analytics"}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {!selectedDateQuestions && (
                  <View style={{ backgroundColor: colors.primary + '15', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
                    <Text style={{ color: colors.primary, fontFamily: 'Inter-Bold', fontSize: 14 }}>Total {timestamps.length} Solved</Text>
                  </View>
                )}
                <TouchableOpacity onPress={() => { setShowAnalytics(false); setSelectedDateQuestions(null); }} style={{ padding: 8, backgroundColor: colors.card, borderRadius: 16 }}>
                   <Feather name="x" size={20} color={colors.text} />
                </TouchableOpacity>
              </View>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {loadingHistoryQuestions ? (
                <View style={{ padding: 40, alignItems: 'center' }}>
                  <ActivityIndicator size="large" color={colors.primary} />
                </View>
              ) : selectedDateQuestions ? (
                selectedDateQuestions.length === 0 ? (
                  <Text style={{ color: colors.mutedForeground, fontFamily: 'Inter-Medium', textAlign: 'center', marginTop: 20 }}>No details available.</Text>
                ) : (
                  selectedDateQuestions.map((item, idx) => {
                    const isCorrect = selectedOptions[item.id!] === item.correctAnswer;
                    return (
                      <View key={item.id} style={{ marginBottom: 20, padding: 16, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <Text style={{ fontSize: 11, fontFamily: 'Inter-Bold', color: colors.mutedForeground }}>
                            QUESTION {idx + 1}
                          </Text>
                          <View style={{ backgroundColor: isCorrect ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                            <Text style={{ fontSize: 9, fontFamily: 'Inter-Black', color: isCorrect ? '#10B981' : '#EF4444' }}>
                              {isCorrect ? "CORRECT" : "INCORRECT"}
                            </Text>
                          </View>
                        </View>
                        <Text style={{ fontSize: 14, fontFamily: 'Inter-Bold', color: colors.text, marginBottom: 16, lineHeight: 20 }}>
                          {item.question}
                        </Text>
                        
                        <View style={{ gap: 8, marginBottom: 12 }}>
                          {['A', 'B', 'C', 'D'].map(key => {
                            const optText = item[`option${key}` as keyof Question];
                            const isSel = selectedOptions[item.id!] === key;
                            const isAns = item.correctAnswer === key;
                            
                            let bg = colors.background;
                            let border = colors.border;
                            let txt = colors.text;

                            if (isAns) {
                              bg = 'rgba(16, 185, 129, 0.1)';
                              border = '#10B981';
                              txt = '#10B981';
                            } else if (isSel) {
                              bg = 'rgba(239, 68, 68, 0.1)';
                              border = '#EF4444';
                              txt = '#EF4444';
                            }

                            return (
                              <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: border, backgroundColor: bg }}>
                                <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: border, alignItems: 'center', justifyContent: 'center' }}>
                                  <Text style={{ fontSize: 10, fontFamily: 'Inter-Bold', color: txt }}>{key}</Text>
                                </View>
                                <Text style={{ flex: 1, fontSize: 12, fontFamily: 'Inter-Medium', color: colors.text }}>{optText}</Text>
                              </View>
                            );
                          })}
                        </View>

                        <View style={{ padding: 10, backgroundColor: colors.background, borderRadius: 10, borderLeftWidth: 3, borderLeftColor: colors.primary, marginTop: 8 }}>
                          <Text style={{ fontSize: 10, fontFamily: 'Inter-Black', color: colors.primary, textTransform: 'uppercase', marginBottom: 2 }}>Explanation</Text>
                          <Text style={{ fontSize: 12, fontFamily: 'Inter-Medium', color: colors.text, lineHeight: 18 }}>{item.explanation}</Text>
                        </View>
                      </View>
                    );
                  })
                )
              ) : (
                Object.keys(blocks).length === 0 ? (
                  <Text style={{ color: colors.mutedForeground, fontFamily: 'Inter-Medium', textAlign: 'center', marginTop: 20 }}>No questions solved yet.</Text>
                ) : (
                  Object.keys(blocks).sort((a, b) => Number(b) - Number(a)).map(blockTs => {
                    const date = new Date(Number(blockTs));
                    const dateStr = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
                    return (
                      <TouchableOpacity
                        key={blockTs}
                        onPress={() => handleViewDateQuestions(Number(blockTs), dateStr)}
                        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}
                      >
                        <View>
                          <Text style={{ fontFamily: 'Inter-Bold', fontSize: 16, color: colors.text, marginBottom: 4 }}>{blocks[Number(blockTs)]} Questions Solved</Text>
                          <Text style={{ fontFamily: 'Inter-Medium', fontSize: 12, color: colors.mutedForeground }}>{dateStr}</Text>
                        </View>
                        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary + '20', alignItems: 'center', justifyContent: 'center' }}>
                           <Feather name="chevron-right" size={16} color={colors.primary} />
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 16),
            borderBottomColor: colors.border,
            backgroundColor: colors.card,
          },
        ]}
      >
        <View style={styles.headerTop}>
          <TouchableOpacity
            style={[styles.backButton, { backgroundColor: colors.background }]}
            onPress={() => {
              if (navigation?.canGoBack && navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.navigate('Tabs');
              }
            }}
          >
            <Feather name="chevron-left" size={24} color={colors.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              Prelims Unlimited Question Bank
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
              <Text style={[styles.headerSubtitle, { color: colors.mutedForeground }]}>
                Adaptive Quiz Engine
              </Text>
            </View>
          </View>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={styles.filterScroll}>
            <TouchableOpacity onPress={() => setLanguage("English")}>
              <Pill
                label="ENG Mode"
                background={language === "English" ? colors.primary : colors.muted}
                color={language === "English" ? colors.primaryForeground : colors.mutedForeground}
              />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setLanguage("Hindi")}>
              <Pill
                label="HIN Mode"
                background={language === "Hindi" ? colors.primary : colors.muted}
                color={language === "Hindi" ? colors.primaryForeground : colors.mutedForeground}
              />
            </TouchableOpacity>
          </View>
          
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity 
              onPress={async () => {
                Alert.alert(
                  "Reset Progress",
                  "Are you sure you want to reset all question progress? This will clear your options and scores.",
                  [
                    { text: "Cancel", style: "cancel" },
                    { 
                      text: "Reset", 
                      style: "destructive",
                      onPress: async () => {
                        if (user?.uid) {
                           try {
                             const progressRef = doc(db, "users", user.uid, "progress", "questionBank");
                             await updateDoc(progressRef, {
                               revealedAnswers: {},
                               selectedOptions: {},
                               solvedTimestamps: {}
                             });
                           } catch(e) {}
                        }
                        setRevealedAnswers({});
                        setSelectedOptions({});
                        setSolvedTimestamps({});
                        setCurrentIndex(0);
                        Alert.alert("Progress Reset", "Your question bank progress has been reset.");
                      }
                    }
                  ]
                );
              }} 
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(239, 68, 68, 0.1)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 }}
            >
              <Feather name="refresh-cw" size={14} color="#EF4444" />
              <Text style={{ fontFamily: 'Inter-Bold', fontSize: 13, color: '#EF4444' }}>Reset</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setShowAnalytics(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primary + '15', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 }}>
              <Feather name="clock" size={16} color={colors.primary} />
              <Text style={{ fontFamily: 'Inter-Bold', fontSize: 13, color: colors.primary }}>History</Text>
            </TouchableOpacity>
          </View>
        </View>

        {questions.length > 0 && (
          <View style={{ marginTop: 14, height: 6, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden' }}>
            <View
              style={{
                height: '100%',
                backgroundColor: '#10B981',
                width: `${Math.min((Object.keys(revealedAnswers).length / 50) * 100, 100)}%`
              }}
            />
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : questions.length === 0 ? (
        <View style={styles.center}>
          <Feather name="layers" size={48} color={colors.mutedForeground} />
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
            No active nodes have been injected into {language} arrays yet.
          </Text>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
          {questions[currentIndex] && renderCard({ item: questions[currentIndex], index: currentIndex })}
          
          {/* Navigation Controls */}
          <View style={[styles.navigationContainer, { borderColor: colors.border }]}>
            <TouchableOpacity
              onPress={() => {
                if (currentIndex > 0) setCurrentIndex(currentIndex - 1);
              }}
              disabled={currentIndex === 0}
              style={[
                styles.navButtonTextOnly,
                currentIndex === 0 && { opacity: 0.4 }
              ]}
            >
              <Feather name="arrow-left" size={18} color={colors.text} style={{ marginRight: 6 }} />
              <Text style={[styles.navText, { color: colors.text }]}>Back</Text>
            </TouchableOpacity>

            <Text style={[styles.indicatorText, { color: colors.mutedForeground }]}>
              {currentIndex + 1} of {totalQuestionsCount !== null ? Math.max(questions.length, totalQuestionsCount - Object.keys(revealedAnswers).length) : questions.length}
            </Text>

            <TouchableOpacity
              onPress={handleNextQuestion}
              disabled={loadingNext}
              style={styles.navButtonTextOnly}
            >
              <Text style={[styles.navText, { color: colors.text }]}>Next</Text>
              {loadingNext ? (
                <ActivityIndicator size="small" color={colors.primary} style={{ marginLeft: 6 }} />
              ) : (
                <Feather name="arrow-right" size={18} color={colors.text} style={{ marginLeft: 6 }} />
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
      {renderAnalyticsModal()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginBottom: 20,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 20,
    fontFamily: "Inter-Black",
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    fontSize: 13,
    fontFamily: "Inter-Medium",
  },
  filterScroll: {
    flexDirection: "row",
    gap: 12,
  },
  listContent: {
    padding: 20,
    gap: 16,
  },
  card: {
    padding: 20,
    borderRadius: 24,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  questionText: {
    fontSize: 16,
    fontFamily: "Inter-Bold",
    lineHeight: 24,
    marginBottom: 20,
  },
  optionsContainer: {
    gap: 12,
    marginBottom: 20,
  },
  optionButton: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  optionBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionBadgeText: {
    fontFamily: 'Inter-Black',
    fontSize: 12,
  },
  optionText: {
    flex: 1,
    fontFamily: 'Inter-Medium',
    fontSize: 14,
    lineHeight: 20,
  },
  revealButton: {
    padding: 16,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  revealButtonText: {
    fontFamily: 'Inter-Bold',
    fontSize: 15,
  },
  explanationBox: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 8,
  },
  explanationLabel: {
    fontFamily: 'Inter-Black',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },
  explanationText: {
    fontFamily: 'Inter-Medium',
    fontSize: 14,
    lineHeight: 22,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
    gap: 16,
  },
  emptyText: {
    fontSize: 15,
    fontFamily: "Inter-Medium",
    textAlign: "center",
    lineHeight: 22,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardIndexText: {
    fontSize: 12,
    fontFamily: 'Inter-Medium',
  },
  completedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  completedBadgeText: {
    fontSize: 10,
    fontFamily: 'Inter-Black',
    color: '#10B981',
  },
  badgeWrap: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 11,
    fontFamily: "Inter-Bold",
  },
  navigationContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    paddingTop: 16,
    marginTop: 20,
  },
  navButtonTextOnly: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  navText: {
    fontFamily: "Inter-Bold",
    fontSize: 15,
  },
  indicatorText: {
    fontFamily: "Inter-Bold",
    fontSize: 14,
  },
});
