import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'), notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'), selectionAsync: () => ReactNativeHapticFeedback.trigger('selection') };
import { useRoute, useNavigation } from '@react-navigation/native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Markdown from 'react-native-markdown-display';

import { Button, GradientButton, ProgressBar } from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/contexts/AuthContext';
import { extractUPSCKeywords, recordUserKeywordAttendance } from '@/lib/keywords';
import safeStorage from '@/lib/safeStorage';
import { updateTestSeriesStats, stripQuestionPrefix } from '@/lib/quiz';
export { stripQuestionPrefix };

export default function QuizSessionScreen() {
  const { user } = useAuth();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const id = route.params?.id;
  const testSeriesId = route.params?.testSeriesId;
  const directQuestion = route.params?.directQuestion;
  const resumedSession = route.params?.resumedSession;
  const { quizzes, updateQuiz } = useApp();

  const directQuiz = useMemo(() => {
    if (!directQuestion) {return null;}
    const opts: string[] = (directQuestion.options && directQuestion.options.length > 0)
      ? directQuestion.options
      : [
          directQuestion.optionA || 'Option A',
          directQuestion.optionB || 'Option B',
          directQuestion.optionC || 'Option C',
          directQuestion.optionD || 'Option D',
        ];
    let correctIdx = directQuestion.correctIndex ?? 0;
    if (typeof directQuestion.correctAnswer === 'string') {
      const c = directQuestion.correctAnswer.trim().toUpperCase();
      if (c === 'B') {correctIdx = 1;}
      else if (c === 'C') {correctIdx = 2;}
      else if (c === 'D') {correctIdx = 3;}
      else {correctIdx = 0;}
    }
    return {
      id: directQuestion.id || 'direct-mcq',
      topic: directQuestion.topic || 'Syllabus Quiz Drill',
      source: 'topic' as const,
      subject: 'UPSC Syllabus Drill',
      completed: false,
      score: 0,
      durationSec: 0,
      createdAt: Date.now(),
      questions: [
        {
          id: directQuestion.id || 'q1',
          prompt: stripQuestionPrefix(directQuestion.questionText || directQuestion.question || ''),
          options: opts,
          correctIndex: correctIdx,
          explanation: directQuestion.explanation || 'Detailed UPSC explanation.',
          subtopic: directQuestion.topic,
        },
      ],
      answers: [null],
    };
  }, [directQuestion]);

  const quiz = useMemo(() => {
    if (resumedSession) {
      return {
        id: resumedSession.id || 'resumed-quiz',
        topic: resumedSession.topic || 'Resumed Quiz',
        source: (resumedSession.source || 'pdf') as 'topic' | 'pdf',
        testSeriesId: resumedSession.testSeriesId || testSeriesId,
        questions: (resumedSession.questions || []).map((q: any) => ({
          ...q,
          prompt: stripQuestionPrefix(q.prompt || q.questionText || ''),
        })),
        answers: resumedSession.answers || [],
        score: resumedSession.score || 0,
        durationSec: resumedSession.durationSec || 0,
        createdAt: resumedSession.timestamp || Date.now(),
        completed: false,
      };
    }
    return directQuiz || quizzes.find((q) => q.id === id);
  }, [resumedSession, directQuiz, quizzes, id, testSeriesId]);

  const startedAtRef = useRef(Date.now());
  const [index, setIndex] = useState(resumedSession?.currentIndex ?? 0);
  const [selected, setSelected] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [answers, setAnswers] = useState<(number | null)[]>(
    resumedSession?.answers ?? (quiz?.answers ?? [])
  );
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (quiz && answers.length === 0) {
      setAnswers(quiz.questions.map(() => null));
    }
  }, [quiz, answers.length]);

  const promptMdStyles = useMemo(() => ({
    body: { color: colors.foreground, fontSize: 18, lineHeight: 28, fontFamily: 'Inter_600SemiBold' },
    paragraph: { marginTop: 0, marginBottom: 8 },
    strong: { fontWeight: '700' as const, color: colors.foreground },
    em: { fontStyle: 'italic' as const },
    bullet_list: { marginTop: 4, marginBottom: 8 },
    ordered_list: { marginTop: 4, marginBottom: 8 },
    list_item: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, marginVertical: 3 },
  }), [colors]);

  const explanationMdStyles = useMemo(() => ({
    body: { color: colors.foreground, fontSize: 14, lineHeight: 22, fontFamily: 'Inter_400Regular' },
    paragraph: { marginTop: 0, marginBottom: 8 },
    strong: { fontWeight: '700' as const, color: colors.primary },
    em: { fontStyle: 'italic' as const },
    bullet_list: { marginTop: 4, marginBottom: 6 },
    ordered_list: { marginTop: 4, marginBottom: 6 },
    list_item: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, marginVertical: 2 },
    heading1: { fontSize: 16, fontWeight: '700' as const, color: colors.foreground, marginTop: 8, marginBottom: 4 },
    heading2: { fontSize: 15, fontWeight: '700' as const, color: colors.foreground, marginTop: 6, marginBottom: 3 },
    heading3: { fontSize: 14, fontWeight: '700' as const, color: colors.foreground, marginTop: 4, marginBottom: 2 },
  }), [colors]);

  const reviewMdStyles = useMemo(() => ({
    body: { color: colors.foreground, fontSize: 14, lineHeight: 21, fontFamily: 'Inter_500Medium' },
    paragraph: { marginTop: 0, marginBottom: 4 },
    strong: { fontWeight: '700' as const, color: colors.foreground },
    em: { fontStyle: 'italic' as const },
  }), [colors]);

  const saveActiveSession = async (nextAnswers: (number | null)[], nextIndex: number) => {
    if (!quiz || quiz.source !== 'pdf') {return;}
    try {
      await safeStorage.setItem(
        'prepAssistActiveQuiz',
        JSON.stringify({
          id: quiz.id,
          topic: quiz.topic,
          source: quiz.source,
          testSeriesId: (quiz as any)?.testSeriesId || testSeriesId,
          questions: quiz.questions,
          answers: nextAnswers,
          currentIndex: nextIndex,
          timestamp: Date.now(),
        })
      );
    } catch (e) {
      console.warn('saveActiveSession error:', e);
    }
  };

  if (!quiz) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: colors.mutedForeground }}>Quiz not found.</Text>
      </View>
    );
  }

  const total = quiz.questions.length;
  const current = quiz.questions[index]!;

  const handleSelect = (i: number) => {
    if (revealed) {return;}
    setSelected(i);
    if (Platform.OS !== 'web')
      {Haptics.selectionAsync();}
  };

  const reveal = () => {
    if (selected === null) {return;}
    const next = [...answers];
    next[index] = selected;
    setAnswers(next);
    setRevealed(true);
    saveActiveSession(next, index);

    if (Platform.OS !== 'web') {
      Haptics.notificationAsync();
    }

    // Real-time syllabus keyword attendance recording
    if (user?.uid && current) {
      const kws = current.subtopic
        ? [current.subtopic]
        : extractUPSCKeywords(
            current.prompt || '',
            (current.options || []).join(' '),
            current.explanation || ''
          );
      if (kws.length > 0) {
        recordUserKeywordAttendance(user.uid, kws, 'quiz_series').catch((err) =>
          console.error('Error recording keyword attendance in QuizSession:', err)
        );
      }
    }
  };

  const goNext = () => {
    if (index + 1 >= total) {
      const score = answers.reduce<number>(
        (s, a, i) =>
          a !== null && a === quiz.questions[i]!.correctIndex ? s + 1 : s,
        0,
      );
      const dur = (Date.now() - startedAtRef.current) / 1000;
      const acc = Math.round((score / total) * 100);

      const targetSeriesId = (quiz as any)?.testSeriesId || testSeriesId;

      if (!directQuiz && updateQuiz) {
        updateQuiz(quiz.id, {
          answers,
          score,
          durationSec: dur,
          completed: true,
          testSeriesId: targetSeriesId,
        });
      }

      if (user?.uid && targetSeriesId) {
        updateTestSeriesStats(user.uid, targetSeriesId, score, acc).catch((err) => {
          console.warn('Failed to update test series stats:', err);
        });
      }

      setFinished(true);
      safeStorage.removeItem('prepAssistActiveQuiz').catch(() => {});
      if (Platform.OS !== 'web')
        {Haptics.notificationAsync();}
      return;
    }
    const nextIdx = index + 1;
    setIndex(nextIdx);
    setSelected(null);
    setRevealed(false);
    saveActiveSession(answers, nextIdx);
  };

  const exit = () => {
    if (!finished && answers.some((a) => a !== null)) {
      Alert.alert(
        'Exit Quiz?',
        'Do you want to save your progress and resume later?',
        [
          {
            text: 'Save & Exit',
            onPress: async () => {
              await saveActiveSession(answers, index);
              if (navigation?.canGoBack && navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.navigate('Tabs');
              }
            },
          },
          {
            text: 'Discard & Exit',
            style: 'destructive',
            onPress: async () => {
              await safeStorage.removeItem('prepAssistActiveQuiz');
              if (navigation?.canGoBack && navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.navigate('Tabs');
              }
            },
          },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
      return;
    }

    if (navigation?.canGoBack && navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('Tabs');
    }
  };

  if (finished) {
    const score = answers.reduce<number>(
      (s, a, i) =>
        a !== null && a === quiz.questions[i]!.correctIndex ? s + 1 : s,
      0,
    );
    const acc = Math.round((score / total) * 100);
    const accColor =
      acc >= 70 ? colors.success : acc >= 50 ? colors.warning : colors.destructive;
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          paddingTop: insets.top + 12,
        }}
      >
        <View style={[styles.topBar, { justifyContent: 'flex-end' }]}>
          <Pressable
            onPress={exit}
            hitSlop={10}
            style={[styles.iconBtn, { backgroundColor: colors.secondary }]}
          >
            <Feather name="x" size={18} color={colors.foreground} />
          </Pressable>
        </View>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20 }}
        >
          <View style={{ alignItems: 'center', paddingBottom: 24 }}>
            <View
              style={{
                width: 96,
                height: 96,
                borderRadius: 999,
                backgroundColor: accColor + '18',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
              }}
            >
              <Feather
                name={acc >= 70 ? 'award' : acc >= 50 ? 'check' : 'alert-circle'}
                size={40}
                color={accColor}
              />
            </View>
            <Text
              style={{
                color: colors.foreground,
                fontFamily: 'Inter_800ExtraBold',
                fontSize: 28,
                letterSpacing: -0.8,
              }}
            >
              {score} / {total}
            </Text>
            <Text
              style={{
                color: accColor,
                fontFamily: 'Inter_600SemiBold',
                fontSize: 16,
                marginTop: 4,
              }}
            >
              {acc}% accuracy
            </Text>
            <Text
              style={{
                color: colors.mutedForeground,
                fontSize: 13,
                marginTop: 4,
              }}
            >
              {quiz.topic}
            </Text>
          </View>

          <Text
            style={{
              color: colors.foreground,
              fontFamily: 'Inter_700Bold',
              fontSize: 18,
              marginBottom: 12,
              letterSpacing: -0.3,
            }}
          >
            Review
          </Text>
          <View style={{ gap: 10, paddingBottom: 32 }}>
            {quiz.questions.map((q: any, i: number) => {
              const ans = answers[i];
              const correct = ans === q.correctIndex;
              return (
                <View
                  key={q.id}
                  style={{
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth: 1,
                    borderRadius: 18,
                    padding: 14,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 999,
                        backgroundColor:
                          (correct ? colors.success : colors.destructive) + '18',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Feather
                        name={correct ? 'check' : 'x'}
                        size={12}
                        color={correct ? colors.success : colors.destructive}
                      />
                    </View>
                    <Text
                      style={{
                        color: colors.mutedForeground,
                        fontFamily: 'Inter_700Bold',
                        fontSize: 12,
                      }}
                    >
                      Q{i + 1}
                    </Text>
                  </View>
                  <Markdown style={reviewMdStyles}>
                    {stripQuestionPrefix(q.prompt)}
                  </Markdown>
                  <Text
                    style={{
                      color: colors.success,
                      fontFamily: 'Inter_600SemiBold',
                      fontSize: 13,
                      marginTop: 6,
                    }}
                  >
                    Answer: {q.options[q.correctIndex]}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={{ gap: 12, paddingBottom: insets.bottom + 16 }}>
            <Pressable
              onPress={() => {
                setIndex(0);
                setSelected(null);
                setRevealed(false);
                setAnswers(quiz.questions.map(() => null));
                setFinished(false);
                startedAtRef.current = Date.now();
                if (Platform.OS !== 'web') Haptics.notificationAsync();
              }}
              style={({ pressed }) => ({
                transform: pressed ? [{ scale: 0.98 }] : [],
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                paddingVertical: 14,
                borderRadius: 16,
                borderWidth: 1.5,
                borderColor: colors.primary,
                backgroundColor: colors.primary + '12',
              })}
            >
              <Feather name="rotate-ccw" size={16} color={colors.primary} />
              <Text style={{ color: colors.primary, fontFamily: 'Inter_700Bold', fontSize: 15 }}>
                Re-attempt Paper (Free)
              </Text>
            </Pressable>
            <GradientButton label="Done" icon="check" onPress={exit} />
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingTop: insets.top + 12,
      }}
    >
      <View style={styles.topBar}>
        <Pressable
          onPress={exit}
          hitSlop={10}
          style={[styles.iconBtn, { backgroundColor: colors.secondary }]}
        >
          <Feather name="x" size={18} color={colors.foreground} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text
            style={{
              color: colors.mutedForeground,
              fontFamily: 'Inter_600SemiBold',
              fontSize: 12,
              textAlign: 'center',
            }}
          >
            {index + 1} of {total}
          </Text>
          <View style={{ marginTop: 6, paddingHorizontal: 24 }}>
            <ProgressBar value={index + 1} max={total} />
          </View>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: 24,
          paddingTop: 24,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ marginBottom: 20 }}>
          <Text
            style={{
              color: colors.primary,
              fontFamily: 'Inter_700Bold',
              fontSize: 12,
              letterSpacing: 0.6,
              textTransform: 'uppercase',
              marginBottom: 8,
            }}
          >
            Question {index + 1} {current.subtopic ? `· ${current.subtopic}` : ''}
          </Text>
          <Markdown style={promptMdStyles}>
            {stripQuestionPrefix(current.prompt)}
          </Markdown>
        </View>

        <View style={{ gap: 10 }}>
          {current.options.map((opt: string, i: number) => {
            const isSelected = selected === i;
            const isCorrect = i === current.correctIndex;
            const showCorrect = revealed && isCorrect;
            const showWrong = revealed && isSelected && !isCorrect;
            const borderColor = showCorrect
              ? colors.success
              : showWrong
                ? colors.destructive
                : isSelected
                  ? colors.primary
                  : colors.border;
            const bg = showCorrect
              ? colors.success + '12'
              : showWrong
                ? colors.destructive + '12'
                : isSelected
                  ? colors.primary + '10'
                  : colors.card;
            return (
              <Pressable
                key={i}
                onPress={() => handleSelect(i)}
                disabled={revealed}
                style={({ pressed }) => [
                  styles.option,
                  {
                    borderColor,
                    backgroundColor: bg,
                    transform: pressed && !revealed ? [{ scale: 0.99 }] : [],
                  },
                ]}
              >
                <View
                  style={[
                    styles.optionMarker,
                    {
                      borderColor,
                      backgroundColor: isSelected || showCorrect
                        ? showCorrect
                          ? colors.success
                          : showWrong
                            ? colors.destructive
                            : colors.primary
                        : 'transparent',
                    },
                  ]}
                >
                  {showCorrect ? (
                    <Feather name="check" size={12} color="#fff" />
                  ) : showWrong ? (
                    <Feather name="x" size={12} color="#fff" />
                  ) : isSelected ? (
                    <View
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 999,
                        backgroundColor: '#fff',
                      }}
                    />
                  ) : (
                    <Text
                      style={{
                        color: colors.mutedForeground,
                        fontFamily: 'Inter_600SemiBold',
                        fontSize: 11,
                      }}
                    >
                      {String.fromCharCode(65 + i)}
                    </Text>
                  )}
                </View>
                <Text
                  style={{
                    flex: 1,
                    color: colors.foreground,
                    fontFamily: isSelected ? 'Inter_600SemiBold' : 'Inter_500Medium',
                    fontSize: 15,
                    lineHeight: 22,
                  }}
                >
                  {opt}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {revealed && (() => {
          const isAnswerCorrect = selected === current.correctIndex;
          const bg = isAnswerCorrect ? colors.success + '10' : colors.destructive + '10';
          const border = isAnswerCorrect ? colors.success + '30' : colors.destructive + '30';
          const color = isAnswerCorrect ? colors.success : colors.destructive;

          return (
          <View
            style={{
              marginTop: 20,
              padding: 16,
              borderRadius: 16,
              backgroundColor: bg,
              borderWidth: 1,
              borderColor: border,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                marginBottom: 12,
              }}
            >
              <Feather name={isAnswerCorrect ? 'check-circle' : 'x-circle'} size={16} color={color} />
              <Text
                style={{
                  color: color,
                  fontFamily: 'Inter_700Bold',
                  fontSize: 14,
                  letterSpacing: 0.4,
                  textTransform: 'uppercase',
                }}
              >
                {isAnswerCorrect ? 'Correct!' : 'Incorrect'}
              </Text>
            </View>

            {!isAnswerCorrect && (
              <View style={{ marginBottom: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.destructive + '20' }}>
                <Text style={{ fontSize: 13, color: colors.destructive, fontFamily: 'Inter_600SemiBold', marginBottom: 4 }}>
                  The correct answer is:
                </Text>
                <Text style={{ fontSize: 14, color: colors.foreground, fontFamily: 'Inter_500Medium' }}>
                  {String.fromCharCode(65 + current.correctIndex)}. {current.options[current.correctIndex]}
                </Text>
              </View>
            )}

            <Text
              style={{
                color: colors.primary,
                fontFamily: 'Inter_700Bold',
                fontSize: 12,
                letterSpacing: 0.5,
                textTransform: 'uppercase',
                marginBottom: 6,
              }}
            >
              AI Detailed Explanation
            </Text>
            <Markdown style={explanationMdStyles}>
              {current.explanation}
            </Markdown>
          </View>
          );
        })()}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: 20,
          paddingBottom: insets.bottom + 16,
          paddingTop: 8,
        }}
      >
        {revealed ? (
          <GradientButton
            label={index + 1 >= total ? 'See results' : 'Next question'}
            icon="arrow-right"
            onPress={goNext}
          />
        ) : (
          <Button
            label="Submit answer"
            onPress={reveal}
            disabled={selected === null}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 12,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  optionMarker: {
    width: 28,
    height: 28,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
