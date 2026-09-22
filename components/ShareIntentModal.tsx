import React, { useEffect, useState } from 'react';
import {
  AppState,
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  ScrollView,
  Image,
} from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import LinearGradient from 'react-native-linear-gradient';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CommonActions } from '@react-navigation/native';
import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';
import {
  SharePayload,
  SharedFile,
  getInitialShareIntent,
  clearShareIntent,
  subscribeToShareIntent,
  getPendingSharePayload,
  setPendingSharePayload,
  clearPendingSharePayload,
  clearPendingShareDestination,
} from '@/services/shareIntent';

const Haptics = {
  impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'),
  notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'),
};

interface ShareIntentModalProps {
  navigationRef: any;
}

interface DestinationOption {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  badge: string;
  color: string;
  gradient: [string, string];
  routeName: string;
  getParams: (payload: SharePayload, file?: SharedFile) => Record<string, any>;
}

function extractDomain(url?: string): string {
  if (!url) {return 'WEB LINK';}
  try {
    const full = url.startsWith('http') ? url : `https://${url}`;
    const parsed = new URL(full);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    const match = url.match(/https?:\/\/(?:www\.)?([^\/\s]+)/i);
    return match ? match[1] : 'WEB LINK';
  }
}

export default function ShareIntentModal({ navigationRef }: ShareIntentModalProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user, loading: authLoading } = useAuth();
  const [payload, setPayload] = useState<SharePayload | null>(null);
  const [visible, setVisible] = useState(false);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);

  const visibleRef = React.useRef(false);
  visibleRef.current = visible;

  // Tracks when the last share intent was dispatched to a screen.
  // Blocks AppState re-checks for 4s after dispatch to prevent ghost re-triggers
  // when the app returns to foreground after Notes Tracker / X-Ray processing.
  const lastDispatchTimestampRef = React.useRef<number>(0);

  // Per-session dedup set: stores fingerprints of payloads already shown this session.
  // Prevents the EXACT same share intent from re-appearing after navigation.
  const handledPayloadFingerprintsRef = React.useRef<Set<string>>(new Set());

  const getPayloadFingerprint = (p: SharePayload): string => {
    const fileName = p.files?.[0]?.name || '';
    const fileSize = p.files?.[0]?.size || 0;
    // Do NOT use URI — iOS copies file to new temp path with timestamp each call
    // Use filename + size + type as stable fingerprint
    return `${p.type}|${p.url || ''}|${fileName}|${fileSize}|${p.text?.slice(0, 80) || ''}`;
  };

  const handleIncoming = React.useCallback((p: SharePayload | null) => {
    if (!p) {return;}
    const hasContent = !!p.url || !!p.text || (p.files && p.files.length > 0);
    if (!hasContent) {return;}

    // DEDUP GUARD: reject if this exact payload fingerprint was already handled this session
    const fingerprint = getPayloadFingerprint(p);
    if (handledPayloadFingerprintsRef.current.has(fingerprint)) {
      // Stale re-trigger — silently clear native cache and ignore
      clearShareIntent();
      clearPendingSharePayload();
      return;
    }

    handledPayloadFingerprintsRef.current.add(fingerprint);

    // Clear native share intent cache immediately so re-entry doesn't duplicate
    clearShareIntent();
    setPendingSharePayload(p);
    setPayload(p);
    setVisible(true);
  }, []);

  // Main intent listener: check immediately on mount and on app active
  useEffect(() => {
    // 1. Instant check on mount (0ms)
    const pending = getPendingSharePayload();
    if (pending) {
      handleIncoming(pending);
    } else {
      getInitialShareIntent().then((init) => {
        if (init) {handleIncoming(init);}
      });
    }

    // 2. Check when app comes to foreground / active
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        // COOLDOWN GUARD: if we just dispatched a share intent < 4s ago,
        // skip getInitialShareIntent to prevent ghost re-triggers from iOS/Android
        // returning stale share data when app comes back to foreground after processing.
        const msSinceDispatch = Date.now() - lastDispatchTimestampRef.current;
        if (msSinceDispatch < 4000) {
          return;
        }

        const p = getPendingSharePayload();
        if (p) {
          handleIncoming(p);
        } else {
          getInitialShareIntent().then((init) => {
            if (init) {handleIncoming(init);}
          });
        }
      }
    });

    // 3. Realtime event subscription from Native ShareIntentModule
    const unsubscribe = subscribeToShareIntent((incoming) => {
      if (incoming) {
        handleIncoming(incoming);
      }
    });

    return () => {
      appStateSub.remove();
      unsubscribe();
    };
  }, [handleIncoming]);

  // 4. Auth State Synchronization: handle Sign In & Sign Out transitions cleanly
  useEffect(() => {
    if (authLoading) {return;}

    const activeUser = user || auth.currentUser;
    if (!activeUser) {
      // User signed out: dismiss modal & clear pending share state to prevent ghost modals
      setVisible(false);
      setPayload(null);
      clearPendingSharePayload();
      clearPendingShareDestination();
    } else {
      // User signed in / logged in: check if a pending share intent is waiting from pre-login
      const pending = getPendingSharePayload();
      if (pending && !visibleRef.current) {
        handleIncoming(pending);
      }
    }
  }, [user, authLoading, handleIncoming]);

  const handleDismiss = () => {
    Haptics.impactAsync();
    // Stamp dismiss time to block AppState ghost re-triggers for 4s
    lastDispatchTimestampRef.current = Date.now();
    // Clear fingerprint dedup so user can re-share the same file in a new intent later
    handledPayloadFingerprintsRef.current.clear();
    clearPendingSharePayload();
    clearShareIntent();
    setVisible(false);
    setPayload(null);
    setSelectedOptionId(null);
  };

  const handleNavigateToLogin = () => {
    Haptics.notificationAsync();
    setVisible(false);
    if (navigationRef?.isReady && navigationRef.isReady()) {
      try {
        navigationRef.navigate('Login', { pendingShare: true });
      } catch (e) {
        console.warn('Navigation to login failed:', e);
      }
    }
  };

  // 1. Check if payload URL or any file URI is actually a web URL
  const fileUrlCandidate = payload?.files?.[0]?.uri && (
    payload.files[0].uri.startsWith('http://') ||
    payload.files[0].uri.startsWith('https://') ||
    payload.files[0].uri.startsWith('www.')
  ) ? payload.files[0].uri : null;

  const textUrlMatch = typeof payload?.text === 'string' ? payload.text.match(/https?:\/\/[^\s]+|www\.[^\s]+/i) : null;
  const cleanExtractedUrl = textUrlMatch ? textUrlMatch[0].replace(/[.,;:!)]+$/, '') : null;
  const rawUrlCandidate = payload?.url || fileUrlCandidate || cleanExtractedUrl;

  const isWebUrl = !!rawUrlCandidate && (
    rawUrlCandidate.startsWith('http://') ||
    rawUrlCandidate.startsWith('https://') ||
    rawUrlCandidate.startsWith('www.')
  );
  const isLink = isWebUrl || (payload?.type === 'link' && !payload?.url?.startsWith('file://'));

  // 2. Only consider valid local files if it is NOT a link and file URI is a local file (file://, content://, or /)
  const firstFile = (!isLink && payload?.files && payload.files.length > 0)
    ? payload.files.find(f => f.uri && (f.uri.startsWith('file://') || f.uri.startsWith('content://') || f.uri.startsWith('/')))
    : undefined;

  const hasFiles = !isLink && !!firstFile;

  const fileName = firstFile?.name || '';
  const mimeType = firstFile?.mimeType || '';

  const isImage =
    !isLink &&
    (payload?.type === 'image' ||
      mimeType.startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|heic|heif|bmp)$/i.test(fileName));

  const isPdf =
    !isLink &&
    !isImage &&
    (mimeType === 'application/pdf' ||
      /\.pdf$/i.test(fileName) ||
      (payload?.type === 'document' && /\.pdf$/i.test(fileName)));

  const isWord =
    !isLink &&
    !isImage &&
    !isPdf &&
    (mimeType === 'application/msword' ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      /\.(doc|docx)$/i.test(fileName) ||
      (payload?.type === 'document' && /\.(doc|docx)$/i.test(fileName)));

  const isOtherDoc =
    !isLink &&
    !isImage &&
    !isPdf &&
    !isWord &&
    (hasFiles || /\.(txt|rtf|epub|odt)$/i.test(fileName));

  const isDoc = isPdf || isWord || isOtherDoc;

  const isTextOnly = !isLink && !isImage && !isDoc && !hasFiles && !!payload?.text;

  const formatSize = (bytes?: number) => {
    if (!bytes) {return '';}
    if (bytes < 1024 * 1024) {return `${(bytes / 1024).toFixed(1)} KB`;}
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleSelectDestination = (option: DestinationOption) => {
    // Guard: if modal is already closing, ignore extra taps (onPressIn can stack)
    if (!visibleRef.current) {return;}
    visibleRef.current = false; // immediately mark closed so no more taps go through

    setSelectedOptionId(option.id);
    Haptics.impactAsync();
    const currentPayload = payload;
    const currentFile = firstFile;

    const targetParams = option.getParams(currentPayload!, currentFile);

    const activeUser = user || auth.currentUser;
    if (!activeUser && !authLoading) {
      if (currentPayload) {
        setPendingSharePayload(currentPayload);
      }
      setVisible(false);
      setPayload(null);
      setSelectedOptionId(null);
      handleNavigateToLogin();
      return;
    }

    // Record dispatch timestamp BEFORE clearing — blocks AppState ghost re-triggers
    lastDispatchTimestampRef.current = Date.now();

    clearPendingSharePayload();
    clearShareIntent();
    setVisible(false);
    setPayload(null);
    setSelectedOptionId(null);

    // Instant direct navigation without artificial lag
    if (navigationRef?.isReady && navigationRef.isReady()) {
      try {
        const currentRoute = navigationRef.getCurrentRoute();
        if (currentRoute && currentRoute.name !== 'Index') {
          navigationRef.navigate(option.routeName, targetParams);
        } else {
          navigationRef.dispatch(
            CommonActions.reset({
              index: 1,
              routes: [
                { name: 'Tabs' },
                { name: option.routeName, params: targetParams },
              ],
            })
          );
        }
        clearPendingShareDestination();
      } catch (e) {
        try {
          navigationRef.navigate(option.routeName, targetParams);
          clearPendingShareDestination();
        } catch (navErr) {
          console.warn('Direct navigation failed:', navErr);
        }
      }
    }
  };

  if (!payload || !visible) {return null;}

  // ══════════════════════════════════════════════════════════
  // DESTINATION OPTIONS
  // ══════════════════════════════════════════════════════════
  let options: DestinationOption[] = [];

  if (isLink) {
    options = [
      {
        id: 'saved-articles',
        title: 'Saved Articles',
        subtitle: 'Extract clean article text & generate UPSC revision notes',
        icon: 'book-open',
        badge: 'Web Extract',
        color: '#2563EB',
        gradient: ['#3B82F6', '#1D4ED8'],
        routeName: 'Articles',
        getParams: (p) => {
          let url = rawUrlCandidate || p.url || p.text || '';
          if (url.startsWith('www.')) {
            url = `https://${url}`;
          }
          return {
            sharedUrl: url,
            autoStart: true,
            autoExtract: true,
            sharedAt: Date.now(),
          };
        },
      },
    ];
  } else if (isImage) {
    // Images: Features that accept image files (handwritten answer photo, X-Ray concept scan, OCR note capture, cloud vault)
    options = [
      {
        id: 'xray-image',
        title: 'X-Ray Reading Engine',
        subtitle: 'Deep X-Ray concept analysis & static linkages from image',
        icon: 'zap',
        badge: 'Deep X-Ray',
        color: '#059669',
        gradient: ['#10B981', '#047857'],
        routeName: 'Xray',
        getParams: (_, f) => ({
          sharedFile: f,
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
      {
        id: 'evaluate-mains',
        title: 'Mains Answer Evaluation',
        subtitle: 'Grade handwritten copy photo with UPSC rubric & AI model answer',
        icon: 'edit-3',
        badge: 'AI Evaluation',
        color: '#7C3AED',
        gradient: ['#8B5CF6', '#6D28D9'],
        routeName: 'EvaluateMains',
        getParams: (_, f) => ({
          sharedFile: f,
          autoStart: false,
          sharedAt: Date.now(),
        }),
      },
      {
        id: 'notes-tracker',
        title: 'Notes Tracker (OCR)',
        subtitle: 'Extract text from image directly into your syllabus notebook',
        icon: 'bookmark',
        badge: 'OCR Extraction',
        color: '#EA580C',
        gradient: ['#F97316', '#C2410C'],
        routeName: 'Notes',
        getParams: (_, f) => ({
          sharedFile: f,
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
      {
        id: 'cloud-vault',
        title: 'Upload to Cloud Vault',
        subtitle: 'Archive raw image securely into your personal cloud storage',
        icon: 'upload-cloud',
        badge: 'Cloud Storage',
        color: '#0284C7',
        gradient: ['#0EA5E9', '#0369A1'],
        routeName: 'RawNotes',
        getParams: (_, f) => ({
          sharedFile: f,
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
    ];
  } else if (isPdf) {
    // PDF Documents: Features that process PDF study materials
    options = [
      {
        id: 'xray-doc',
        title: 'X-Ray Reading Engine',
        subtitle: 'Deep X-Ray concept analysis & static linkages from PDF',
        icon: 'zap',
        badge: 'Deep X-Ray',
        color: '#059669',
        gradient: ['#10B981', '#047857'],
        routeName: 'Xray',
        getParams: (_, f) => ({
          sharedFile: f,
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
      {
        id: 'notes-tracker-doc',
        title: 'Notes Tracker',
        subtitle: 'Auto-extract structured notes & syllabus linkages',
        icon: 'bookmark',
        badge: 'AI Extraction',
        color: '#EA580C',
        gradient: ['#F97316', '#C2410C'],
        routeName: 'Notes',
        getParams: (_, f) => ({
          sharedFile: f,
          mode: 'single',
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
      {
        id: 'test-series-quiz',
        title: 'Test Series to Quiz',
        subtitle: 'Convert UPSC Prelims mock test PDF into interactive quiz',
        icon: 'help-circle',
        badge: 'Interactive Quiz',
        color: '#16A34A',
        gradient: ['#22C55E', '#15803D'],
        routeName: 'PdfQuiz',
        getParams: (_, f) => ({
          sharedFile: f,
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
      {
        id: 'notes-tracker-split-doc',
        title: 'Notes Tracker (Split PDF)',
        subtitle: 'Auto-split multi-subject PDF across subjects',
        icon: 'layers',
        badge: 'Split PDF',
        color: '#8B5CF6',
        gradient: ['#8B5CF6', '#6D28D9'],
        routeName: 'Notes',
        getParams: (_, f) => ({
          sharedFile: f,
          mode: 'split',
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
      {
        id: 'cloud-vault-doc',
        title: 'Upload to Cloud Vault',
        subtitle: 'Archive document into Cloud Vault repository with tags',
        icon: 'upload-cloud',
        badge: 'Cloud Vault',
        color: '#0284C7',
        gradient: ['#0EA5E9', '#0369A1'],
        routeName: 'RawNotes',
        getParams: (_, f) => ({
          sharedFile: f,
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
    ];
  } else if (isWord || isOtherDoc) {
    // Word / Other Documents: Features that support Word doc processing (Notes Tracker single note AI extraction & Cloud Vault)
    options = [
      {
        id: 'notes-tracker-word',
        title: 'Notes Tracker',
        subtitle: 'Auto-extract structured notes & syllabus linkages from Word document',
        icon: 'bookmark',
        badge: 'AI Extraction',
        color: '#EA580C',
        gradient: ['#F97316', '#C2410C'],
        routeName: 'Notes',
        getParams: (_, f) => ({
          sharedFile: f,
          mode: 'single',
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
      {
        id: 'cloud-vault-word',
        title: 'Upload to Cloud Vault',
        subtitle: 'Archive Word document into Cloud Vault repository',
        icon: 'upload-cloud',
        badge: 'Cloud Vault',
        color: '#0284C7',
        gradient: ['#0EA5E9', '#0369A1'],
        routeName: 'RawNotes',
        getParams: (_, f) => ({
          sharedFile: f,
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
    ];
  } else if (isTextOnly) {
    // Plain text snippets: Note creation only (URLs are routed to Saved Articles via isLink)
    options = [
      {
        id: 'notes-tracker-text',
        title: 'Notes Tracker',
        subtitle: 'Create a study note from shared text with auto-generated title',
        icon: 'bookmark',
        badge: 'Note Draft',
        color: '#EA580C',
        gradient: ['#F97316', '#C2410C'],
        routeName: 'Notes',
        getParams: (p) => ({
          sharedText: p.text,
          autoStart: true,
          sharedAt: Date.now(),
        }),
      },
    ];
  }

  const rawUrl = rawUrlCandidate || payload.url || (isLink ? payload.text : '');
  const domain = extractDomain(rawUrl);

  const isSingle = options.length === 1;
  const rows: DestinationOption[][] = [];
  for (let i = 0; i < options.length; i += 2) {
    rows.push(options.slice(i, i + 2));
  }

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleDismiss}
    >
      <View
        style={[
          s.fullContainer,
          {
            flex: 1,
            width: '100%',
            height: '100%',
            backgroundColor: colors.card,
            paddingTop: Math.max(insets.top + 6, 20),
            paddingBottom: Math.max(insets.bottom + 6, 16),
            paddingHorizontal: 16,
          },
        ]}
      >
        {/* Header */}
        <View style={s.headerRow}>
          <View style={{ flex: 1 }}>
            <View style={s.titleRow}>
              <View style={[s.iconBox, { backgroundColor: colors.primary + '15' }]}>
                <Feather name="share-2" size={17} color={colors.primary} />
              </View>
              <Text style={[s.title, { color: colors.foreground }]}>Share to PrepAssist</Text>
            </View>
            <Text style={[s.subtitle, { color: colors.mutedForeground }]}>
              Choose where to upload and analyze your shared item
            </Text>
          </View>
          <TouchableOpacity onPress={handleDismiss} style={s.closeBtn} hitSlop={12}>
            <Feather name="x" size={20} color={colors.mutedForeground} />
          </TouchableOpacity>
        </View>

        {/* Compact File / Link Preview Box */}
        <View style={[s.previewBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
          {isImage && firstFile ? (
            <View style={s.previewContent}>
              <Image source={{ uri: firstFile.uri }} style={s.previewThumb} resizeMode="cover" />
              <View style={s.previewMeta}>
                <Text style={[s.previewTitle, { color: colors.foreground }]} numberOfLines={1}>
                  {firstFile.name || 'Shared Image'}
                </Text>
                <Text style={[s.previewSub, { color: colors.mutedForeground }]}>
                  Image · {formatSize(firstFile.size)}
                </Text>
              </View>
            </View>
          ) : isLink ? (
            <View style={s.previewContent}>
              <View style={[s.linkIconWrap, { backgroundColor: '#3B82F620' }]}>
                <Feather name="link" size={18} color="#2563EB" />
              </View>
              <View style={s.previewMeta}>
                <Text style={[s.domainBadge, { color: '#2563EB' }]}>{domain}</Text>
                <Text style={[s.previewTitle, { color: colors.foreground }]} numberOfLines={1}>
                  {rawUrl}
                </Text>
              </View>
            </View>
          ) : isDoc && firstFile ? (
            <View style={s.previewContent}>
              <View style={[s.linkIconWrap, { backgroundColor: isWord ? '#2563EB20' : '#EA580C20' }]}>
                <Feather name="file-text" size={18} color={isWord ? '#2563EB' : '#EA580C'} />
              </View>
              <View style={s.previewMeta}>
                <Text style={[s.previewTitle, { color: colors.foreground }]} numberOfLines={1}>
                  {firstFile.name || 'Document'}
                </Text>
                <Text style={[s.previewSub, { color: colors.mutedForeground }]}>
                  {isPdf ? 'PDF Document' : isWord ? 'Word Document' : 'Document'} · {formatSize(firstFile.size)}
                </Text>
              </View>
            </View>
          ) : (
            <View style={s.previewContent}>
              <View style={[s.linkIconWrap, { backgroundColor: '#8B5CF620' }]}>
                <Feather name="type" size={18} color="#7C3AED" />
              </View>
              <View style={s.previewMeta}>
                <Text style={[s.previewTitle, { color: colors.foreground }]} numberOfLines={1}>
                  {payload.text || 'Shared text'}
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Destination Content: Centered Card if Single, 2-Column Grid if Multiple */}
        {isSingle ? (
          <View style={s.singleCenterWrapper}>
            <Pressable
              style={[
                s.singleCard,
                {
                  backgroundColor: colors.background,
                  borderColor: selectedOptionId === options[0].id ? options[0].color : colors.border,
                  opacity: selectedOptionId === options[0].id ? 0.75 : 1,
                },
              ]}
              onPress={() => handleSelectDestination(options[0])}
            >
              {/* Centered Upload Icon */}
              <LinearGradient
                colors={options[0].gradient || ['#3B82F6', '#1D4ED8']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.singleIconBox}
              >
                <Feather name="upload-cloud" size={40} color="#FFFFFF" />
              </LinearGradient>

              {/* Centered Badge */}
              <View style={[s.singleBadge, { backgroundColor: options[0].color + '18' }]}>
                <Text style={[s.singleBadgeText, { color: options[0].color }]}>
                  {options[0].badge}
                </Text>
              </View>

              {/* Little Title in Center */}
              <Text style={[s.singleTitle, { color: colors.foreground }]}>
                {options[0].title}
              </Text>

              {/* Description in Center */}
              <Text style={[s.singleSubtitle, { color: colors.mutedForeground }]}>
                {options[0].subtitle}
              </Text>

              {/* Upload / Process Action Button */}
              <Pressable
                style={[s.singleActionBtn, { backgroundColor: options[0].color }]}
                onPress={() => handleSelectDestination(options[0])}
              >
                <Feather name="upload" size={17} color="#FFFFFF" />
                <Text style={s.singleActionBtnText}>
                  {isLink ? 'Save & Process Article' : 'Process Note'}
                </Text>
              </Pressable>
            </Pressable>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <Text style={[s.sectionLabel, { color: colors.mutedForeground }]}>
              SELECT DESTINATION ({options.length} AVAILABLE)
            </Text>

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={s.scrollGridContainer}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
              nestedScrollEnabled={false}
              disableScrollViewPanResponder={true}
            >
              {options.map((opt) => (
                <Pressable
                  key={opt.id}
                  style={[
                    s.gridCard,
                    {
                      backgroundColor: colors.background,
                      borderColor: selectedOptionId === opt.id ? opt.color : colors.border,
                      opacity: selectedOptionId === opt.id ? 0.75 : 1,
                    },
                  ]}
                  onPress={() => handleSelectDestination(opt)}
                  android_ripple={{ color: opt.color + '22', borderless: false }}
                >
                  <View style={s.cardTopRow}>
                    <LinearGradient
                      colors={opt.gradient}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={s.gridIconBox}
                    >
                      <Feather name={opt.icon as any} size={19} color="#FFFFFF" />
                    </LinearGradient>
                    <View style={[s.gridBadge, { backgroundColor: opt.color + '18' }]}>
                      <Text style={[s.gridBadgeText, { color: opt.color }]}>{opt.badge}</Text>
                    </View>
                  </View>

                  <View style={s.cardBottomInfo}>
                    <Text style={[s.gridCardTitle, { color: colors.foreground }]} numberOfLines={2}>
                      {opt.title}
                    </Text>
                    <Text style={[s.gridCardSubtitle, { color: colors.mutedForeground }]} numberOfLines={2}>
                      {opt.subtitle}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
  },
  fullContainer: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 2,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: 'Outfit-Bold',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12.5,
    fontFamily: 'Outfit-Regular',
    marginTop: 1,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(148, 163, 184, 0.12)',
  },
  previewBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  previewContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewThumb: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: '#CBD5E1',
  },
  linkIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewMeta: {
    flex: 1,
  },
  domainBadge: {
    fontSize: 10.5,
    fontWeight: '700',
    fontFamily: 'Outfit-Bold',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 1,
  },
  previewTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    fontFamily: 'Outfit-SemiBold',
  },
  previewSub: {
    fontSize: 11.5,
    fontFamily: 'Outfit-Regular',
    marginTop: 1,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    fontFamily: 'Outfit-Bold',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  scrollGridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 24,
  },
  gridCard: {
    width: '48%',
    minHeight: 125,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  gridCardSingle: {
    flex: 0,
    minHeight: 140,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  gridIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 5,
  },
  gridBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    fontFamily: 'Outfit-Bold',
  },
  cardBottomInfo: {
    marginTop: 4,
  },
  gridCardTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    fontFamily: 'Outfit-Bold',
    lineHeight: 17,
    marginBottom: 2,
  },
  gridCardSubtitle: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: 'Outfit-Regular',
  },

  // Single Item Centered Hero Styles
  singleCenterWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 24,
  },
  singleCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    borderWidth: 1,
    paddingVertical: 36,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  singleIconBox: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  singleBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: 12,
  },
  singleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'Outfit-Bold',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  singleTitle: {
    fontSize: 21,
    fontWeight: '700',
    fontFamily: 'Outfit-Bold',
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  singleSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: 'Outfit-Regular',
    textAlign: 'center',
    maxWidth: 290,
    marginBottom: 24,
  },
  singleActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 30,
    borderRadius: 25,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 5,
  },
  singleActionBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
    fontFamily: 'Outfit-Bold',
    letterSpacing: 0.2,
  },
});
