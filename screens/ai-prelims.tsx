import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
import { useColors } from '@/hooks/useColors';
import { generateQuiz } from '@/lib/ai';
import { useApp } from '@/contexts/AppContext';
import { useAuth } from '@/contexts/AuthContext';
import { GradientButton } from '@/components/ui';
import { extractUPSCKeywords, recordUserKeywordAttendance } from '@/lib/keywords';

const Haptics = {
  impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'),
  notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'),
};

export default function AiPrelimsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const { addQuiz } = useApp();

  const [topic, setTopic] = useState(route?.params?.topic || '');
  const [numQuestions, setNumQuestions] = useState(route?.params?.count || 10);
  const [difficulty, setDifficulty] = useState('Medium');
  const [language, setLanguage] = useState('English');
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (route?.params?.topic) {
      setTopic(route.params.topic);
    }
    if (route?.params?.count) {
      setNumQuestions(route.params.count);
    }
  }, [route?.params?.topic, route?.params?.count]);

  const handleGenerate = async () => {
    if (!topic.trim()) {
      Alert.alert('Topic Required', 'Please enter a valid UPSC topic to generate MCQs.');
      return;
    }

    setIsProcessing(true);
    try {
      const questions = await generateQuiz({
        topic: topic.trim(),
        count: numQuestions,
        difficulty,
        language,
      });

      if (!questions || questions.length === 0) {
        throw new Error('Failed to generate questions. Try a different topic.');
      }

      const q = addQuiz({
        topic: `AI Prelims: ${topic.trim()}`,
        source: 'topic',
        questions,
        score: 0,
        answers: questions.map(() => null),
        completed: false,
        durationSec: 0,
      });

      if (user?.uid) {
        const kws = extractUPSCKeywords(topic.trim(), '', '', topic.trim());
        recordUserKeywordAttendance(user.uid, kws.length > 0 ? kws : [topic.trim()], 'ai_prelims').catch(console.error);
      }

      Haptics.notificationAsync();
      navigation.replace('QuizSession', { id: q.id });
    } catch (err: any) {
      Alert.alert('Generation Failed', err.message || 'An unexpected error occurred.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
        <TouchableOpacity
          onPress={() => {
            if (navigation?.canGoBack && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Tabs');
            }
          }}
          style={[styles.backBtn, { backgroundColor: colors.secondary }]}
        >
          <Feather name="arrow-left" size={20} color={colors.foreground} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.foreground }]}>AI Prelims Engine</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Topic Input */}
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>Target Topic Domain</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.card, color: colors.foreground, borderColor: colors.border }]}
            placeholder="e.g., Ocean Currents, DPSP, Monetary Policy..."
            placeholderTextColor={colors.mutedForeground}
            value={topic}
            onChangeText={setTopic}
          />
        </View>

        {/* Count Selection */}
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>Generation Array Size</Text>
          <View style={styles.row}>
            {[5, 10, 15, 20].map((num) => {
              const active = numQuestions === num;
              return (
                <TouchableOpacity
                  key={num}
                  onPress={() => setNumQuestions(num)}
                  style={[
                    styles.toggleBtn,
                    {
                      backgroundColor: active ? colors.primary : colors.card,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.toggleText, { color: active ? '#fff' : colors.mutedForeground }]}>
                    {num} MCQs
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Difficulty Selection */}
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>Complexity Matrix Framework</Text>
          <View style={styles.row}>
            {['Beginner', 'Medium', 'Advanced'].map((level) => {
              const active = difficulty === level;
              return (
                <TouchableOpacity
                  key={level}
                  onPress={() => setDifficulty(level)}
                  style={[
                    styles.toggleBtn,
                    {
                      backgroundColor: active ? colors.accent : colors.card,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.toggleText, { color: active ? '#fff' : colors.mutedForeground }]}>
                    {level}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Language Selection */}
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>Language Priority</Text>
          <View style={styles.row}>
            {['English', 'Hindi'].map((lang) => {
              const active = language === lang;
              return (
                <TouchableOpacity
                  key={lang}
                  onPress={() => setLanguage(lang)}
                  style={[
                    styles.toggleBtn,
                    {
                      backgroundColor: active ? colors.success : colors.card,
                      borderColor: active ? colors.success : colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.toggleText, { color: active ? '#fff' : colors.mutedForeground }]}>
                    {lang} Nodes
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Generate Button */}
        <View style={{ marginTop: 24 }}>
          {isProcessing ? (
            <View style={[styles.loadingBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={{ color: colors.foreground, marginTop: 12, fontWeight: '600' }}>Forging Topic Arrays...</Text>
              <Text style={{ color: colors.mutedForeground, marginTop: 4, fontSize: 12 }}>Connecting analytical logic strings dynamically.</Text>
            </View>
          ) : (
            <>
              <GradientButton label="Initiate Creation Sequence" icon="zap" onPress={handleGenerate} />
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync();
                  navigation.navigate('PdfQuiz');
                }}
                style={{
                  marginTop: 16,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  paddingVertical: 14,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                }}
              >
                <Feather name="upload-cloud" size={16} color={colors.primary} />
                <Text style={{ color: colors.foreground, fontFamily: 'Inter_600SemiBold', fontSize: 14 }}>
                  Or Convert Test Series PDF (100 Qs) →
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  scrollContent: {
    padding: 24,
    paddingBottom: 60,
  },
  section: {
    marginBottom: 24,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginBottom: 12,
  },
  input: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    fontSize: 16,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  toggleBtn: {
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    flexGrow: 1,
    alignItems: 'center',
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '700',
  },
  loadingBox: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
