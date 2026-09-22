import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'), notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'), selectionAsync: () => ReactNativeHapticFeedback.trigger('selection') };
import { Image } from 'react-native';
import * as ImagePicker from 'react-native-image-picker';
import DocumentPicker from 'react-native-document-picker';
import LinearGradient from 'react-native-linear-gradient';
import { useRoute, useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  TouchableOpacity,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '@/contexts/AppContext';
import { useColors } from '@/hooks/useColors';
import { extractUPSCKeywords, recordUserKeywordAttendance } from '@/lib/keywords';
import { evaluateMains } from '@/lib/ai';
import { safeReadFileBase64 } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { CircularProgress } from '@/components/ui';
import { usePipelineProgress } from '@/hooks/usePipelineProgress';
import { auth, db } from '@/lib/firebase';
import { doc, updateDoc, increment } from 'firebase/firestore';

const WORD_LIMITS = [200, 250, 300, 1000];

export default function EvaluateMainsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { evaluations, addEvaluation } = useApp();
  const route = useRoute<any>();
  const { prefillQuestion, topic } = route?.params || {};
  const { profile, user, loading: authLoading } = useAuth();

  const [inputType, setInputType] = useState<'upload' | 'text'>('upload');
  const [question, setQuestion] = useState(
    prefillQuestion ||
      (topic
        ? `Analyze the key issues and strategic significance of ${topic} in modern Indian governance and development.`
        : '')
  );
  const [wordLimit, setWordLimit] = useState<number>(250);
  const [includeNotes, setIncludeNotes] = useState(true);
  const [includeCurrentAffairs, setIncludeCurrentAffairs] = useState(true);

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [_imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [answerText, setAnswerText] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);

  const handledSharedMainsUriRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (route?.params?.prefillQuestion) {
      setQuestion(route.params.prefillQuestion);
    } else if (route?.params?.topic) {
      setQuestion(
        `Analyze the key issues and strategic significance of ${route.params.topic} in modern Indian governance and development.`
      );
    }
  }, [route?.params?.prefillQuestion, route?.params?.topic]);

  const isPdf =
    imageMime === 'application/pdf' ||
    (fileName != null && fileName.toLowerCase().endsWith('.pdf')) ||
    (imageUri != null && imageUri.toLowerCase().endsWith('.pdf'));

  // Strict Authentication Guard — skip redirect during active evaluation
  React.useEffect(() => {
    if (!authLoading && !user && !isEvaluating) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    }
  }, [user, authLoading, navigation, isEvaluating]);

  React.useEffect(() => {
    if (route?.params?.sharedFile) {
      const file = route.params.sharedFile;
      const key = `${file?.uri}_${route?.params?.sharedAt || ''}`;
      if (file?.uri && handledSharedMainsUriRef.current !== key) {
        handledSharedMainsUriRef.current = key;
        const prefillQ = route?.params?.prefillQuestion;
        navigation.setParams({ sharedFile: undefined, sharedAt: undefined, prefillQuestion: undefined });
        setInputType('upload');
        setImageUri(file.uri || null);
        const name = file.name || (file.mimeType?.includes('pdf') ? 'answer_copy.pdf' : 'image/jpeg');
        setFileName(name);
        setFileSize(file.size || null);
        const mime = file.mimeType || (name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
        setImageMime(mime);
        if (prefillQ) {
          setQuestion(prefillQ);
        }
        Haptics.impactAsync();
        // User workflow: directly routes to this screen with the attached file.
        // Execution ONLY occurs when the user enters the question and clicks "Run UPSC Evaluation".
      }
    }
  }, [route?.params?.sharedFile, route?.params?.sharedAt, route?.params?.prefillQuestion, navigation]);

  // MNC-Standard continuous time-calibrated progress
  const {
    progress: simulatedProgress,
    isCompleting,
    triggerSuccess: triggerProgressSuccess,
  } = usePipelineProgress({
    active: isEvaluating,
  });

  const captureFromCamera = async () => {
    if (Platform.OS === 'web') {
      Alert.alert(
        'Use Expo Go on your phone',
        "The camera is available on iOS/Android. On web, please use 'Pick image' instead."
      );
      return;
    }
    const perm = await { granted: true };
    if (!perm.granted) {
      Alert.alert('Camera permission required');
      return;
    }
    const result = await ImagePicker.launchCamera({
      quality: 1,
      mediaType: 'photo',
      cameraType: 'back',
      presentationStyle: 'fullScreen',
    });
    if (!result.didCancel && (result.assets && result.assets[0])) {
      const a = result.assets[0];
      setImageUri(a.uri || null);
      setFileName(a.fileName || 'camera_capture.jpg');
      setFileSize(a.fileSize || null);
      setImageMime(a.type || 'image/jpeg');
      Haptics.impactAsync();
    }
  };

  const pickFromLibrary = async () => {
    const result = await ImagePicker.launchImageLibrary({
      quality: 1,
      mediaType: 'photo',
      presentationStyle: 'fullScreen',
    });
    if (!result.didCancel && (result.assets && result.assets[0])) {
      const a = result.assets[0];
      setImageUri(a.uri || null);
      setFileName(a.fileName || 'gallery_photo.jpg');
      setFileSize(a.fileSize || null);
      setImageMime(a.type || 'image/jpeg');
      Haptics.impactAsync();
    }
  };

  const pickDocument = async () => {
    try {
      const res = await DocumentPicker.pickSingle({
        type: [DocumentPicker.types.pdf, DocumentPicker.types.images],
      });
      if (res?.uri) {
        setInputType('upload');
        setImageUri(res.uri);
        const name = res.name || 'answer_copy.pdf';
        setFileName(name);
        setFileSize(res.size || null);
        setImageMime(res.type || (name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'));
        Haptics.impactAsync();
      }
    } catch (err) {
      if (!DocumentPicker.isCancel(err)) {
        console.warn('DocumentPicker error:', err);
      }
    }
  };

  const evaluateAnswer = async (imageOverride?: string, mimeOverride?: string, questionOverride?: string) => {
    const activeQ = (questionOverride || question).trim();
    if (!activeQ) {
      Alert.alert(
        'Question Required',
        'Please enter the exact UPSC Mains question or topic focus before running evaluation.',
        [{ text: 'OK' }]
      );
      return;
    }
    const activeImg = imageOverride || imageUri;
    const activeMime = mimeOverride || imageMime;
    if (inputType === 'upload' && !activeImg) {
      Alert.alert(
        'Answer Sheet Required',
        'Please capture a photo, upload an image, or select a PDF copy of your handwritten answer.',
        [{ text: 'OK' }]
      );
      return;
    }
    if (inputType === 'text' && !answerText.trim()) {
      Alert.alert(
        'Typed Answer Required',
        'Please type your essay/answer in the text box before evaluating.',
        [{ text: 'OK' }]
      );
      return;
    }

    if (!profile || profile.credits < 3) {
      Alert.alert(
        'Insufficient AI Credits',
        'Mains Answer Evaluation requires 3 AI Credits. Please upgrade to Pro to continue.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Upgrade', onPress: () => navigation.navigate('Pricing' as never) },
        ]
      );
      return;
    }

    setIsEvaluating(true);
    try {
      let b64 = '';
      if (inputType === 'upload' && activeImg) {
        b64 = await safeReadFileBase64(activeImg);
      }

      const paperVal = wordLimit >= 1000 ? 'Essay' : 'GS-2';
      const result = await evaluateMains(
        inputType === 'upload'
          ? {
            question: activeQ,
            paper: paperVal,
            imageBase64: b64,
            mimeType: activeMime,
          }
          : {
            question: activeQ,
            paper: paperVal,
            answerText: answerText.trim(),
          }
      );

      const e = addEvaluation({
        question: activeQ,
        imageUri,
        paper: paperVal,
        wordCount: wordLimit,
        scores: result.scores,
        totalScore: result.totalScore,
        maxScore: result.maxScore,
        feedback: result.feedback,
        modelAnswerHint: result.modelAnswerHint,
      });

      triggerProgressSuccess();
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync();
      }
      await new Promise((resolve) => setTimeout(resolve, 400));

      if (auth.currentUser) {
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          credits: increment(-3),
        });

        // Real-time syllabus keyword attendance recording
        const kws = topic ? [topic.trim()] : extractUPSCKeywords(question, answerText);
        if (kws.length > 0) {
          recordUserKeywordAttendance(auth.currentUser.uid, kws, 'mains').catch((err) =>
            console.error('Error recording keyword attendance in EvaluateMains:', err)
          );
        }
      }

      navigation.navigate('MainsResultDetail', { id: e.id });

      // Reset
      setImageUri(null);
      setImageBase64(null);
      setAnswerText('');
      setQuestion('');
    } catch (err: any) {
      console.error('Evaluation error detail:', err);
      Alert.alert('Evaluation failed', err.message || 'Could not reach the AI evaluator.');
    } finally {
      setIsEvaluating(false);
    }
  };

  const getScoreColor = (score: number, max: number) => {
    const pct = (score / max) * 100;
    if (pct >= 80) {return colors.primary;}
    if (pct >= 60) {return colors.accent;}
    if (pct >= 40) {return '#8B5A2B';}
    return '#EF4444';
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>


      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Main Header */}
        <View style={styles.header}>
            <TouchableOpacity
              onPress={() => {
                if (navigation?.canGoBack && navigation.canGoBack()) {
                  navigation.goBack();
                } else {
                  navigation.navigate('Tabs');
                }
              }}
              style={[styles.backButton, { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }]}
            >
              <Feather name="arrow-left" size={20} color={colors.foreground} />
            </TouchableOpacity>
          <Text style={[styles.heroTitle, { color: colors.foreground }]}>AI Mains Evaluation</Text>
          <Text style={[styles.heroSubtitle, { color: colors.mutedForeground }]}>
            Submit your UPSC answer below. Our advanced pipeline analyzes handwritten texts alongside your personal knowledge vaults.
          </Text>
        </View>

        {/* Submission Panel */}
        <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.panelHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Feather name="cloud-lightning" size={24} color={colors.accent} />
              <Text style={[styles.panelTitle, { color: colors.foreground }]}>Submission Panel</Text>
            </View>

            {/* Input Engine Toggle */}
            <View style={[styles.toggleWrap, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
              <TouchableOpacity
                onPress={() => setInputType('upload')}
                style={[
                  styles.toggleBtn,
                  inputType === 'upload' && {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <Feather
                  name="image"
                  size={14}
                  color={inputType === 'upload' ? colors.foreground : colors.mutedForeground}
                />
                <Text
                  style={[
                    styles.toggleBtnText,
                    { color: inputType === 'upload' ? colors.foreground : colors.mutedForeground },
                  ]}
                >
                  Hand-Written
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setInputType('text')}
                style={[
                  styles.toggleBtn,
                  inputType === 'text' && {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <Feather
                  name="pen-tool"
                  size={14}
                  color={inputType === 'text' ? colors.foreground : colors.mutedForeground}
                />
                <Text
                  style={[
                    styles.toggleBtnText,
                    { color: inputType === 'text' ? colors.foreground : colors.mutedForeground },
                  ]}
                >
                  Typed Answer
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Form Content */}
          <View style={{ gap: 24, marginTop: 24 }}>
            {/* Question Input */}
            <View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <Text style={[styles.label, { color: colors.accent, marginBottom: 0 }]}>Topic / Question Focus *</Text>
                <Text style={{ fontSize: 11, color: colors.mutedForeground, fontFamily: 'Outfit-Medium' }}>REQUIRED FOR EVALUATION</Text>
              </View>
              <TextInput
                value={question}
                onChangeText={setQuestion}
                placeholder="Type or paste the exact UPSC Mains question..."
                placeholderTextColor={colors.mutedForeground}
                multiline
                textAlignVertical="top"
                style={[
                  styles.inputArea,
                  {
                    backgroundColor: colors.background,
                    borderColor: (!question.trim() && imageUri) ? colors.primary : colors.border,
                    borderWidth: (!question.trim() && imageUri) ? 1.5 : 1,
                    color: colors.foreground,
                  },
                ]}
              />
              {!question.trim() && imageUri ? (
                <Text style={{ fontSize: 12, color: colors.primary, marginTop: 4, fontFamily: 'Outfit-Regular' }}>
                  Please enter the question above before clicking Evaluate below.
                </Text>
              ) : null}
            </View>

            {/* Word Limits */}
            <View style={[styles.configBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.label, { color: colors.accent }]}>Strict Word Limit</Text>
              <View style={styles.limitRow}>
                {WORD_LIMITS.map((limit) => {
                  const active = wordLimit === limit;
                  return (
                    <TouchableOpacity
                      key={limit}
                      onPress={() => setWordLimit(limit)}
                      style={[
                        styles.limitBtn,
                        {
                          backgroundColor: active ? colors.accent : colors.secondary,
                          borderColor: active ? 'transparent' : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.limitBtnText,
                          { color: active ? '#fff' : colors.mutedForeground },
                        ]}
                      >
                        {limit}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* RAG Context */}
            <View style={[styles.configBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.label, { color: colors.accent }]}>Evaluation Context (RAG)</Text>
              <TouchableOpacity
                style={styles.checkboxRow}
                onPress={() => setIncludeNotes(!includeNotes)}
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      backgroundColor: includeNotes ? colors.accent : colors.secondary,
                      borderColor: includeNotes ? colors.accent : colors.border,
                    },
                  ]}
                >
                  {includeNotes && <Feather name="check" size={14} color="#fff" />}
                </View>
                <Text style={[styles.checkboxLabel, { color: colors.foreground }]}>
                  Include my Notes for this topic
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.checkboxRow}
                onPress={() => setIncludeCurrentAffairs(!includeCurrentAffairs)}
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      backgroundColor: includeCurrentAffairs ? colors.accent : colors.secondary,
                      borderColor: includeCurrentAffairs ? colors.accent : colors.border,
                    },
                  ]}
                >
                  {includeCurrentAffairs && <Feather name="check" size={14} color="#fff" />}
                </View>
                <Text style={[styles.checkboxLabel, { color: colors.foreground }]}>
                  Include Current Affairs context
                </Text>
              </TouchableOpacity>
            </View>

            {/* The Actual Input */}
            {inputType === 'upload' ? (
              imageUri ? (
                isPdf ? (
                  <View style={[styles.pdfPreviewCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
                    <LinearGradient
                      colors={['#EF4444', '#DC2626']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.pdfIconWrap}
                    >
                      <Feather name="file-text" size={24} color="#FFFFFF" />
                    </LinearGradient>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={[styles.pdfFileName, { color: colors.foreground }]} numberOfLines={1}>
                        {fileName || 'handwritten_answer.pdf'}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                        <View style={[styles.pdfBadge, { backgroundColor: 'rgba(239, 68, 68, 0.12)' }]}>
                          <Text style={[styles.pdfBadgeText, { color: '#EF4444' }]}>PDF ANSWER SHEET</Text>
                        </View>
                        {fileSize ? (
                          <Text style={[styles.pdfFileSize, { color: colors.mutedForeground }]}>
                            {(fileSize / (1024 * 1024)).toFixed(1)} MB
                          </Text>
                        ) : (
                          <Text style={[styles.pdfFileSize, { color: colors.mutedForeground }]}>
                            Ready to Evaluate
                          </Text>
                        )}
                      </View>
                    </View>
                    <TouchableOpacity
                      style={[styles.pdfRemoveBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                      onPress={() => {
                        setImageUri(null);
                        setFileName(null);
                        setFileSize(null);
                        setImageMime('image/jpeg');
                      }}
                      hitSlop={8}
                    >
                      <Feather name="x" size={18} color={colors.mutedForeground} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.imagePreviewWrap}>
                    <Image source={{ uri: imageUri }} style={styles.imagePreview} resizeMode="contain" />
                    <TouchableOpacity
                      style={[styles.replaceBtn, { backgroundColor: colors.background }]}
                      onPress={() => {
                        setImageUri(null);
                        setFileName(null);
                        setFileSize(null);
                        setImageMime('image/jpeg');
                      }}
                    >
                      <Feather name="x" size={20} color={colors.foreground} />
                    </TouchableOpacity>
                  </View>
                )
              ) : (
                <View style={[styles.uploadBox, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <Feather name="file-text" size={44} color={colors.mutedForeground} style={{ marginBottom: 12 }} />
                  <Text style={[styles.uploadBoxTitle, { color: colors.accent }]}>Upload Handwritten Answer</Text>
                  <Text style={[styles.uploadBoxSubtitle, { color: colors.mutedForeground }]}>
                    Photo or scanned PDF of your written answer sheet
                  </Text>

                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                    <TouchableOpacity
                      onPress={captureFromCamera}
                      style={[styles.captureBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                    >
                      <Feather name="camera" size={18} color={colors.primary} />
                      <Text style={[styles.captureBtnText, { color: colors.foreground }]}>Camera</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={pickFromLibrary}
                      style={[styles.captureBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                    >
                      <Feather name="image" size={18} color={colors.accent} />
                      <Text style={[styles.captureBtnText, { color: colors.foreground }]}>Gallery</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={pickDocument}
                      style={[styles.captureBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                    >
                      <Feather name="file-text" size={18} color="#7C3AED" />
                      <Text style={[styles.captureBtnText, { color: colors.foreground }]}>PDF / File</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )
            ) : (
              <View style={[styles.textBoxWrap, { backgroundColor: colors.background, borderColor: colors.border }]}>
                <TextInput
                  value={answerText}
                  onChangeText={setAnswerText}
                  style={[styles.textBox, { color: colors.foreground }]}
                  placeholder="Type your complete essay answer here..."
                  placeholderTextColor={colors.mutedForeground}
                  multiline
                  textAlignVertical="top"
                />
                <View style={[styles.wordCountRow, { backgroundColor: colors.secondary, borderTopColor: colors.border }]}>
                  <Text style={[styles.wordCountText, { color: colors.mutedForeground }]}>
                    {answerText.length === 0 ? 0 : answerText.trim().split(/\s+/).length} / {wordLimit} words
                  </Text>
                </View>
              </View>
            )}

            {/* Run Evaluation Button */}
            <TouchableOpacity
              onPress={() => evaluateAnswer()}
              disabled={isEvaluating}
              style={[
                styles.evalBtn,
                { backgroundColor: colors.foreground },
                isEvaluating && { opacity: 0.85 },
              ]}
            >
              {isEvaluating ? (
                <>
                  <View style={{ marginVertical: 8, alignItems: 'center' }}>
                    <CircularProgress progress={simulatedProgress} size={30} color={colors.background} />
                  </View>
                  <Text style={[styles.evalBtnText, { color: colors.background }]}>
                    {isCompleting || simulatedProgress >= 100
                      ? 'Evaluation Complete (100%)'
                      : simulatedProgress < 28
                      ? `Step 1/3: Reading Script (${Math.round(simulatedProgress)}%)`
                      : simulatedProgress < 74
                      ? `Step 2/3: UPSC Evaluation (${Math.round(simulatedProgress)}%)`
                      : `Step 3/3: Formatting Feedback (${Math.round(simulatedProgress)}%)`}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={[styles.evalBtnText, { color: colors.background }]}>Run UPSC Evaluation</Text>
                  <Feather name="check-circle" size={20} color={colors.background} />
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* History Section */}
        {evaluations.length > 0 && (
          <View style={styles.historySection}>
            <View style={styles.historyHeader}>
              <Feather name="clock" size={24} color={colors.accent} />
              <Text style={[styles.historyTitle, { color: colors.foreground }]}>Evaluation History</Text>
            </View>

            <View style={[styles.historyTable, { backgroundColor: colors.background, borderColor: colors.border }]}>
              {evaluations.map((hist, index) => {
                const safeMax = hist.maxScore || 100;
                let displayScore = hist.totalScore;

                if (Number.isNaN(displayScore) || displayScore == null) {
                  displayScore = 0;
                } else if (safeMax !== 100 && safeMax > 0) {
                  // Rescale older evaluations to be out of 100
                  displayScore = Math.round((displayScore / safeMax) * 100);
                }

                const sColor = getScoreColor(displayScore, 100);
                return (
                  <View
                    key={hist.id}
                    style={[
                      styles.historyRow,
                      { borderBottomColor: index === evaluations.length - 1 ? 'transparent' : colors.border },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={[styles.historyRowTitle, { color: colors.foreground }]} numberOfLines={2}>
                        {hist.question}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ backgroundColor: '#F3EFE9', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 }}>
                          <Text style={{ color: '#8B5A2B', fontSize: 10 }}>Target: {hist.wordCount}</Text>
                        </View>
                        <View style={[styles.inputTypePill, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
                          <Feather name={hist.imageUri ? 'image' : 'pen-tool'} size={12} color={colors.accent} />
                          <Text style={[styles.inputTypePillText, { color: colors.mutedForeground }]}>
                            {hist.imageUri ? 'Handwritten' : 'Typed'}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }}>
                      <View style={[styles.scoreBox, { backgroundColor: sColor + '15' }]}>
                        <Text style={[styles.scoreText, { color: sColor }]}>
                          {displayScore} <Text style={{ fontSize: 10, opacity: 0.6 }}>/ 100</Text>
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      style={[styles.reassessBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                      onPress={() => navigation.navigate('MainsResultDetail', { id: hist.id })}
                    >
                      <Text style={[styles.reassessText, { color: colors.accent }]}>View Result</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    padding: 24,
    paddingTop: 16,
    paddingBottom: 24,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.03)',
    marginBottom: 24,
  },
  heroTitle: {
    fontSize: 34,
    letterSpacing: -1,
    marginBottom: 12,
  },
  heroSubtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  panel: {
    marginHorizontal: 24,
    borderRadius: 32,
    borderWidth: 1,
    padding: 24,
    marginBottom: 32,
  },
  panelHeader: {
    flexDirection: 'column',
    gap: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
    paddingBottom: 24,
  },
  panelTitle: {
    fontSize: 24,
    letterSpacing: -0.5,
  },
  toggleWrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 16,
    borderWidth: 1,
  },
  toggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  toggleBtnText: {
    fontSize: 13,
  },
  label: {
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 1.5,
    marginBottom: 12,
  },
  inputArea: {
    height: 140,
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    fontSize: 14,
    lineHeight: 22,
  },
  configBox: {
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
  },
  limitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  limitBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  limitBtnText: {
    fontSize: 14,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxLabel: {
    fontSize: 14,
  },
  uploadBox: {
    height: 280,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  uploadBoxTitle: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: 'Outfit-Bold',
  },
  uploadBoxSubtitle: {
    fontSize: 13,
    fontFamily: 'Outfit-Regular',
    marginTop: 4,
    textAlign: 'center',
  },
  captureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  captureBtnText: {
    fontSize: 13,
    fontWeight: '600',
    fontFamily: 'Outfit-SemiBold',
  },
  pdfPreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  pdfIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfFileName: {
    fontSize: 15,
    fontWeight: '700',
    fontFamily: 'Outfit-Bold',
  },
  pdfBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pdfBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'Outfit-Bold',
    letterSpacing: 0.5,
  },
  pdfFileSize: {
    fontSize: 12,
    fontFamily: 'Outfit-Regular',
  },
  pdfRemoveBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  imagePreviewWrap: {
    height: 380,
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  imagePreview: {
    width: '100%',
    height: '100%',
  },
  replaceBtn: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  textBoxWrap: {
    height: 280,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  textBox: {
    flex: 1,
    padding: 24,
    fontSize: 16,
    lineHeight: 24,
  },
  wordCountRow: {
    padding: 16,
    borderTopWidth: 1,
    alignItems: 'flex-end',
  },
  wordCountText: {
    fontSize: 12,
  },
  evalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 20,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  evalBtnText: {
    fontSize: 18,
  },
  historySection: {
    paddingHorizontal: 24,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.05)',
    paddingTop: 32,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 24,
  },
  historyTitle: {
    fontSize: 24,
    letterSpacing: -0.5,
  },
  historyTable: {
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  historyRow: {
    flexDirection: 'column',
    gap: 16,
    padding: 20,
    borderBottomWidth: 1,
  },
  historyRowTitle: {
    fontSize: 16,
    lineHeight: 22,
  },
  inputTypePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  inputTypePillText: {
    fontSize: 10,
    textTransform: 'uppercase',
  },
  scoreBox: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  scoreText: {
    fontSize: 16,
  },
  reassessBtn: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
  },
  reassessText: {
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
});
