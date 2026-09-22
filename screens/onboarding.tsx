import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'react-native-linear-gradient';
import Feather from 'react-native-vector-icons/Feather';
import { useNavigation, CommonActions } from '@react-navigation/native';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'), notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'), selectionAsync: () => ReactNativeHapticFeedback.trigger('selection') };
import AsyncStorage from '@/lib/safeStorage';
import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';

interface Slide {
  title: string;
  description: string;
  visual: () => React.ReactNode;
}

export default function OnboardingScreen() {
  const { user, loading: authLoading } = useAuth();
  const [currentIndex, setCurrentIndex] = useState(0);
  const navigation = useNavigation<any>();
  const colors = useColors();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const activeUser = user || auth.currentUser;
    if (activeUser && !authLoading) {
      AsyncStorage.setItem('hasCompletedOnboarding', 'true').catch(() => {});
      navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Tabs' }] }));
    }
  }, [user, authLoading, navigation]);

  const handleFinish = async () => {
    try {
      if (Haptics && Haptics.notificationAsync) {
        await Haptics.notificationAsync();
      }
      await AsyncStorage.setItem('hasCompletedOnboarding', 'true');
    } catch (e) {
      console.error('Error setting onboarding completed flag:', e);
    } finally {
      navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Login' }] }));
    }
  };

  const handleNext = () => {
    Haptics.impactAsync();
    if (currentIndex < slides.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      handleFinish();
    }
  };

  const handleSkip = () => {
    Haptics.impactAsync();
    handleFinish();
  };

  const slides: Slide[] = [
    {
      title: 'Interactive Prelims Practice',
      description: 'Test your preparation with exam-grade prelims questions, detailed explanations, and real-time performance analytics.',
      visual: () => (
        <LinearGradient
          colors={['#EEF2F6', '#E0E7FF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.visualBox}
        >
          <View style={[s.cardMock, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <View style={s.cardHeaderRow}>
              <Text style={[s.cardMockTag, { backgroundColor: '#EEF2F6', color: colors.foreground }]}>POLITY DRILL</Text>
              <Text style={[s.cardMockTag, { backgroundColor: '#DCFCE7', color: '#166534' }]}>PASSED</Text>
            </View>
            <View style={s.cardScoreRow}>
              <View>
                <Text style={s.scoreTitle}>SCORE</Text>
                <Text style={[s.scoreValue, { color: colors.primary }]}>142/200</Text>
              </View>
              <View style={[s.dividerVertical, { backgroundColor: colors.border }]} />
              <View>
                <Text style={s.scoreTitle}>ACCURACY</Text>
                <Text style={[s.scoreValue, { color: '#166534' }]}>71.0%</Text>
              </View>
            </View>

            {/* Custom Progress Bar */}
            <View style={s.progressContainer}>
              <View style={s.progressBarTrack}>
                <LinearGradient
                  colors={['#4F39F6', '#06B6D4']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[s.progressBarFill, { width: '71%' }]}
                />
              </View>
              <Text style={s.progressPercentText}>71% target achieved</Text>
            </View>

            <View style={[s.aiSuggestionBox, { backgroundColor: colors.primary + '10' }]}>
              <Feather name="cpu" size={12} color={colors.primary} />
              <Text style={[s.aiSuggestionText, { color: colors.foreground }]} numberOfLines={1}>
                Focus: <Text style={{ fontWeight: '600' }}>Directive Principles (Part IV)</Text>
              </Text>
            </View>
          </View>
        </LinearGradient>
      ),
    },
    {
      title: 'AI Mains Evaluation',
      description: 'Upload photos of your handwritten answers for structural feedback, essay scoring, and UPSC syllabus alignment analysis.',
      visual: () => (
        <LinearGradient
          colors={['#EEF2F6', '#FAE8FF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.visualBox}
        >
          <View style={[s.cardMock, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <View style={s.cardHeaderRow}>
              <Text style={[s.cardMockTag, { backgroundColor: '#F3E8FF', color: '#6B21A8' }]}>GS II • MAINS</Text>
              <View style={s.ratingBadge}>
                <Feather name="star" size={10} color="#F59E0B" />
                <Text style={s.ratingText}>68/100</Text>
              </View>
            </View>
            <Text style={[s.articleMockTitle, { color: colors.foreground }]} numberOfLines={1}>
              Topic: Federalism Challenges & Prospects
            </Text>

            {/* Simulated Manuscript Lines */}
            <View style={s.manuscriptContainer}>
              <View style={s.manuscriptLine} />
              <View style={[s.manuscriptLine, { width: '80%' }]} />
              <View style={[s.feedbackCallout, { borderColor: '#F59E0B' }]}>
                <Feather name="alert-circle" size={10} color="#D97706" />
                <Text style={s.feedbackCalloutText} numberOfLines={1}>✗ Add landmark case laws on Article 356.</Text>
              </View>
            </View>
          </View>
        </LinearGradient>
      ),
    },
    {
      title: 'Smart Notes & Quizzes',
      description: 'Create study folders synced to the cloud and instantly generate customized quizzes directly from your reading materials.',
      visual: () => (
        <LinearGradient
          colors={['#EEF2F6', '#E0F2FE']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.visualBox}
        >
          <View style={[s.cardMock, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <View style={s.cardHeaderRow}>
              <Text style={[s.cardMockTag, { backgroundColor: '#E0F2FE', color: '#0369A1' }]}>UPSC STUDY FOLDER</Text>
              <View style={s.syncIndicator}>
                <Feather name="cloud-drizzle" size={10} color="#166534" />
                <Text style={s.syncText}>SYNCED</Text>
              </View>
            </View>

            <View style={s.notesListMock}>
              <View style={s.notesItemMock}>
                <Feather name="file-text" size={12} color={colors.primary} />
                <Text style={[s.notesItemTitle, { color: colors.foreground }]} numberOfLines={1}>Laxmikanth Notes.pdf</Text>
                <Feather name="check" size={12} color="#166534" />
              </View>

              <View style={s.arrowDivider}>
                <Feather name="arrow-down" size={12} color={colors.primary} />
              </View>

              <TouchableOpacity style={[s.quizGenBtn, { backgroundColor: colors.primary }]} disabled>
                <Feather name="zap" size={10} color="#fff" />
                <Text style={s.quizGenBtnText}>Generate Custom Quiz</Text>
              </TouchableOpacity>
            </View>
          </View>
        </LinearGradient>
      ),
    },
    {
      title: 'GS Current Affairs',
      description: 'Stay updated with daily UPSC briefs, editorial summaries, and core GS syllabus mappings compiled by experts.',
      visual: () => (
        <LinearGradient
          colors={['#EEF2F6', '#FEF3C7']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.visualBox}
        >
          <View style={[s.cardMock, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <View style={s.cardHeaderRow}>
              <Text style={[s.cardMockTag, { backgroundColor: '#FEF3C7', color: '#92400E' }]}>DAILY SUMMARY • GS PAPER III</Text>
              <Text style={s.readTimeText}>5 min read</Text>
            </View>
            <Text style={[s.articleMockTitle, { color: colors.foreground }]}>
              Solar Grid Integration & Energy Storage Goals
            </Text>
            <Text style={[s.articleMockSummary, { color: colors.mutedForeground }]} numberOfLines={2}>
              New ministerial directives emphasize clean grid integration and domestic solar storage cell manufacturing...
            </Text>

            {/* Custom Syllabus Tags */}
            <View style={s.syllabusTagRow}>
              <View style={s.syllabusTag}><Text style={s.syllabusTagText}>Infrastructure</Text></View>
              <View style={s.syllabusTag}><Text style={s.syllabusTagText}>Renewable Energy</Text></View>
            </View>
          </View>
        </LinearGradient>
      ),
    },
  ];

  return (
    <View style={[s.root, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      {/* Brand Hero Banner */}
      <View style={{ width: '100%', paddingTop: Math.max(insets.top, 20) + 32, paddingBottom: 72, alignItems: 'center', paddingHorizontal: 28 }}>
        <LinearGradient
          colors={['#4F39F6', '#5B8DEF', '#06B6D4']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <Image
          source={require('@/assets/images/brand-logo-new.png')}
          style={s.logo}
        />
        <Text style={s.brand}>PrepAssist</Text>
        <Text style={s.heroSub}>UPSC Preparation Platform</Text>
      </View>

      {/* Slide Content White Card Container */}
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 24, gap: 16, paddingBottom: Math.max(40, insets.bottom + 20) }}
        >
          {/* Mock Visual */}
          {(slides[currentIndex] || slides[0])?.visual?.()}

          {/* Texts */}
          <View style={s.textContainer}>
            <Text style={[s.slideTitle, { color: colors.foreground }]}>
              {(slides[currentIndex] || slides[0])?.title}
            </Text>
            <Text style={[s.slideDesc, { color: colors.mutedForeground }]}>
              {(slides[currentIndex] || slides[0])?.description}
            </Text>
          </View>

          {/* Dots Indicator */}
          <View style={s.dotsRow}>
            {slides.map((_, index) => (
              <View
                key={index}
                style={[
                  s.dot,
                  { backgroundColor: colors.border },
                  index === currentIndex && [s.activeDot, { backgroundColor: colors.primary }],
                ]}
              />
            ))}
          </View>

          {/* Navigation Action Buttons */}
          <View style={s.actionRow}>
            {currentIndex < slides.length - 1 ? (
              <TouchableOpacity style={s.skipBtn} onPress={handleSkip}>
                <Text style={[s.skipBtnText, { color: colors.mutedForeground }]}>Skip</Text>
              </TouchableOpacity>
            ) : (
              <View style={s.skipBtn} />
            )}

            <TouchableOpacity
              style={[s.nextBtn, { backgroundColor: colors.primary }]}
              onPress={handleNext}
            >
              <Text style={s.nextBtnText}>
                {currentIndex === slides.length - 1 ? 'Get Started' : 'Next'}
              </Text>
              <Feather
                name={currentIndex === slides.length - 1 ? 'arrow-right' : 'chevron-right'}
                size={16}
                color="#fff"
              />
            </TouchableOpacity>
          </View>

        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
  },
  hero: {
    width: '100%',
    paddingHorizontal: 28,
    alignItems: 'center',
  },
  logo: {
    width: 48,
    height: 48,
    resizeMode: 'contain',
    marginBottom: 8,
  },
  brand: {
    color: '#fff',
    fontSize: 32,
    letterSpacing: -1,
  },
  heroSub: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 14,
    marginTop: 4,
  },
  card: {
    flex: 1,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -20,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  visualBox: {
    height: 200,
    width: '100%',
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  cardMock: {
    width: '90%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    gap: 6,
  },
  cardMockTag: {
    fontSize: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
    flexShrink: 1,
  },
  cardScoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginVertical: 6,
  },
  scoreTitle: {
    fontSize: 8,
    color: '#64748B',
    textAlign: 'center',
  },
  scoreValue: {
    fontSize: 20,
    textAlign: 'center',
    marginTop: 2,
  },
  dividerVertical: {
    width: 1,
    height: 28,
  },
  progressContainer: {
    marginTop: 6,
    marginBottom: 8,
    gap: 4,
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
    width: '100%',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressPercentText: {
    fontSize: 8,
    color: '#64748B',
    textAlign: 'right',
  },
  aiSuggestionBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 6,
    borderRadius: 8,
    marginTop: 4,
    gap: 6,
  },
  aiSuggestionText: {
    fontSize: 9,
    flex: 1,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#FEF3C7',
  },
  ratingText: {
    fontSize: 9,
    color: '#B45309',
  },
  articleMockTitle: {
    fontSize: 12,
    marginBottom: 4,
  },
  articleMockSummary: {
    fontSize: 10,
    lineHeight: 13,
  },
  readTimeText: {
    fontSize: 8,
    color: '#64748B',
  },
  manuscriptContainer: {
    marginTop: 8,
    gap: 6,
  },
  manuscriptLine: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#F1F5F9',
    width: '100%',
  },
  feedbackCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    backgroundColor: '#FFFBEB',
    marginTop: 4,
  },
  feedbackCalloutText: {
    fontSize: 9,
    color: '#B45309',
    flex: 1,
  },
  syncIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  syncText: {
    fontSize: 8,
    color: '#166534',
  },
  notesListMock: {
    gap: 6,
    marginTop: 2,
  },
  notesItemMock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  notesItemTitle: {
    fontSize: 11,
    flex: 1,
  },
  arrowDivider: {
    alignItems: 'center',
    marginVertical: 2,
  },
  quizGenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  quizGenBtnText: {
    fontSize: 10,
    color: '#fff',
  },
  syllabusTagRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },
  syllabusTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: '#F1F5F9',
  },
  syllabusTagText: {
    fontSize: 8,
    color: '#475569',
  },
  textContainer: {
    alignItems: 'center',
    marginBottom: 8,
    gap: 8,
  },
  slideTitle: {
    fontSize: 22,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  slideDesc: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginVertical: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  activeDot: {
    width: 18,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  skipBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    minWidth: 70,
  },
  skipBtnText: {
    fontSize: 15,
    },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 20,
    gap: 6,
    height: 48,
  },
  nextBtnText: {
    fontSize: 15,
    color: '#fff',
  },
});
