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
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { collection, query, where, limit, getDocs, Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";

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

  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [language, setLanguage] = useState<"English" | "Hindi">("English");
  
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    
    (async () => {
      try {
        let q;
        if (language === 'Hindi') {
          q = query(
            collection(db, "question_bank"),
            where("language", "==", "Hindi"),
            limit(50)
          );
        } else {
          q = query(
            collection(db, "question_bank"),
            limit(250)
          );
        }

        const snap = await getDocs(q);
        let data = snap.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Question[];
        
        data = data.filter(q => {
            const docLang = q.language || 'English';
            return docLang === language;
        });

        data = data.sort(() => Math.random() - 0.5).slice(0, 50);

        if (mounted) {
          setQuestions(data);
        }
      } catch (err) {
        console.error("Failed to fetch global questions:", err);
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [language]);

  const handleSelectOption = (questionId: string, option: string) => {
    if (revealedAnswers[questionId]) return; 
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedOptions(prev => ({ ...prev, [questionId]: option }));
  };

  const handleReveal = (questionId: string) => {
    if (!selectedOptions[questionId]) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setRevealedAnswers(prev => ({ ...prev, [questionId]: true }));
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

  const renderCard = ({ item }: { item: Question }) => {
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
          <View>
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              Global Question Bank
            </Text>
            <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>
              Adaptive Quiz Engine
            </Text>
          </View>
        </View>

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
          renderItem={renderCard}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}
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
    fontSize: 24,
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
});
