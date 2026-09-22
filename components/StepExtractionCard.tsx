import React, { useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Animated,
  Platform,
} from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import LinearGradient from 'react-native-linear-gradient';
import { useColors } from '@/hooks/useColors';

export interface StepExtractionCardProps {
  fileName?: string;
  progress: number; // 0 - 100 continuous
  elapsedSeconds?: number;
  isCompleting?: boolean;
  statusText?: string;
  mode?: 'split' | 'single' | 'ocr';
}

interface StepDefinition {
  step: number;
  label: string;
  title: string;
  subtitle: string;
  minProgress: number;
  maxProgress: number;
}

const SPLIT_STEPS: StepDefinition[] = [
  {
    step: 1,
    label: 'Scan',
    title: 'Reading UPSC Document',
    subtitle: 'Parsing document layout, tables & syllabus sections...',
    minProgress: 0,
    maxProgress: 24,
  },
  {
    step: 2,
    label: 'Extract',
    title: 'AI Concept & Fact Extraction',
    subtitle: 'Extracting core facts, analysis & Mains content...',
    minProgress: 25,
    maxProgress: 54,
  },
  {
    step: 3,
    label: 'Classify',
    title: 'UPSC Syllabus Classification',
    subtitle: 'Mapping topics into GS-1 / GS-2 / GS-3 / GS-4...',
    minProgress: 55,
    maxProgress: 82,
  },
  {
    step: 4,
    label: 'Notes',
    title: 'Study Notes Synthesis',
    subtitle: 'Generating structured revision notes & key takeaways...',
    minProgress: 83,
    maxProgress: 100,
  },
];

const SINGLE_STEPS: StepDefinition[] = [
  {
    step: 1,
    label: 'Scan',
    title: 'Reading Study Document',
    subtitle: 'Extracting document layout & pages...',
    minProgress: 0,
    maxProgress: 29,
  },
  {
    step: 2,
    label: 'Extract',
    title: 'AI Concept Extraction',
    subtitle: 'Extracting clean text & syllabus concepts...',
    minProgress: 30,
    maxProgress: 69,
  },
  {
    step: 3,
    label: 'Notes',
    title: 'Structuring Study Note',
    subtitle: 'Formatting headings, bullet points & metadata...',
    minProgress: 70,
    maxProgress: 100,
  },
];

export default function StepExtractionCard({
  fileName,
  progress,
  elapsedSeconds = 0,
  isCompleting = false,
  statusText,
  mode = 'split',
}: StepExtractionCardProps) {
  const colors = useColors();
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Pulse animation for active step dot
  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.25,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);

  const steps = mode === 'split' ? SPLIT_STEPS : SINGLE_STEPS;
  const totalSteps = steps.length;
  const currentPercentage = Math.min(100, Math.max(0, Math.round(progress)));
  const isDone = isCompleting || currentPercentage >= 100;

  // Determine current active step
  const activeStep = useMemo(() => {
    if (isDone) {return steps[steps.length - 1];}
    for (let i = 0; i < steps.length; i++) {
      if (currentPercentage <= steps[i].maxProgress) {
        return steps[i];
      }
    }
    return steps[steps.length - 1];
  }, [currentPercentage, isDone, steps]);

  const stepNumber = isDone ? totalSteps : activeStep.step;
  const stepTitle = isDone ? 'All Notes Partitioned & Ready!' : activeStep.title;
  const stepSubtitle = isDone
    ? 'Saving and presenting structured notes...'
    : statusText && statusText.length > 3 && !statusText.toLowerCase().includes('5%')
    ? statusText
    : activeStep.subtitle;

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {/* Top Row: File & Badge */}
      <View style={styles.topRow}>
        <View style={styles.fileInfo}>
          <View style={[styles.iconCircle, { backgroundColor: '#EEF2FF' }]}>
            <Feather name="file-text" size={16} color="#4F46E5" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.fileName, { color: colors.foreground }]} numberOfLines={1}>
              {fileName || (mode === 'split' ? 'Multi-Subject PDF' : 'Study Document')}
            </Text>
            <Text style={[styles.stageBadge, { color: colors.mutedForeground }]}>
              {isDone
                ? 'Processing Complete'
                : `Step ${stepNumber} of ${totalSteps} · ${activeStep.label}`}
            </Text>
          </View>
        </View>

        {/* Live Percentage Badge */}
        <View style={[styles.percentPill, isDone && styles.percentPillDone]}>
          {isDone ? (
            <Feather name="check" size={14} color="#fff" />
          ) : (
            <ActivityIndicator size="small" color="#fff" style={{ transform: [{ scale: 0.7 }] }} />
          )}
          <Text style={styles.percentText}>{currentPercentage}%</Text>
        </View>
      </View>

      {/* 4-Step Milestone Dots Row */}
      <View style={styles.milestoneRow}>
        {steps.map((st, idx) => {
          const isPassed = currentPercentage > st.maxProgress || isDone;
          const isCurrent = !isDone && currentPercentage >= st.minProgress && currentPercentage <= st.maxProgress;

          return (
            <React.Fragment key={st.step}>
              {idx > 0 && (
                <View
                  style={[
                    styles.stepConnector,
                    {
                      backgroundColor:
                        currentPercentage >= st.minProgress || isDone ? '#4F46E5' : '#E2E8F0',
                    },
                  ]}
                />
              )}
              <View style={styles.stepNodeContainer}>
                {isCurrent ? (
                  <Animated.View
                    style={[
                      styles.stepNode,
                      styles.stepNodeActive,
                      { transform: [{ scale: pulseAnim }] },
                    ]}
                  >
                    <Text style={styles.stepNodeActiveText}>{st.step}</Text>
                  </Animated.View>
                ) : isPassed ? (
                  <View style={[styles.stepNode, styles.stepNodePassed]}>
                    <Feather name="check" size={11} color="#fff" />
                  </View>
                ) : (
                  <View style={[styles.stepNode, styles.stepNodeUpcoming, { borderColor: colors.border }]}>
                    <Text style={[styles.stepNodeUpcomingText, { color: colors.mutedForeground }]}>
                      {st.step}
                    </Text>
                  </View>
                )}
                <Text
                  style={[
                    styles.stepLabel,
                    {
                      color: isCurrent
                        ? '#4F46E5'
                        : isPassed
                        ? colors.foreground
                        : colors.mutedForeground,
                      fontWeight: isCurrent ? '700' : '500',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {st.label}
                </Text>
              </View>
            </React.Fragment>
          );
        })}
      </View>

      {/* Continuous Gradient Progress Bar */}
      <View style={[styles.progressTrack, { backgroundColor: '#F1F5F9' }]}>
        <LinearGradient
          colors={
            isDone
              ? ['#10B981', '#059669']
              : ['#4F46E5', '#7C3AED', '#EC4899']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[
            styles.progressFill,
            { width: `${Math.min(100, Math.max(5, currentPercentage))}%` },
          ]}
        />
      </View>

      {/* Bottom Status Row with Stage Description & Elapsed Timer */}
      <View style={styles.bottomRow}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={[styles.activeTitle, { color: isDone ? '#059669' : colors.foreground }]}>
            {stepTitle}
          </Text>
          <Text style={[styles.activeSubtitle, { color: colors.mutedForeground }]} numberOfLines={2}>
            {stepSubtitle}
          </Text>
        </View>
        {elapsedSeconds > 0 && (
          <View style={[styles.elapsedBadge, { backgroundColor: colors.muted || '#F1F5F9' }]}>
            <Feather name="clock" size={11} color={colors.mutedForeground} style={{ marginRight: 3 }} />
            <Text style={[styles.elapsedText, { color: colors.mutedForeground }]}>
              {elapsedSeconds}s
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  fileInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 10,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fileName: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'System' : 'Roboto',
  },
  stageBadge: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  percentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  percentPillDone: {
    backgroundColor: '#10B981',
  },
  percentText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  milestoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingHorizontal: 4,
  },
  stepNodeContainer: {
    alignItems: 'center',
    width: 54,
  },
  stepNode: {
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  stepNodeActive: {
    backgroundColor: '#4F46E5',
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 3,
  },
  stepNodeActiveText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  stepNodePassed: {
    backgroundColor: '#10B981',
  },
  stepNodeUpcoming: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
  },
  stepNodeUpcomingText: {
    fontSize: 10,
    fontWeight: '600',
  },
  stepLabel: {
    fontSize: 10,
    textAlign: 'center',
  },
  stepConnector: {
    flex: 1,
    height: 2,
    marginTop: -14,
    borderRadius: 1,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  activeTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  activeSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  elapsedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  elapsedText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
