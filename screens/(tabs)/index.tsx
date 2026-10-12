import Feather from 'react-native-vector-icons/Feather';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { LinearGradient } from 'react-native-linear-gradient';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import React, { useMemo } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  BackHandler,
  TouchableOpacity,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import FlashcardCarousel from '@/components/FlashcardCarousel';
import ReelsCarousel from '@/components/ReelsCarousel';
import { Card, Pill, ProgressBar } from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';
import { formatBytes } from '@/lib/cloud_notes';
import { calculateStorageLimit } from '@/lib/credits';

const TOOL_CATEGORIES = [
  { id: 'all', label: 'All Tools' },
  { id: 'practice', label: 'Drills & Practice' },
  { id: 'mains', label: 'Mains & Essay' },
  { id: 'tools', label: 'Accelerators' },
] as const;

type ToolCategory = typeof TOOL_CATEGORIES[number]['id'];

const QUICK_ACTIONS = [
  {
    id: 'quiz',
    title: 'AI Prelims Engine',
    subtitle: 'Generate adaptive UPSC standard MCQs with citations',
    icon: 'disc' as const,
    iconFamily: 'ion' as const,
    color: '#D97706',
    category: 'practice' as const,
    badge: 'ADAPTIVE',
    route: 'AiPrelims' as const,
  },
  {
    id: 'pdf-quiz',
    title: 'Test Series to Quiz',
    subtitle: 'Extract interactive MCQs directly from coaching PDFs',
    icon: 'document-attach' as const,
    iconFamily: 'ion' as const,
    color: '#059669',
    category: 'practice' as const,
    badge: 'PDF OCR',
    route: 'PdfQuiz' as const,
  },
  {
    id: 'mains-bank',
    title: 'Mains Answer Bank',
    subtitle: 'Exemplary topper answers & structured model solutions',
    icon: 'library' as const,
    iconFamily: 'ion' as const,
    color: '#0284C7',
    category: 'mains' as const,
    badge: 'MODEL GS',
    route: 'MainsBank' as const,
  },
  {
    id: 'xray',
    title: 'X-Ray Reader',
    subtitle: 'Scan standard books & isolate high-yield concepts',
    icon: 'scan' as const,
    iconFamily: 'ion' as const,
    color: '#DB2777',
    category: 'tools' as const,
    badge: 'SCANNER',
    route: 'Xray' as const,
  },
  {
    id: 'mentor',
    title: 'AI Mentor',
    subtitle: 'Real-time UPSC strategy, doubt solving & motivation',
    icon: 'chatbubbles' as const,
    iconFamily: 'ion' as const,
    color: '#7C3AED',
    category: 'tools' as const,
    badge: '24/7 AI',
    route: 'AiMentor' as const,
  },
  {
    id: 'courses',
    title: 'Courses & Lectures',
    subtitle: 'Comprehensive video curriculum & foundation modules',
    icon: 'play-circle' as const,
    iconFamily: 'ion' as const,
    color: '#2563EB',
    category: 'tools' as const,
    badge: 'LECTURES',
    route: 'Courses' as const,
  },
  {
    id: 'calendar',
    title: 'Study Calendar',
    subtitle: 'Mission schedules, revision alerts & countdowns',
    icon: 'calendar' as const,
    iconFamily: 'ion' as const,
    color: '#0D9488',
    category: 'tools' as const,
    badge: 'PLANNER',
    route: 'Calendar' as const,
  },
  {
    id: 'evaluate',
    title: 'AI Mains Evaluation',
    subtitle: 'Capture handwritten answers & get instant rubric grading',
    icon: 'document-text' as const,
    iconFamily: 'ion' as const,
    color: '#4F46E5',
    category: 'mains' as const,
    badge: 'FLAGSHIP',
    route: 'EvaluateMains' as const,
  },
];

export default function HomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const isWeb = Platform.OS === 'web';
  const { profile } = useAuth();
  const { userName, setUserName, targetExam, streakDays, evaluations, quizzes, weeklyStudyData, dataVolumeBytes } =
    useApp();

  const [selectedToolCategory, setSelectedToolCategory] = React.useState<ToolCategory>('all');

  const credits = profile?.credits ?? 0;
  const userTier = (profile?.tier || 'free').toLowerCase();
  const userStorageLimit = calculateStorageLimit(profile);
  const hasCloudNotes = userStorageLimit > 0 || !!profile?.hasCloudNotes || userTier === 'ultimate' || userTier === 'pro';

  React.useEffect(() => {
    if (profile?.fullName && profile.fullName !== userName) {
      setUserName(profile.fullName);
    }
  }, [profile?.fullName, setUserName, userName]);

  useFocusEffect(
    React.useCallback(() => {
      if (Platform.OS !== 'android') {return;}

      const onBackPress = () => {
        if (navigation.isFocused() && !navigation.canGoBack()) {
          BackHandler.exitApp();
          return true;
        }
        return false;
      };

      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        onBackPress
      );

      return () => subscription.remove();
    }, [navigation])
  );

  const stats = useMemo(() => {
    const completedQuizzes = (quizzes || []).filter((q) => q.completed);
    const accuracySum = completedQuizzes.reduce(
      (s, q) => s + (q.questions?.length ? (Number(q.score) || 0) / q.questions.length : 0),
      0,
    );
    const accuracy = completedQuizzes.length
      ? Math.round((accuracySum / completedQuizzes.length) * 100)
      : 0;
    const avgEval = (evaluations || []).length
      ? Math.round(
        ((evaluations || []).reduce(
          (s, e) => s + ((Number(e.totalScore) || 0) / (Number(e.maxScore) || 1)) * 100,
          0,
        ) /
          (evaluations || []).length) *
        10,
      ) / 10
      : 0;

    // Create an interesting "Neural Sync" score based on accuracy, eval, and streak
    const baseSync = 45;
    const dynamicSync = Math.min(100, Math.round(baseSync + ((Number(accuracy) || 0) * 0.3) + ((Number(avgEval) || 0) * 0.3) + (Number(streakDays) || 0)));

    // Extract focus year or objective
    const yearMatch = (targetExam || '').match(/\d{4}/);
    const focusArea = yearMatch ? yearMatch[0] : 'Prelims';

    // Total AI missions completed
    const totalMissions = (evaluations || []).length + completedQuizzes.length;

    return {
      neuralSync: `${Number.isNaN(dynamicSync) ? 0 : dynamicSync}%`,
      missions: totalMissions.toString(),
      focusArea,
      accuracy,
      avgEval,
    };
  }, [evaluations, quizzes, streakDays, targetExam]);

  const recentActivity = useMemo(() => {
    type Item = {
      id: string;
      title: string;
      subtitle: string;
      icon: React.ComponentProps<typeof Feather>['name'];
      color: string;
      time: number;
    };
    const items: Item[] = [];
    (evaluations || []).slice(0, 5).forEach((e) => {
      items.push({
        id: 'eval-' + e.id,
        title: `${e.paper} · ${e.totalScore}/${e.maxScore}`,
        subtitle: (e.question || '').slice(0, 70),
        icon: 'edit-3',
        color: '#06B6D4',
        time: e.createdAt,
      });
    });
    (quizzes || []).slice(0, 5).forEach((q) => {
      if (!q.completed) {return;}
      items.push({
        id: 'quiz-' + q.id,
        title: `${q.topic} · ${q.score}/${(q.questions || []).length}`,
        subtitle: `Prelims drill · ${Math.round(q.durationSec || 0)}s`,
        icon: 'zap',
        color: '#F59E0B',
        time: q.createdAt,
      });
    });
    return items.sort((a, b) => b.time - a.time).slice(0, 4);
  }, [evaluations, quizzes]);

  const weeklyData = useMemo(() => {
    const days = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const result = [];
    const today = new Date();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const dateStr = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

      const found = (weeklyStudyData || []).find(w => w.dateStr === dateStr);
      result.push({
        label: days[d.getDay()],
        value: found ? found.studyMinutes : 0,
        isToday: i === 0,
      });
    }
    return result;
  }, [weeklyStudyData]);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
      {/* Safe area top fill */}
      <View style={{ height: insets.top, backgroundColor: colors.background }} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: insets.bottom + (isWeb ? 110 : 100),
        }}
      >
        {/* Header */}
        <View style={styles.header}>
          {/* Top Row: User Greeting & Account Actions */}
          <View style={styles.headerTopRow}>
            <View style={styles.greetingContainer}>
              <Text style={[styles.greetingLabel, { color: colors.mutedForeground }]}>
                {greeting()},
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.userNameText, { color: colors.foreground }]}
              >
                {userName}
              </Text>
            </View>

            <View style={styles.headerTopActions}>
              <Pressable
                onPress={() => navigation.navigate('CreditLedger' as any)}
                style={({ pressed }) => [
                  styles.creditPill,
                  { 
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    transform: [{ scale: pressed ? 0.95 : 1 }] 
                  },
                ]}
              >
                <Feather name="zap" size={12} color="#F59E0B" />
                <Text style={[styles.creditPillText, { color: colors.foreground }]}>
                  {credits}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => navigation.navigate('Profile')}
                style={({ pressed }) => [
                  styles.avatarPressable,
                  { transform: [{ scale: pressed ? 0.94 : 1 }] },
                ]}
              >
                <View style={[styles.avatarCircle, { backgroundColor: colors.foreground }]}>
                  <Text style={[styles.avatarInitial, { color: colors.background }]}>
                    {userName ? userName.charAt(0).toUpperCase() : 'U'}
                  </Text>
                </View>
              </Pressable>
            </View>
          </View>

          {/* Bottom Row: Target Exam Headline & Cloud Storage Pill */}
          <View style={styles.headerBottomRow}>
            <View style={styles.targetExamWrap}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.8}
                style={[styles.targetExamTitle, { color: colors.foreground }]}
              >
                {targetExam}
              </Text>
            </View>

            {hasCloudNotes && (() => {
              const limitBytes = userStorageLimit;
              const usageRatio = limitBytes > 0 ? (dataVolumeBytes / limitBytes) : 0;

              let themeColor = { bg: colors.card, border: colors.border, iconText: colors.mutedForeground, text: colors.foreground };
              if (usageRatio >= 1.0) {
                themeColor = { bg: '#FEF2F2', border: '#FECACA', iconText: '#EF4444', text: '#B91C1C' };
              } else if (usageRatio >= 0.75) {
                themeColor = { bg: '#FEFCE8', border: '#FEF08A', iconText: '#F59E0B', text: '#B45309' };
              }

              return (
                <Pressable
                  onPress={() => navigation.navigate('CloudVault' as any)}
                  style={({ pressed }) => [
                    styles.vaultChip,
                    {
                      backgroundColor: themeColor.bg,
                      borderColor: themeColor.border,
                      transform: [{ scale: pressed ? 0.95 : 1 }],
                    },
                  ]}
                >
                  <Feather name="cloud" size={12} color={themeColor.iconText} />
                  <Text style={[styles.vaultChipText, { color: themeColor.text }]}>
                    {formatBytes(dataVolumeBytes)} / {limitBytes > 0 ? formatBytes(limitBytes) : '0 B'}
                  </Text>
                </Pressable>
              );
            })()}
          </View>
        </View>

        {/* Hero Flagship AI Hub */}
        <View style={styles.heroWrapper}>
          <View style={styles.heroCard}>
            <LinearGradient
              colors={['#312E81', '#4338CA', '#0284C7']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFillObject}
            />

            {/* Ambient Lighting Orbs */}
            <View style={styles.heroGlow1} />
            <View style={styles.heroGlow2} />



            <View style={styles.heroBody}>
              <Text style={styles.heroTitle}>Master the syllabus. Own your rank.</Text>
              <Text style={styles.heroSubtitle}>
                Precision answer evaluation, high-yield syllabus synthesis, and targeted Prelims drills.
              </Text>
            </View>

            <View style={styles.heroStats}>
              <View style={styles.heroStatCol}>
                <Text style={styles.heroStatLabel}>READINESS</Text>
                <Text style={styles.heroStatValue}>{stats.neuralSync}</Text>
              </View>
              <View style={styles.heroStatDivider} />
              <View style={styles.heroStatCol}>
                <Text style={styles.heroStatLabel}>EVALS & DRILLS</Text>
                <Text style={styles.heroStatValue}>{stats.missions}</Text>
              </View>
              <View style={styles.heroStatDivider} />
              <View style={styles.heroStatCol}>
                <Text style={styles.heroStatLabel}>TARGET</Text>
                <Text style={styles.heroStatValue}>{stats.focusArea}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Reels Carousel */}
        <ReelsCarousel />

        {/* Flashcard Carousel */}
        <FlashcardCarousel />

        {/* Capabilities Hub */}
        <View style={styles.capabilitiesContainer}>
          <View style={styles.toolsHeaderWrap}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Capabilities</Text>
              <Text style={[styles.sectionSubtitle, { color: colors.mutedForeground }]}>
                AI tools & study accelerators
              </Text>
            </View>
          </View>

          {/* Clean 4-Column Native Tool Matrix Card */}
          <View style={styles.matrixWrapper}>
            <View style={[styles.matrixCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {/* 8-Tool Grid */}
              <View style={styles.matrixGrid}>
                {QUICK_ACTIONS.map((a) => (
                  <Pressable
                    key={a.id}
                    onPress={() => navigation.navigate(a.route)}
                    style={({ pressed }) => [
                      styles.matrixGridItem,
                      pressed && { opacity: 0.65, transform: [{ scale: 0.95 }] },
                    ]}
                  >
                    <View style={styles.matrixIconBox}>
                      <Ionicons name={a.icon as any} size={25} color={colors.foreground} />
                    </View>
                    <Text
                      numberOfLines={2}
                      style={[styles.matrixItemLabel, { color: colors.foreground }]}
                    >
                      {a.title}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </View>

        {/* Weekly Study Time Chart */}
        <View style={styles.chartSectionSpacing}>
          <View style={styles.sectionHeaderWrap}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>This Week</Text>
              <Text style={[styles.sectionSubtitle, { color: colors.mutedForeground }]}>
                Daily focused learning cadence
              </Text>
            </View>
          </View>

          <Card style={styles.chartCard}>
            <View style={styles.chartHeader}>
              <View>
                <View style={styles.chartMetricTag}>
                  <Feather name="clock" size={11} color={colors.mutedForeground} />
                  <Text
                    style={[
                      styles.chartLabel,
                      { color: colors.mutedForeground },
                    ]}
                  >
                    STUDY TIME
                  </Text>
                </View>
                <Text
                  style={[
                    styles.chartTotalTime,
                    { color: colors.foreground },
                  ]}
                >
                  {(() => {
                    const totalMins = weeklyData.reduce((s, d) => s + d.value, 0);
                    const hrs = Math.floor(totalMins / 60);
                    const mins = totalMins % 60;
                    return (
                      <>
                        {hrs > 0 ? `${hrs}h ` : ''}
                        {mins}
                        <Text
                          style={[
                            styles.chartUnitText,
                            { color: colors.mutedForeground },
                          ]}
                        >
                          {hrs > 0 ? 'm' : ' min'}
                        </Text>
                      </>
                    );
                  })()}
                </Text>
              </View>
              <Pill label="+12%" icon="trending-up" color="#10B981" background="#10B98115" />
            </View>
            <View style={styles.chart}>
              {weeklyData.map((d, i) => {
                const max = Math.max(...weeklyData.map((w) => w.value));
                const h = Math.max(8, max === 0 ? 8 : (d.value / max) * 88);
                const isToday = d.isToday;
                return (
                  <View key={i} style={styles.chartBarCol}>
                    <View style={[styles.chartTrack, { backgroundColor: colors.muted }]}>
                      <View
                        style={[
                          styles.chartBar,
                          {
                            height: h,
                            backgroundColor: isToday
                              ? colors.primary
                              : colors.primary + '55',
                          },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.chartDayLabel,
                        isToday ? styles.chartDayLabelToday : styles.chartDayLabelNormal,
                        {
                          color: isToday
                            ? colors.primary
                            : colors.mutedForeground,
                        },
                      ]}
                    >
                      {d.label}
                    </Text>
                    {isToday && (
                      <View
                        style={[
                          styles.todayDot,
                          { backgroundColor: colors.primary },
                        ]}
                      />
                    )}
                  </View>
                );
              })}
            </View>
          </Card>
        </View>

        {/* Syllabus Coverage Matrix */}
        <View style={styles.sectionSpacing}>
          <View style={styles.sectionHeaderWrap}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Syllabus Coverage</Text>
              <Text style={[styles.sectionSubtitle, { color: colors.mutedForeground }]}>
                Curriculum completion matrix
              </Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => navigation.navigate('Syllabus')}
              style={[styles.viewMatrixButton, { backgroundColor: colors.secondary, borderColor: colors.border }]}
            >
              <Text style={[styles.viewMatrixText, { color: colors.primary }]}>View Matrix</Text>
              <Feather name="chevron-right" size={13} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity activeOpacity={0.88} onPress={() => navigation.navigate('Syllabus')}>
            <Card style={styles.syllabusCard}>
              <SyllabusRow label="Polity" value={72} color="#4F39F6" />
              <SyllabusRow label="History" value={58} color="#06B6D4" />
              <SyllabusRow label="Geography" value={41} color="#F59E0B" />
              <SyllabusRow label="Economy" value={36} color="#EC4899" />
              <SyllabusRow
                label="Environment"
                value={29}
                color="#10B981"
                isLast
              />
            </Card>
          </TouchableOpacity>
        </View>

        {/* Recent Activity */}
        <View style={styles.sectionSpacing}>
          <View style={styles.sectionHeaderWrap}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Recent Activity</Text>
              <Text style={[styles.sectionSubtitle, { color: colors.mutedForeground }]}>
                Your latest drills & evaluations
              </Text>
            </View>
          </View>

          {recentActivity.length === 0 ? (
            <Card style={styles.emptyCard}>
              <View style={styles.emptyActivityContainer}>
                <View
                  style={[
                    styles.emptyIconCircle,
                    { backgroundColor: colors.secondary },
                  ]}
                >
                  <Feather
                    name="activity"
                    size={24}
                    color={colors.primary}
                  />
                </View>
                <Text
                  style={[
                    styles.emptyActivityTitle,
                    { color: colors.foreground },
                  ]}
                >
                  No activity recorded yet
                </Text>
                <Text
                  style={[
                    styles.emptyActivityText,
                    { color: colors.mutedForeground },
                  ]}
                >
                  Your evaluations, test sessions, and quiz attempts will automatically appear here.
                </Text>
              </View>
            </Card>
          ) : (
            <View style={[styles.activityGroupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {recentActivity.map((a, idx) => {
                const isLast = idx === recentActivity.length - 1;
                return (
                  <View
                    key={a.id}
                    style={[
                      styles.activityRowWrap,
                      !isLast && [styles.activityRowBorder, { borderBottomColor: colors.border }],
                    ]}
                  >
                    <View style={styles.activityLeftCol}>
                      <View
                        style={[
                          styles.activityDot,
                          { backgroundColor: a.color },
                        ]}
                      />
                      <View style={styles.activityInfo}>
                        <Text
                          style={[styles.activityTitleText, { color: colors.foreground }]}
                          numberOfLines={1}
                        >
                          {a.title}
                        </Text>
                        <Text
                          style={[styles.activitySubText, { color: colors.mutedForeground }]}
                          numberOfLines={1}
                        >
                          {a.subtitle}
                        </Text>
                      </View>
                    </View>

                    <Text style={[styles.activityTimeLabel, { color: colors.mutedForeground }]}>
                      {timeAgo(a.time)}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}



function SyllabusRow({
  label,
  value,
  color,
  isLast,
}: {
  label: string;
  value: number;
  color: string;
  isLast?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={isLast ? styles.syllabusRowLast : styles.syllabusRow}>
      <View style={styles.syllabusRowHeader}>
        <View style={styles.syllabusLabelRow}>
          <View style={[styles.syllabusDot, { backgroundColor: color }]} />
          <Text
            style={[
              styles.syllabusLabel,
              { color: colors.foreground },
            ]}
          >
            {label}
          </Text>
        </View>
        <View style={[styles.syllabusValueBadge, { backgroundColor: color + '15' }]}>
          <Text
            style={[
              styles.syllabusValue,
              { color: color },
            ]}
          >
            {value}%
          </Text>
        </View>
      </View>
      <ProgressBar value={value} color={color} height={8} />
    </View>
  );
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) {return 'Good morning';}
  if (h < 17) {return 'Good afternoon';}
  return 'Good evening';
}

function timeAgo(ts: number) {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) {return 'now';}
  if (m < 60) {return `${m}m`;}
  const h = Math.floor(m / 60);
  if (h < 24) {return `${h}h`;}
  const d = Math.floor(h / 24);
  return `${d}d`;
}

const FONTS = {
  // Ultra-clean modern Swiss typography (Helvetica Neue / System)
  heading: Platform.select({
    ios: 'Helvetica Neue',
    android: 'sans-serif-medium',
    default: 'System',
  }),
  // Crisp, readable UI text
  ui: Platform.select({
    ios: 'Helvetica Neue',
    android: 'sans-serif',
    default: 'System',
  }),
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 8,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  greetingContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginRight: 10,
  },
  greetingLabel: {
    fontFamily: FONTS.ui,
    fontSize: 13,
    fontWeight: '400',
  },
  userNameText: {
    fontFamily: FONTS.ui,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  headerTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  creditPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  creditPillText: {
    fontFamily: FONTS.ui,
    fontSize: 11,
    fontWeight: '700',
  },
  avatarPressable: {},
  avatarCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontFamily: FONTS.ui,
    fontSize: 12,
    fontWeight: '700',
  },
  headerBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  targetExamWrap: {
    flex: 1,
    marginRight: 10,
  },
  targetExamTitle: {
    fontFamily: FONTS.heading,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  vaultChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  vaultChipText: {
    fontFamily: FONTS.ui,
    fontSize: 10,
    fontWeight: '600',
  },
  heroWrapper: {
    paddingHorizontal: 20,
    marginTop: 8,
  },
  heroCard: {
    borderRadius: 24,
    paddingTop: 22,
    paddingBottom: 20,
    paddingHorizontal: 22,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#312E81',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 8,
  },
  heroGlow1: {
    position: 'absolute',
    top: -50,
    right: -30,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  heroGlow2: {
    position: 'absolute',
    bottom: -60,
    left: -30,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(14, 165, 233, 0.15)',
  },
  heroBody: {
    marginTop: 4,
    marginBottom: 20,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontFamily: FONTS.heading,
    fontSize: 23,
    fontWeight: '700',
    letterSpacing: -0.3,
    lineHeight: 29,
  },
  heroSubtitle: {
    color: '#C7D2FE',
    fontFamily: FONTS.ui,
    fontSize: 13,
    fontWeight: '400',
    marginTop: 6,
    lineHeight: 19,
  },
  heroStats: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.15)',
  },
  heroStatCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStatDivider: {
    width: 1,
    height: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignSelf: 'center',
  },
  heroStatValue: {
    color: '#FFFFFF',
    fontFamily: FONTS.ui,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 3,
  },
  heroStatLabel: {
    color: '#A5B4FC',
    fontFamily: FONTS.ui,
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  sectionSpacing: {
    paddingHorizontal: 24,
    marginTop: 36,
  },
  sectionHeaderWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  sectionTitle: {
    fontFamily: FONTS.heading,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  sectionSubtitle: {
    fontFamily: FONTS.ui,
    fontSize: 13,
    fontWeight: '400',
    marginTop: 3,
  },
  toolsCountBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  toolsCountBadgeText: {
    fontFamily: FONTS.ui,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  capabilitiesContainer: {
    marginTop: 36,
  },
  toolsHeaderWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingHorizontal: 24,
  },
  toolsActionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  toolsActionLinkText: {
    fontFamily: FONTS.ui,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  matrixWrapper: {
    paddingHorizontal: 20,
  },
  matrixCard: {
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 16,
    elevation: 3,
  },

  matrixGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingVertical: 18,
    paddingHorizontal: 6,
  },
  matrixGridItem: {
    width: '25%',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    gap: 8,
  },
  matrixIconBox: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matrixItemLabel: {
    fontFamily: FONTS.ui,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 14,
    letterSpacing: -0.2,
    paddingHorizontal: 2,
  },
  chartSectionSpacing: {
    paddingHorizontal: 24,
    marginTop: 36,
  },
  chartCard: {
    padding: 24,
    borderRadius: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 24,
    elevation: 4,
    borderWidth: 1,
    borderColor: 'rgba(150,150,150,0.1)',
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 24,
  },
  chartMetricTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  chartLabel: {
    fontFamily: FONTS.ui,
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  chartTotalTime: {
    fontFamily: FONTS.heading,
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  chartUnitText: {
    fontFamily: FONTS.ui,
    fontSize: 16,
    fontWeight: '500',
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 140,
  },
  chartBarCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
  },
  chartTrack: {
    width: '55%',
    height: 110,
    borderRadius: 12,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  chartBar: {
    width: '100%',
    borderRadius: 12,
  },
  chartDayLabel: {
    fontSize: 12,
    marginTop: 10,
  },
  chartDayLabelNormal: {
    fontFamily: FONTS.ui,
    fontWeight: '400',
  },
  chartDayLabelToday: {
    fontFamily: FONTS.ui,
    fontWeight: '700',
  },
  todayDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 4,
  },
  viewMatrixButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  viewMatrixText: {
    fontFamily: FONTS.ui,
    fontSize: 12,
    fontWeight: '600',
  },
  syllabusCard: {
    padding: 24,
    borderRadius: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 24,
    elevation: 4,
    borderWidth: 1,
    borderColor: 'rgba(150,150,150,0.1)',
  },
  syllabusRow: {
    marginBottom: 20,
  },
  syllabusRowLast: {
    marginBottom: 0,
  },
  syllabusRowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  syllabusLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  syllabusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  syllabusLabel: {
    fontFamily: FONTS.ui,
    fontSize: 15,
    fontWeight: '600',
  },
  syllabusValueBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  syllabusValue: {
    fontFamily: FONTS.ui,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    padding: 32,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(150,150,150,0.1)',
  },
  emptyActivityContainer: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 16,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  emptyActivityTitle: {
    fontFamily: FONTS.heading,
    fontSize: 17,
    fontWeight: '700',
  },
  emptyActivityText: {
    fontFamily: FONTS.ui,
    fontSize: 14,
    fontWeight: '400',
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },
  activityGroupCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.03,
    shadowRadius: 10,
    elevation: 2,
  },
  activityRowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  activityRowBorder: {
    borderBottomWidth: 1,
  },
  activityLeftCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  activityDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  activityInfo: {
    flex: 1,
    gap: 2,
  },
  activityTitleText: {
    fontFamily: FONTS.ui,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  activitySubText: {
    fontFamily: FONTS.ui,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 16,
  },
  activityTimeLabel: {
    fontFamily: FONTS.ui,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
});
