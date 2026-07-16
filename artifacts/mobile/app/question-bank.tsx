import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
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
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { collection, query, where, getDocs, Timestamp, doc, getDoc, setDoc, updateDoc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";

const memoryCache: Record<string, any[]> = {};

import { useColors } from "@/hooks/useColors";
import { Pill } from "@/components/ui";

export interface Question {
  id?: string;
  language?: 'English' | 'Hindi';
  question: string;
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
  const router = useRouter();
  const { user } = useAuth();

  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [language, setLanguage] = useState<"English" | "Hindi">("English");

  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});
  const [solvedTimestamps, setSolvedTimestamps] = useState<Record<string, number>>({});
  const [showAnalytics, setShowAnalytics] = useState(false);

  useEffect(() => {
    let mounted = true;
    let unsubscribeSnapshot = () => {};
    setLoading(true);

    (async () => {
      try {
        let data: Question[] = [];
        if (memoryCache[language]) {
          data = memoryCache[language];
        } else {
          const q = query(
            collection(db, "question_bank"),
            where("language", "==", language)
          );
          const querySnapshot = await getDocs(q);

          data = querySnapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
          })) as Question[];
          memoryCache[language] = data;
        }

        let pastRevealed: Record<string, boolean> = {};
        let pastSelected: Record<string, string> = {};
        let pastTimestamps: Record<string, number> = {};

        if (user?.uid) {
           const progressRef = doc(db, "users", user.uid, "progress", "questionBank");
           const progressSnap = await getDoc(progressRef);
           if (progressSnap.exists()) {
             const progressData = progressSnap.data();
             if (progressData.revealedAnswers) pastRevealed = progressData.revealedAnswers;
             if (progressData.selectedOptions) pastSelected = progressData.selectedOptions;
             if (progressData.solvedTimestamps) pastTimestamps = progressData.solvedTimestamps;
             
             // Fix legacy bug: missing timestamps for revealed answers
             let patched = false;
             for (const qid of Object.keys(pastRevealed)) {
                 if (!pastTimestamps[qid]) {
                     pastTimestamps[qid] = Date.now();
                     patched = true;
                 }
             }
             if (patched) {
                 await setDoc(progressRef, { solvedTimestamps: pastTimestamps }, { merge: true }).catch(() => {});
             }
           }

           unsubscribeSnapshot = onSnapshot(progressRef, (snap) => {
             if (snap.exists() && mounted) {
               const p = snap.data();
               setRevealedAnswers(p.revealedAnswers || {});
               setSelectedOptions(p.selectedOptions || {});
               setSolvedTimestamps(p.solvedTimestamps || {});
             }
           });
        }

        if (mounted) {
           setRevealedAnswers(pastRevealed);
           setSelectedOptions(pastSelected);
           setSolvedTimestamps(pastTimestamps);
        }

        const solved = data.filter(q => pastRevealed[q.id!]);
        let unsolved = data.filter(q => !pastRevealed[q.id!]);
        unsolved = unsolved.sort(() => Math.random() - 0.5);

        if (mounted) {
          setQuestions([...solved, ...unsolved]);
        }
      } catch (err) {
        console.error("Failed to fetch global questions:", err);
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
      unsubscribeSnapshot();
    };
  }, [language, user?.uid]);

  const handleSelectOption = (questionId: string, option: string) => {
    if (revealedAnswers[questionId]) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedOptions(prev => ({ ...prev, [questionId]: option }));
  };

  const handleReveal = async (questionId: string) => {
    if (!selectedOptions[questionId]) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    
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
            shadowColor: colors.shadow,
          },
        ]}
      >
        <View style={styles.cardHeaderRow}>
          <Text style={[styles.cardIndexText, { color: colors.textMuted }]}>
            Question {index + 1} of {questions.length}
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
              { color: hasSelected ? 'white' : colors.textMuted }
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
                <Feather name="bar-chart-2" size={24} color={colors.primary} />
                <Text style={{ fontSize: 20, fontFamily: 'Inter-Black', color: colors.text }}>Daily Analytics</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ backgroundColor: colors.primary + '15', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
                  <Text style={{ color: colors.primary, fontFamily: 'Inter-Bold', fontSize: 14 }}>Total {timestamps.length} Solved</Text>
                </View>
                <TouchableOpacity onPress={() => setShowAnalytics(false)} style={{ padding: 8, backgroundColor: colors.card, borderRadius: 16 }}>
                   <Feather name="x" size={20} color={colors.text} />
                </TouchableOpacity>
              </View>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {Object.keys(blocks).length === 0 ? (
                <Text style={{ color: colors.textMuted, fontFamily: 'Inter-Medium', textAlign: 'center', marginTop: 20 }}>No questions solved yet.</Text>
              ) : (
                Object.keys(blocks).sort((a, b) => Number(b) - Number(a)).map(blockTs => {
                  const date = new Date(Number(blockTs));
                  const dateStr = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
                  return (
                    <View key={blockTs} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                      <View>
                        <Text style={{ fontFamily: 'Inter-Bold', fontSize: 16, color: colors.text, marginBottom: 4 }}>{blocks[Number(blockTs)]} Questions Solved</Text>
                        <Text style={{ fontFamily: 'Inter-Medium', fontSize: 12, color: colors.textMuted }}>{dateStr}</Text>
                      </View>
                      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary + '20', alignItems: 'center', justifyContent: 'center' }}>
                         <Feather name="check-circle" size={16} color={colors.primary} />
                      </View>
                    </View>
                  );
                })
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
            onPress={() => router.back()}
          >
            <Feather name="chevron-left" size={24} color={colors.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              Prelims Unlimited Question Bank
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
              <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>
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
                isActive={language === "English"}
                activeColor={colors.primary}
              />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setLanguage("Hindi")}>
              <Pill
                label="HIN Mode"
                isActive={language === "Hindi"}
                activeColor={colors.primary}
              />
            </TouchableOpacity>
          </View>
          
          <TouchableOpacity onPress={() => setShowAnalytics(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primary + '15', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 }}>
            <Feather name="clock" size={16} color={colors.primary} />
            <Text style={{ fontFamily: 'Inter-Bold', fontSize: 13, color: colors.primary }}>History</Text>
          </TouchableOpacity>
        </View>

        {questions.length > 0 && (
          <View style={{ marginTop: 14, height: 6, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden' }}>
            <View
              style={{
                height: '100%',
                backgroundColor: '#10B981',
                width: `${(Object.keys(revealedAnswers).length / questions.length) * 100}%`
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
          <Feather name="layers" size={48} color={colors.textMuted} />
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            No active nodes have been injected into {language} arrays yet.
          </Text>
        </View>
      ) : (
        <FlatList
          data={questions}
          keyExtractor={(item) => item.id!}
          renderItem={({ item, index }) => renderCard({ item, index })}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListFooterComponent={() => {
            if (questions.length > 0 && Object.keys(revealedAnswers).length === questions.length) {
              return (
                <TouchableOpacity
                  style={{
                    backgroundColor: colors.text,
                    padding: 16,
                    borderRadius: 16,
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'center',
                    gap: 8,
                    marginTop: 10,
                  }}
                  onPress={async () => {
                    if (user?.uid) {
                       try {
                         const progressRef = doc(db, "users", user.uid, "progress", "questionBank");
                         await updateDoc(progressRef, {
                           revealedAnswers: {},
                           selectedOptions: {}
                         });
                       } catch(e) {}
                    }
                    const shuffled = [...questions].sort(() => Math.random() - 0.5);
                    setQuestions(shuffled);
                    setRevealedAnswers({});
                    setSelectedOptions({});
                  }}
                >
                  <Text style={{ fontFamily: 'Inter-Bold', color: colors.background, fontSize: 16 }}>Restart Question Bank</Text>
                  <Feather name="refresh-cw" size={20} color={colors.background} />
                </TouchableOpacity>
              );
            }
            return null;
          }}
        />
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
});
