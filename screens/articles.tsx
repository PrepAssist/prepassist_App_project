import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = {
  impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'),
  notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'),
  selectionAsync: () => ReactNativeHapticFeedback.trigger('selection'),
};

import Clipboard from '@react-native-clipboard/clipboard';
import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { BlurView } from '@react-native-community/blur';
import Markdown from 'react-native-markdown-display';
import { getMarkdownContent } from '@/lib/normalize-content';

import {
  CORE_SUBJECTS,
  SavedArticle,
  useApp,
} from '@/contexts/AppContext';
import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigation, useRoute } from '@react-navigation/native';
import { notesExtractUrl } from '@/lib/ai';

const FONTS = {
  heading: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  title: Platform.select({
    ios: 'System',
    android: 'sans-serif-medium',
    default: 'System',
  }),
  ui: Platform.OS === 'ios' ? 'System' : 'sans-serif',
};

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function getFaviconUrl(url: string): string {
  const domain = getDomain(url);
  return `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;
}

function titleFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const segments = u.pathname.replace(/\/$/, '').split('/').filter(Boolean);
    let slug = segments.pop() ?? '';
    if (/^(article\d+|\d+)$/i.test(slug.replace(/\.\w+$/, '')) && segments.length > 0) {
      slug = segments.pop() ?? slug;
    }
    const readable = slug.replace(/[-_]/g, ' ').replace(/\.\w+$/, '').trim();
    return readable || u.hostname.replace(/^www\./, '');
  } catch {
    return url.slice(0, 60);
  }
}

function getDisplayTitle(title: string, url: string): string {
  const domain = getDomain(url);
  const cleanTitle = (title || '').trim();
  if (
    !cleanTitle ||
    cleanTitle.toLowerCase() === domain.toLowerCase() ||
    cleanTitle.toLowerCase() === ('www.' + domain).toLowerCase() ||
    cleanTitle.startsWith('http://') ||
    cleanTitle.startsWith('https://')
  ) {
    try {
      const u = new URL(url);
      const segments = u.pathname.replace(/\/$/, '').split('/').filter(Boolean);
      let slug = segments.pop() ?? '';
      if (/^(article\d+|\d+)$/i.test(slug.replace(/\.\w+$/, '')) && segments.length > 0) {
        slug = segments.pop() ?? slug;
      }
      const readable = slug.replace(/[-_]/g, ' ').replace(/\.\w+$/, '').trim();
      if (readable && readable.length > 3) {
        return readable.charAt(0).toUpperCase() + readable.slice(1);
      }
    } catch {}

    const parts = domain.split('.');
    const brand = parts.length > 2 && parts[0] === 'link' ? parts[1] : parts[0];
    const brandName = brand.charAt(0).toUpperCase() + brand.slice(1);
    return `${brandName} Research Article`;
  }
  return cleanTitle;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function isValidUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface ContentValidation {
  isValid: boolean;
  reason?: 'FIREWALL' | 'TOO_SHORT' | 'EMPTY';
  message: string;
}

export function validateArticleContent(text?: string | null): ContentValidation {
  if (!text || !text.trim()) {
    return { isValid: false, reason: 'EMPTY', message: 'No content extracted.' };
  }

  const cleaned = text.trim();
  const lower = cleaned.toLowerCase();

  const firewallKeywords = [
    'cloudflare', 'just a moment', 'cf-ray', 'attention required',
    'access denied', '403 forbidden', 'security check', 'verify you are human',
    'verifying you are human', 'perimeterx', 'incapsula', 'ddos-guard',
    'bot detection', 'turnstile', 'firewall security', 'shieldsquare',
    'imperva', 'akamai', 'please enable cookies', 'checking your browser',
  ];

  const hasFirewall = firewallKeywords.some(kw => lower.includes(kw));
  if (hasFirewall) {
    return {
      isValid: false,
      reason: 'FIREWALL',
      message: 'This webpage is protected by firewall security (e.g. Cloudflare, anti-bot verification, or paywall).',
    };
  }

  if (cleaned.length < 500) {
    return {
      isValid: false,
      reason: 'TOO_SHORT',
      message: 'Extracted content contains less than 500 characters.',
    };
  }

  return { isValid: true, message: 'Valid content' };
}

export default function ArticlesScreen() {
  const {
    savedArticles,
    addSavedArticle,
    updateSavedArticle,
    removeSavedArticle,
    addTrackerNote,
    customSubjects,
    optionalSubject,
  } = useApp();
  const colors = useColors();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const { user, loading: authLoading } = useAuth();
  const handledSharedUrlRef = useRef<string | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [urlInput, setUrlInput] = useState('');

  const [showExtractModal, setShowExtractModal] = useState(false);
  const [extractIds, setExtractIds] = useState<string[]>([]);
  const [extractSubject, setExtractSubject] = useState<string>('None');
  const [noteTitle, setNoteTitle] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [extractedContent, setExtractedContent] = useState<string | null>(null);
  const [extractDone, setExtractDone] = useState(false);
  const [isViewOnly, setIsViewOnly] = useState(false);

  const [multiSelect, setMultiSelect] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const displayArticles = savedArticles;

  // Dedicated security / status popup state
  const [securityPopup, setSecurityPopup] = useState<{
    visible: boolean;
    type: 'FIREWALL' | 'INVALID_URL' | 'TOO_SHORT';
    title: string;
    articleTitle: string;
    url: string;
    message: string;
  }>({
    visible: false,
    type: 'FIREWALL',
    title: '',
    articleTitle: '',
    url: '',
    message: '',
  });

  const closeExtractModal = useCallback(() => {
    setShowExtractModal(false);
    setExtractIds([]);
    setExtractDone(false);
    setExtractedContent(null);
    setExtractError('');
  }, []);

  const performExtraction = useCallback(async (ids: string[], overrideArticles?: SavedArticle[]) => {
    setIsExtracting(true);
    setExtractError('');
    setExtractedContent(null);

    let articles = savedArticles.filter((a) => ids.includes(a.id));
    if (articles.length === 0 && overrideArticles && overrideArticles.length > 0) {
      articles = overrideArticles;
    }
    const combinedParts: string[] = [];

    for (const article of articles) {
      try {
        let text = article.content ?? '';
        let validation = validateArticleContent(text);
        if (!validation.isValid) {
          const result = await notesExtractUrl(article.url);
          text = (result.text || '').trim();
          validation = validateArticleContent(text);
          if (!validation.isValid) {
            const isFw = validation.reason === 'FIREWALL';
            closeExtractModal();
            setSecurityPopup({
              visible: true,
              type: isFw ? 'FIREWALL' : 'TOO_SHORT',
              title: isFw ? 'Firewall Security Detected' : 'Content Restricted',
              articleTitle: article.title,
              url: article.url,
              message: isFw
                ? 'This webpage is protected by firewall security (Cloudflare, anti-bot challenge, or paywall). Automated text extraction cannot bypass this security restriction.'
                : 'The webpage returned less than 500 characters of readable text. The content may be paywalled, require login, or be restricted.',
            });
            setIsExtracting(false);
            return;
          }

          updateSavedArticle(article.id, {
            content: text,
            extractedAt: Date.now(),
          });
        }
        combinedParts.push(
          articles.length > 1
            ? `## ${article.title}\n\n${text}`
            : text,
        );
      } catch (err: any) {
        let msg = err.message || 'Unknown error';
        const lowerMsg = msg.toLowerCase();

        closeExtractModal();
        setIsExtracting(false);

        const is404 = lowerMsg.includes('404') || lowerMsg.includes('not found');
        const isMedia = lowerMsg.includes('media') || lowerMsg.includes('image');
        const isShort = lowerMsg.includes('insufficient_content') ||
                        lowerMsg.includes('less than') ||
                        lowerMsg.includes('short');
        const isInvalid = lowerMsg.includes('invalid') ||
                          lowerMsg.includes('network request failed') ||
                          lowerMsg.includes('network timed out');

        let type: 'FIREWALL' | 'INVALID_URL' | 'TOO_SHORT' = 'FIREWALL';
        let title = 'Firewall Security Detected';
        let message = 'This webpage is protected by website security (Cloudflare, anti-bot challenge, or paywall). Automated text extraction cannot bypass this security restriction.';

        if (is404) {
          type = 'INVALID_URL';
          title = 'Article Page Not Found (404)';
          message = 'The website is online, but this specific article URL was not found (HTTP 404). The article path may be misspelled, truncated, or removed.';
        } else if (isMedia) {
          type = 'INVALID_URL';
          title = 'Media Link Detected';
          message = 'The link provided points to an image or media file rather than a readable text article.';
        } else if (isInvalid) {
          type = 'INVALID_URL';
          title = 'Invalid Webpage Link';
          message = 'The link provided is invalid or broken. Please check the URL and try again.';
        } else if (isShort) {
          type = 'TOO_SHORT';
          title = 'Content Restricted';
          message = 'We could not extract sufficient readable article text (less than 500 characters). The webpage may be paywalled or require a subscription.';
        } else {
          type = 'FIREWALL';
          title = 'Firewall Security Detected';
          message = 'This webpage is protected by website security (Cloudflare, anti-bot challenge, or paywall). Automated text extraction cannot bypass this security restriction.';
        }

        setSecurityPopup({
          visible: true,
          type,
          title,
          articleTitle: article.title,
          url: article.url,
          message,
        });
        return;
      }
    }

    setExtractedContent(combinedParts.join('\n\n---\n\n'));
    setIsExtracting(false);
  }, [savedArticles, updateSavedArticle, closeExtractModal]);

  const saveExtractedNote = async () => {
    if (extractSubject !== 'None' && !noteTitle.trim()) {
      setExtractError('Please enter a note title.');
      return;
    }
    if (!extractedContent) { return; }

    setIsSavingNote(true);
    try {
      if (extractSubject !== 'None') {
        addTrackerNote({
          title: noteTitle.trim(),
          content: extractedContent,
          subject: extractSubject,
          tags: ['article'],
          isStarred: false,
        });
      }

      for (const id of extractIds) {
        updateSavedArticle(id, {
          extractedAt: Date.now(),
          content: extractedContent,
        });
      }

      setExtractDone(true);
      setTimeout(() => {
        closeExtractModal();
      }, 1500);
    } catch {
      setExtractError('Failed to save note.');
    } finally {
      setIsSavingNote(false);
    }
  };

  // Deep-link / Shared URL receiver
  useEffect(() => {
    const sharedUrl = route?.params?.sharedUrl;
    const key = `${sharedUrl}_${route?.params?.sharedAt || ''}`;
    if (sharedUrl && handledSharedUrlRef.current !== key) {
      handledSharedUrlRef.current = key;
      const paramTitle = route?.params?.title;
      navigation.setParams({ sharedUrl: undefined, autoExtract: undefined, autoStart: undefined, sharedAt: undefined, title: undefined });

      let url = sharedUrl.trim().replace(/[.,;:!)]+$/, '');
      if (!url.startsWith('http')) {
        url = 'https://' + url;
      }
      const existing = savedArticles.find(a => a.url.toLowerCase() === url.toLowerCase());
      if (existing) {
        Alert.alert('Article Already Saved', `"${existing.title}" is already in your Saved Articles.`);
      } else {
        addSavedArticle({
          url: url,
          title: paramTitle || titleFromUrl(url),
          subject: 'General',
        });
        Haptics.notificationAsync();
        Alert.alert('Article Saved', 'Webpage link has been added to your Saved Articles. You can open and extract notes anytime!');
      }
    }
  }, [route?.params?.sharedUrl, route?.params?.sharedAt, route?.params?.title, savedArticles, addSavedArticle, navigation]);

  const insets = useSafeAreaInsets();
  const s = useMemo(() => styles(colors), [colors]);

  const allSubjects = useMemo(
    () => [
      ...CORE_SUBJECTS,
      ...(optionalSubject ? [optionalSubject] : []),
      ...customSubjects,
    ],
    [optionalSubject, customSubjects],
  );

  // Strict Authentication Guard
  useEffect(() => {
    if (!authLoading && !user && !isExtracting && !isSavingNote) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    }
  }, [user, authLoading, navigation, isExtracting, isSavingNote]);

  function toggleSelect(id: string) {
    Haptics.selectionAsync();
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function handleLongPress(article: SavedArticle) {
    Haptics.impactAsync();
    Alert.alert('Remove Article', `Remove "${article.title}" from Saved Articles?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          removeSavedArticle(article.id);
          setSelected((prev) => prev.filter((x) => x !== article.id));
        },
      },
    ]);
  }

  function handleAddUrl() {
    let url = urlInput.trim();
    if (!url) { return; }

    if (!url.startsWith('http')) {
      url = 'https://' + url;
    }

    if (!isValidUrl(url)) {
      Alert.alert('Invalid URL', 'Please enter a valid URL.');
      return;
    }
    addSavedArticle({ url, title: titleFromUrl(url) });
    setUrlInput('');
    setShowAddModal(false);
    Haptics.notificationAsync();
  }

  function openExtractModal(ids: string[], viewOnly = false) {
    const first = displayArticles.find((a) => ids[0] === a.id);
    setExtractIds(ids);
    setNoteTitle(first ? first.title : '');
    setExtractSubject('None');
    setExtractError('');
    setExtractDone(false);
    setExtractedContent(null);
    setIsViewOnly(viewOnly);
    setShowExtractModal(true);
    performExtraction(ids, displayArticles);
  }

  function renderArticle({ item }: { item: SavedArticle }) {
    const isSelected = selected.includes(item.id);
    const contentVal = validateArticleContent(item.content);
    const isExtracted = contentVal.isValid && !!item.extractedAt;
    const isFirewallBlocked = !contentVal.isValid && !!item.content && contentVal.reason === 'FIREWALL';
    const isTooShort = !contentVal.isValid && !!item.content && contentVal.reason === 'TOO_SHORT';
    const displayTitle = getDisplayTitle(item.title, item.url);

    return (
      <TouchableOpacity
        style={[
          s.articleCard,
          isSelected && s.articleCardSelected,
        ]}
        activeOpacity={0.82}
        onPress={() => {
          if (multiSelect) {
            toggleSelect(item.id);
          } else if (isExtracted) {
            openExtractModal([item.id], true);
          } else if (isFirewallBlocked || isTooShort) {
            setSecurityPopup({
              visible: true,
              type: isFirewallBlocked ? 'FIREWALL' : 'TOO_SHORT',
              title: isFirewallBlocked ? 'Firewall Security Detected' : 'Content Restricted',
              articleTitle: item.title,
              url: item.url,
              message: isFirewallBlocked
                ? 'This webpage is protected by firewall security (such as Cloudflare or anti-bot verification). Automated extraction was blocked.'
                : 'The extracted content contains less than 500 characters and cannot be displayed.',
            });
          } else {
            openExtractModal([item.id]);
          }
        }}
        onLongPress={() => handleLongPress(item)}
      >
        {/* Frosted Glass Layer */}
        <BlurView
          style={StyleSheet.absoluteFill}
          blurType="light"
          blurAmount={25}
          reducedTransparencyFallbackColor="#FFFFFF"
        />
        <LinearGradient
          colors={
            isSelected
              ? ['rgba(224, 242, 254, 0.90)', 'rgba(255, 255, 255, 0.92)']
              : ['rgba(255, 255, 255, 0.92)', 'rgba(240, 249, 255, 0.70)']
          }
          style={StyleSheet.absoluteFill}
        />
        {/* Specular Top Rim */}
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={s.specularSheen}
        />

        {/* ─── CARD TOP STRIP (Favicon + Domain/Date on Left | Status Badge + Trash on Right) ─── */}
        <View style={s.cardTopStrip}>
          <View style={s.cardMetaLeft}>
            {multiSelect && (
              <View style={[s.checkbox, isSelected && s.checkboxSelected]}>
                {isSelected && <Feather name="check" size={11} color="#FFFFFF" />}
              </View>
            )}

            <View style={s.faviconWrapper}>
              <Image
                source={{ uri: getFaviconUrl(item.url) }}
                style={s.favicon}
              />
            </View>

            <View style={s.domainMetaBox}>
              <View style={s.domainRow}>
                <Feather name="globe" size={10} color="#0284C7" />
                <Text style={s.domainText} numberOfLines={1}>
                  {getDomain(item.url)}
                </Text>
              </View>
              <Text style={s.dateText}>{formatDate(item.savedAt)}</Text>
            </View>
          </View>

          <View style={s.cardMetaRight}>
            {isExtracted ? (
              <Text style={[s.statusText, { color: '#059669' }]}>Extracted</Text>
            ) : isFirewallBlocked ? (
              <Text style={[s.statusText, { color: '#DC2626' }]}>Firewall</Text>
            ) : isTooShort ? (
              <Text style={[s.statusText, { color: '#D97706' }]}>Restricted</Text>
            ) : (
              <Text style={[s.statusText, { color: '#0284C7' }]}>Saved</Text>
            )}

            <TouchableOpacity
              onPress={() => handleLongPress(item)}
              style={s.trashActionBtn}
              hitSlop={8}
            >
              <Feather name="trash-2" size={14} color="#EF4444" />
            </TouchableOpacity>
          </View>
        </View>

        {/* ─── ARTICLE HEADLINE (Full Width) ─── */}
        <Text style={s.articleTitle} numberOfLines={2}>
          {displayTitle}
        </Text>

        {/* ─── BOTTOM ACTION STRIP (when not extracted or retry needed) ─── */}
        {!multiSelect && !isExtracted && (
          <View style={s.cardFooterStrip}>
            <TouchableOpacity
              style={s.extractBtn}
              activeOpacity={0.8}
              onPress={() => openExtractModal([item.id])}
            >
              <LinearGradient
                colors={
                  isFirewallBlocked || isTooShort
                    ? ['#F1F5F9', '#E2E8F0']
                    : ['#0284C7', '#0369A1']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.65)', 'rgba(255, 255, 255, 0.1)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1 }}
              />
              <Text
                style={[
                  s.extractBtnText,
                  { color: isFirewallBlocked || isTooShort ? '#64748B' : '#FFFFFF' },
                ]}
              >
                {isFirewallBlocked || isTooShort ? 'Retry Extraction' : 'Extract & Summarize Note'}
              </Text>
              <Feather
                name={isFirewallBlocked || isTooShort ? 'refresh-cw' : 'arrow-right'}
                size={12}
                color={isFirewallBlocked || isTooShort ? '#64748B' : '#FFFFFF'}
              />
            </TouchableOpacity>
          </View>
        )}
      </TouchableOpacity>
    );
  }

  return (
    <View style={s.root}>
      {/* ─── LUMINOUS ETHEREAL BACKGROUND CANVAS ─── */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient
          colors={['#FFFFFF', '#F0F9FF', '#E0F2FE', '#BAE6FD', '#F0F9FF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.6, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {/* Soft Ambient Refraction Orbs */}
        <View style={{ position: 'absolute', top: -50, right: -40, width: 380, height: 380, borderRadius: 190, backgroundColor: '#38BDF8', opacity: 0.22 }} />
        <View style={{ position: 'absolute', top: 280, left: -60, width: 340, height: 340, borderRadius: 170, backgroundColor: '#60A5FA', opacity: 0.18 }} />
        <View style={{ position: 'absolute', top: 620, right: -50, width: 340, height: 340, borderRadius: 170, backgroundColor: '#38BDF8', opacity: 0.16 }} />
        <View style={{ position: 'absolute', bottom: -40, left: -40, width: 360, height: 360, borderRadius: 180, backgroundColor: '#0284C7', opacity: 0.14 }} />
        <BlurView
          style={StyleSheet.absoluteFill}
          blurType="light"
          blurAmount={Platform.OS === 'ios' ? 30 : 20}
          reducedTransparencyFallbackColor="#FFFFFF"
        />
      </View>

      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        {/* ─── TOP BAR ─── */}
        <View style={s.topBar}>
          {/* Frosted Circular Back Button */}
          <TouchableOpacity
            onPress={() => {
              if (navigation?.canGoBack && navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.navigate('Tabs');
              }
            }}
            style={s.backBtn}
            activeOpacity={0.8}
            hitSlop={8}
          >
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.specularSheen}
            />
            <Feather name="arrow-left" size={19} color="#0F172A" />
          </TouchableOpacity>

          <View style={s.topRightActions}>
            {/* Live Count Status Pill */}
            <View style={s.statusPill}>
              <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={s.specularSheen}
              />
              <Feather name="bookmark" size={12} color="#0284C7" />
              <Text style={s.statusPillText}>
                {displayArticles.length} {displayArticles.length === 1 ? 'Article' : 'Articles'}
              </Text>
            </View>

            {/* Frosted Multi-Select Toggle */}
            {displayArticles.length > 0 && (
              <TouchableOpacity
                style={[s.selectToggleBtn, multiSelect && s.selectToggleBtnActive]}
                activeOpacity={0.8}
                onPress={() => {
                  Haptics.selectionAsync();
                  setMultiSelect((v) => !v);
                  setSelected([]);
                }}
              >
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.specularSheen}
                />
                <Feather
                  name={multiSelect ? 'x' : 'check-square'}
                  size={13}
                  color={multiSelect ? '#DC2626' : '#0284C7'}
                />
                <Text style={[s.selectToggleText, multiSelect && { color: '#DC2626' }]}>
                  {multiSelect ? 'Cancel' : 'Select'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* ─── HERO HEADER ─── */}
        <View style={s.heroSection}>
          <Text style={s.heroTitle}>Saved Articles</Text>
          <Text style={s.heroSubtitle}>
            Offline reading cache & AI study note synthesizer
          </Text>
        </View>

        {/* ─── SHARE HINT BANNER (when empty or new) ─── */}
        {displayArticles.length === 0 && (
          <View style={s.hintBanner}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.92)', 'rgba(240, 249, 255, 0.75)']}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.specularSheen}
            />
            <View style={s.hintIconRow}>
              <Feather name="share-2" size={18} color="#0284C7" />
              <View style={{ flex: 1 }}>
                <Text style={s.hintTitle}>Instant Webpage Ingestion</Text>
                <Text style={s.hintText}>
                  {Platform.OS === 'android'
                    ? "Share any webpage directly to PrepAssist using your browser's Share sheet — articles appear here instantly for AI extraction."
                    : 'Tap + below to paste any URL, or share links from Safari to extract clean, ad-free UPSC notes.'}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* ─── ARTICLES LIST ─── */}
        <FlatList
          data={displayArticles}
          keyExtractor={(a) => a.id}
          renderItem={renderArticle}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={
            displayArticles.length === 0 ? s.emptyContainer : s.listContent
          }
          ListEmptyComponent={
            <View style={s.emptyInner}>
              <View style={s.emptyIconFloat}>
                <Feather name="bookmark" size={44} color="#0284C7" />
              </View>
              <Text style={s.emptyTitle}>No Saved Articles Yet</Text>
              <Text style={s.emptyBody}>
                Articles you save from Safari, Chrome, or other news apps will appear here. Tap the button below to add your first link.
              </Text>
              <TouchableOpacity
                style={s.emptyAddBtn}
                activeOpacity={0.85}
                onPress={() => {
                  setUrlInput('');
                  setShowAddModal(true);
                }}
              >
                <LinearGradient
                  colors={['#0284C7', '#0369A1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.8)', 'rgba(255, 255, 255, 0.1)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                />
                <Feather name="plus" size={16} color="#FFFFFF" />
                <Text style={s.emptyAddBtnText}>Add Webpage Link</Text>
              </TouchableOpacity>
            </View>
          }
        />

        {/* ─── MULTI-SELECT BOTTOM ACTION BAR ─── */}
        {multiSelect && selected.length > 0 && (
          <View style={[s.multiBar, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={30} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.90)']}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.specularSheen}
            />

            <TouchableOpacity
              style={s.multiBarBtn}
              activeOpacity={0.85}
              onPress={() => openExtractModal(selected)}
            >
              <LinearGradient
                colors={['#0284C7', '#0369A1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.8)', 'rgba(255, 255, 255, 0.1)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
              />
              <Feather name="download" size={16} color="#FFFFFF" />
              <Text style={s.multiBarBtnText}>
                Extract & Merge {selected.length} Article{selected.length > 1 ? 's' : ''}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ─── LUXURY FLOATING ACTION BUTTON ─── */}
        {!multiSelect && (
          <TouchableOpacity
            style={s.fab}
            onPress={() => {
              setUrlInput('');
              setShowAddModal(true);
            }}
            activeOpacity={0.88}
          >
            <LinearGradient
              colors={['#0284C7', '#0369A1']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            {/* Specular Highlight */}
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.8)', 'rgba(255, 255, 255, 0.1)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
            />
            <Feather name="plus" size={26} color="#FFFFFF" />
          </TouchableOpacity>
        )}
      </SafeAreaView>

      {/* ─── ADD URL MODAL (Frosted Glass Sheet) ─── */}
      <Modal visible={showAddModal} transparent animationType="fade" onRequestClose={() => setShowAddModal(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={s.sheetBackdrop}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowAddModal(false)} />
          <View style={[s.sheet, { paddingBottom: Platform.OS === 'ios' ? insets.bottom + 20 : 36 }]}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={30} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.98)', 'rgba(240, 249, 255, 0.95)']}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.specularSheen}
            />

            <View style={s.sheetHandle} />
            <Text style={s.sheetTitle}>Add Article URL</Text>
            <Text style={s.sheetSub}>
              Paste a link to any editorial, news piece, or analysis. Our AI will scrape the body and synthesize study notes.
            </Text>

            <View style={s.urlInputRow}>
              <TextInput
                style={s.urlInput}
                placeholder="https://thehindu.com/opinion/..."
                placeholderTextColor="#94A3B8"
                value={urlInput}
                onChangeText={setUrlInput}
                autoCapitalize="none"
                autoCorrect={false}
                multiline={false}
                returnKeyType="done"
                onSubmitEditing={handleAddUrl}
                autoFocus
              />
              <TouchableOpacity
                style={s.pasteBtn}
                activeOpacity={0.8}
                onPress={async () => {
                  try {
                    const text = await Clipboard.getString();
                    if (text) {
                      setUrlInput(text);
                      Haptics.notificationAsync();
                    } else {
                      Alert.alert('Clipboard Empty', "No text found in clipboard. Copy an article URL first.");
                    }
                  } catch {
                    Alert.alert('Paste Error', 'Failed to access clipboard.');
                  }
                }}
              >
                <LinearGradient
                  colors={['#0284C7', '#0369A1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <Feather name="clipboard" size={18} color="#FFFFFF" />
                <Text style={s.pasteBtnText}>PASTE</Text>
              </TouchableOpacity>
            </View>

            <View style={s.sheetRow}>
              <TouchableOpacity
                style={s.sheetCancelBtn}
                activeOpacity={0.8}
                onPress={() => setShowAddModal(false)}
              >
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
                <Text style={s.sheetCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={s.sheetSaveBtn}
                activeOpacity={0.85}
                onPress={handleAddUrl}
              >
                <LinearGradient
                  colors={['#0284C7', '#0369A1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.8)', 'rgba(255, 255, 255, 0.1)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                />
                <Feather name="check" size={16} color="#FFFFFF" />
                <Text style={s.sheetSaveText}>Save Article</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ─── EXTRACT & SAVE AS NOTE FULLSCREEN MODAL ─── */}
      <Modal
        visible={showExtractModal}
        transparent={false}
        animationType="slide"
        onRequestClose={closeExtractModal}
      >
        <View style={s.modalRoot}>
          {/* Luminous Ambient Canvas for Modal */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <LinearGradient
              colors={['#FFFFFF', '#F0F9FF', '#E0F2FE', '#BAE6FD', '#F0F9FF']}
              start={{ x: 0, y: 0 }}
              end={{ x: 0.6, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={{ position: 'absolute', top: -40, right: -40, width: 360, height: 360, borderRadius: 180, backgroundColor: '#38BDF8', opacity: 0.20 }} />
            <View style={{ position: 'absolute', bottom: -40, left: -40, width: 340, height: 340, borderRadius: 170, backgroundColor: '#0284C7', opacity: 0.16 }} />
            <BlurView
              style={StyleSheet.absoluteFill}
              blurType="light"
              blurAmount={Platform.OS === 'ios' ? 30 : 20}
              reducedTransparencyFallbackColor="#FFFFFF"
            />
          </View>

          <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right', 'bottom']}>
            {/* Modal Top Bar */}
            <View style={[s.modalHeader, { paddingTop: Math.max(insets.top, 16) + 4 }]}>
              <TouchableOpacity
                onPress={closeExtractModal}
                style={s.backBtn}
                activeOpacity={0.8}
                hitSlop={8}
              >
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.specularSheen}
                />
                <Feather name="x" size={19} color="#0F172A" />
              </TouchableOpacity>

              <View style={s.modalTitleWrap}>
                <Text style={s.modalTitleText}>
                  {isViewOnly ? 'Extracted Article' : 'Extract & Save as Note'}
                </Text>
                <Text style={s.modalSubText}>
                  {extractIds.length === 1
                    ? 'AI Webpage Ingestion'
                    : `Merged Content (${extractIds.length} Articles)`}
                </Text>
              </View>

              <View style={{ width: 38 }} />
            </View>

            <View style={s.modalBody}>
              {extractDone ? (
                <View style={s.successCard}>
                  <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
                  <LinearGradient
                    colors={['rgba(255, 255, 255, 0.92)', 'rgba(240, 249, 255, 0.85)']}
                    style={StyleSheet.absoluteFill}
                  />
                  <LinearGradient
                    colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={s.specularSheen}
                  />
                  {/* Floating Outline Icon — NO circular box */}
                  <View style={s.floatingSuccessIcon}>
                    <Feather name="check-circle" size={48} color="#059669" />
                  </View>
                  <Text style={s.successTitle}>
                    {extractSubject === 'None' ? 'Article Extracted!' : 'Saved to Notes Tracker!'}
                  </Text>
                  <Text style={s.successBody}>
                    {extractSubject === 'None'
                      ? 'The article content has been scraped successfully and can now be read offline.'
                      : `The extracted content has been indexed under ${extractSubject}. It is now available in your Notes Tracker and Query Database.`
                    }
                  </Text>
                  <TouchableOpacity
                    style={s.successDoneBtn}
                    activeOpacity={0.85}
                    onPress={closeExtractModal}
                  >
                    <LinearGradient
                      colors={['#0284C7', '#0369A1']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    <Text style={s.sheetSaveText}>Done</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  {/* Article Previews List */}
                  {extractIds.length > 0 && !extractedContent && (
                    <View style={s.articlePreviewCard}>
                      <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
                      <LinearGradient
                        colors={['rgba(255, 255, 255, 0.85)', 'rgba(240, 249, 255, 0.65)']}
                        style={StyleSheet.absoluteFill}
                      />
                      <LinearGradient
                        colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={s.specularSheen}
                      />
                      {extractIds.slice(0, 3).map((id) => {
                        const a = displayArticles.find((x) => x.id === id);
                        if (!a) { return null; }
                        return (
                          <View key={id} style={s.articlePreviewRow}>
                            <Image
                              source={{ uri: getFaviconUrl(a.url) }}
                              style={s.previewFavicon}
                            />
                            <Text style={s.previewTitle} numberOfLines={1}>
                              {a.title}
                            </Text>
                            {a.extractedAt ? (
                              <Feather name="check-circle" size={13} color="#059669" style={{ marginLeft: 6 }} />
                            ) : null}
                          </View>
                        );
                      })}
                      {extractIds.length > 3 && (
                        <Text style={s.previewMore}>
                          +{extractIds.length - 3} more articles
                        </Text>
                      )}
                    </View>
                  )}

                  {/* Extraction State */}
                  {isExtracting ? (
                    <View style={s.loadingCard}>
                      <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
                      <LinearGradient
                        colors={['rgba(255, 255, 255, 0.92)', 'rgba(240, 249, 255, 0.80)']}
                        style={StyleSheet.absoluteFill}
                      />
                      <LinearGradient
                        colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={s.specularSheen}
                      />
                      <ActivityIndicator size="large" color="#0284C7" />
                      <Text style={s.loadingTitle}>Scraping & Synthesizing...</Text>
                      <Text style={s.loadingSubtext}>
                        Neural parsers are traversing the article DOM tree, stripping ads and banners, and converting text strictly into clean Markdown.
                      </Text>
                    </View>
                  ) : extractError ? (
                    <View style={s.errorCard}>
                      <Feather name="alert-circle" size={24} color="#EF4444" />
                      <Text style={s.errorText}>{extractError}</Text>
                    </View>
                  ) : extractedContent ? (
                    <View style={s.contentFlexWrapper}>
                      <View style={s.extractedScrollWrapper}>
                        <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={25} reducedTransparencyFallbackColor="#FFFFFF" />
                        <LinearGradient
                          colors={['rgba(255, 255, 255, 0.92)', 'rgba(240, 249, 255, 0.75)']}
                          style={StyleSheet.absoluteFill}
                        />
                        <LinearGradient
                          colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={s.specularSheen}
                        />

                        <ScrollView
                          style={s.extractedScrollView}
                          contentContainerStyle={{ padding: 18, paddingBottom: 36 }}
                          showsVerticalScrollIndicator={true}
                        >
                          <Markdown
                            style={{
                              body: { color: '#0F172A', fontSize: 14.5, lineHeight: 23, fontFamily: FONTS.ui },
                              heading1: { fontFamily: FONTS.title, color: '#0F172A', marginTop: 14, marginBottom: 8, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
                              heading2: { fontFamily: FONTS.title, color: '#0F172A', marginTop: 12, marginBottom: 6, fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
                              heading3: { fontFamily: FONTS.title, color: '#0F172A', marginTop: 10, marginBottom: 4, fontSize: 15, fontWeight: '600', letterSpacing: -0.1 },
                              paragraph: { marginBottom: 12, color: '#334155' },
                              blockquote: { backgroundColor: 'rgba(2, 132, 199, 0.08)', borderLeftColor: '#0284C7', borderLeftWidth: 3, paddingHorizontal: 12, paddingVertical: 6, marginVertical: 8, borderRadius: 4 },
                              code_block: { backgroundColor: 'rgba(15, 23, 42, 0.06)', borderRadius: 8, padding: 10 },
                            }}
                          >
                            {getMarkdownContent(extractedContent)}
                          </Markdown>
                        </ScrollView>
                      </View>

                      {!isViewOnly && (
                        <View style={s.saveConfigCard}>
                          <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
                          <LinearGradient
                            colors={['rgba(255, 255, 255, 0.92)', 'rgba(240, 249, 255, 0.85)']}
                            style={StyleSheet.absoluteFill}
                          />
                          <LinearGradient
                            colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={s.specularSheen}
                          />

                          {extractSubject !== 'None' && (
                            <View style={{ marginBottom: 10 }}>
                              <Text style={s.fieldLabel}>NOTE TITLE</Text>
                              <TextInput
                                style={s.noteTitleInput}
                                placeholder="Enter note title…"
                                placeholderTextColor="#94A3B8"
                                value={noteTitle}
                                onChangeText={setNoteTitle}
                              />
                            </View>
                          )}

                          <Text style={s.fieldLabel}>SAVE UNDER SUBJECT</Text>
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={s.subjectRow}
                          >
                            {['None', ...allSubjects].map((subj) => {
                              const active = extractSubject === subj;
                              return (
                                <TouchableOpacity
                                  key={subj}
                                  style={[s.subjectPill, active && s.subjectPillActive]}
                                  activeOpacity={0.8}
                                  onPress={() => {
                                    Haptics.selectionAsync();
                                    setExtractSubject(subj);
                                  }}
                                >
                                  {active && (
                                    <LinearGradient
                                      colors={['#0284C7', '#0369A1']}
                                      start={{ x: 0, y: 0 }}
                                      end={{ x: 1, y: 1 }}
                                      style={StyleSheet.absoluteFill}
                                    />
                                  )}
                                  <Text
                                    style={[
                                      s.subjectPillText,
                                      active && s.subjectPillTextActive,
                                    ]}
                                  >
                                    {subj}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </ScrollView>
                        </View>
                      )}
                    </View>
                  ) : null}

                  {/* Bottom Action Buttons */}
                  <View style={s.modalBottomRow}>
                    <TouchableOpacity
                      style={s.sheetCancelBtn}
                      activeOpacity={0.8}
                      onPress={closeExtractModal}
                      disabled={isExtracting || isSavingNote}
                    >
                      <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
                      <Text style={s.sheetCancelText}>
                        {isViewOnly ? 'Done' : 'Close'}
                      </Text>
                    </TouchableOpacity>

                    {extractedContent && !extractDone && !isViewOnly && (
                      <TouchableOpacity
                        style={s.sheetSaveBtn}
                        activeOpacity={0.85}
                        onPress={saveExtractedNote}
                        disabled={isSavingNote}
                      >
                        <LinearGradient
                          colors={['#0284C7', '#0369A1']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={StyleSheet.absoluteFill}
                        />
                        <LinearGradient
                          colors={['rgba(255, 255, 255, 0.8)', 'rgba(255, 255, 255, 0.1)']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                        />
                        {isSavingNote ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <>
                            <Feather name="bookmark" size={15} color="#FFFFFF" />
                            <Text style={s.sheetSaveText}>
                              {extractSubject === 'None' ? 'Mark Extracted' : 'Save to Tracker'}
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                </>
              )}
            </View>
          </SafeAreaView>
        </View>
      </Modal>

      {/* ─── FIREWALL & SECURITY ALERT POPUP (Frosted Glass Card) ─── */}
      <Modal
        visible={securityPopup.visible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSecurityPopup((prev) => ({ ...prev, visible: false }))}
      >
        <View style={s.securityModalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSecurityPopup((prev) => ({ ...prev, visible: false }))}
          />
          <View style={s.securityModalCard}>
            <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={30} reducedTransparencyFallbackColor="#FFFFFF" />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.98)', 'rgba(240, 249, 255, 0.95)']}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.specularSheen}
            />

            {/* Floating Outline Icon — NO box or circular background */}
            <View style={s.floatingSecurityIcon}>
              <Feather
                name={
                  securityPopup.type === 'FIREWALL'
                    ? 'shield'
                    : securityPopup.type === 'INVALID_URL'
                    ? 'slash'
                    : 'alert-triangle'
                }
                size={38}
                color={
                  securityPopup.type === 'FIREWALL'
                    ? '#EF4444'
                    : securityPopup.type === 'INVALID_URL'
                    ? '#F43F5E'
                    : '#F59E0B'
                }
              />
            </View>

            <Text style={s.securityModalTitle}>
              {securityPopup.title}
            </Text>

            {securityPopup.url ? (
              <View style={s.securityDomainBadge}>
                <Feather name="globe" size={12} color="#0284C7" />
                <Text style={s.securityDomainText} numberOfLines={1}>
                  {getDomain(securityPopup.url)}
                </Text>
              </View>
            ) : null}

            <Text style={s.securityModalMessage}>
              {securityPopup.message}
            </Text>

            <View style={s.securityTipBox}>
              <Feather name="info" size={15} color="#0284C7" style={{ marginTop: 2 }} />
              <Text style={s.securityTipText}>
                {securityPopup.title.includes('404')
                  ? 'The website domain is active, but the article path returned 404 Not Found. Make sure you are sharing the full article URL.'
                  : securityPopup.type === 'INVALID_URL'
                  ? 'Make sure you paste a link to an actual article or blog post, not an image or media link.'
                  : securityPopup.type === 'TOO_SHORT'
                  ? 'Incomplete snippets under 500 characters are hidden for quality. You can open and read the original article directly in your browser.'
                  : 'You can open and read the original article directly in your browser.'}
              </Text>
            </View>

            <View style={s.securityActions}>
              <TouchableOpacity
                style={s.securityPrimaryBtn}
                activeOpacity={0.85}
                onPress={() => {
                  const targetUrl = securityPopup.url;
                  setSecurityPopup((prev) => ({ ...prev, visible: false }));
                  if (targetUrl) {
                    Linking.openURL(targetUrl).catch((e) => console.error('Could not open URL:', e));
                  }
                }}
              >
                <LinearGradient
                  colors={['#0284C7', '#0369A1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.8)', 'rgba(255, 255, 255, 0.1)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                />
                <Feather name="external-link" size={15} color="#FFFFFF" />
                <Text style={s.securityPrimaryBtnText}>Open in Browser</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={s.securitySecondaryBtn}
                activeOpacity={0.8}
                onPress={() => setSecurityPopup((prev) => ({ ...prev, visible: false }))}
              >
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={16} reducedTransparencyFallbackColor="#FFFFFF" />
                <Text style={s.securitySecondaryBtnText}>Dismiss</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function styles(_colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: '#FFFFFF',
    },
    specularSheen: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 1.5,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: 6,
    },
    backBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 6,
      elevation: 2,
    },
    topRightActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 20,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
      elevation: 2,
    },
    statusPillText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#0284C7',
      fontFamily: FONTS.ui,
    },
    selectToggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 20,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
      elevation: 2,
    },
    selectToggleBtnActive: {
      borderColor: 'rgba(239, 68, 68, 0.4)',
    },
    selectToggleText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#0284C7',
      fontFamily: FONTS.ui,
    },
    heroSection: {
      paddingHorizontal: 20,
      paddingTop: 10,
      paddingBottom: 14,
    },
    heroTitle: {
      fontSize: 28,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.heading,
      letterSpacing: -0.5,
    },
    heroSubtitle: {
      fontSize: 13,
      color: '#64748B',
      marginTop: 4,
      fontFamily: FONTS.ui,
    },
    hintBanner: {
      marginHorizontal: 18,
      marginBottom: 12,
      padding: 14,
      borderRadius: 18,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.06,
      shadowRadius: 10,
      elevation: 2,
    },
    hintIconRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
    },
    hintTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.heading,
      marginBottom: 2,
    },
    hintText: {
      fontSize: 12.5,
      lineHeight: 18,
      color: '#475569',
      fontFamily: FONTS.ui,
    },
    listContent: {
      paddingHorizontal: 18,
      paddingBottom: 120,
      gap: 12,
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 32,
      paddingTop: 40,
    },
    emptyInner: {
      alignItems: 'center',
      width: '100%',
      maxWidth: 320,
    },
    emptyIconFloat: {
      marginBottom: 16,
    },
    emptyTitle: {
      fontSize: 20,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.heading,
      marginBottom: 8,
      textAlign: 'center',
    },
    emptyBody: {
      fontSize: 13.5,
      textAlign: 'center',
      lineHeight: 20,
      color: '#64748B',
      fontFamily: FONTS.ui,
      marginBottom: 22,
    },
    emptyAddBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 22,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 10,
      elevation: 4,
    },
    emptyAddBtnText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '600',
      fontFamily: FONTS.ui,
    },
    articleCard: {
      borderRadius: 20,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      padding: 14,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 12,
      elevation: 3,
    },
    articleCardSelected: {
      borderColor: '#0284C7',
    },
    cardTopStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 9,
    },
    cardMetaLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
      marginRight: 10,
    },
    checkbox: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1.8,
      borderColor: '#94A3B8',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255, 255, 255, 0.8)',
    },
    checkboxSelected: {
      backgroundColor: '#0284C7',
      borderColor: '#0284C7',
    },
    faviconWrapper: {
      width: 32,
      height: 32,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.9)',
      backgroundColor: 'rgba(255, 255, 255, 0.85)',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05,
      shadowRadius: 3,
    },
    favicon: {
      width: 20,
      height: 20,
      borderRadius: 5,
    },
    domainMetaBox: {
      flex: 1,
    },
    domainRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    domainText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#0284C7',
      fontFamily: FONTS.ui,
      maxWidth: 135,
    },
    dateText: {
      fontSize: 11,
      color: '#64748B',
      fontFamily: FONTS.ui,
      marginTop: 1,
    },
    cardMetaRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    statusText: {
      fontSize: 11.5,
      fontWeight: '600',
      fontFamily: FONTS.ui,
    },
    trashActionBtn: {
      padding: 4,
    },
    articleTitle: {
      fontSize: 15.5,
      lineHeight: 22,
      color: '#0F172A',
      fontWeight: '700',
      fontFamily: FONTS.title,
      letterSpacing: -0.25,
    },
    cardFooterStrip: {
      marginTop: 10,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: 'rgba(2, 132, 199, 0.08)',
    },
    extractBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderRadius: 12,
      paddingVertical: 8,
      paddingHorizontal: 14,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.16,
      shadowRadius: 4,
      elevation: 2,
    },
    extractBtnText: {
      fontSize: 12,
      fontWeight: '700',
      fontFamily: FONTS.ui,
    },
    multiBar: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      padding: 16,
      borderTopWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.08,
      shadowRadius: 16,
      elevation: 8,
    },
    multiBarBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderRadius: 16,
      paddingVertical: 14,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 10,
      elevation: 4,
    },
    multiBarBtnText: {
      fontSize: 14.5,
      fontWeight: '700',
      color: '#FFFFFF',
      fontFamily: FONTS.ui,
    },
    fab: {
      position: 'absolute',
      bottom: 100,
      right: 20,
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.35,
      shadowRadius: 16,
      elevation: 8,
      overflow: 'hidden',
    },
    sheetBackdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
    },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      borderTopWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      padding: 22,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: -8 },
      shadowOpacity: 0.12,
      shadowRadius: 24,
      elevation: 10,
    },
    sheetHandle: {
      width: 40,
      height: 4.5,
      borderRadius: 3,
      backgroundColor: 'rgba(148, 163, 184, 0.5)',
      alignSelf: 'center',
      marginBottom: 16,
    },
    sheetTitle: {
      fontSize: 20,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.heading,
      marginBottom: 6,
    },
    sheetSub: {
      fontSize: 13.5,
      lineHeight: 19,
      color: '#64748B',
      fontFamily: FONTS.ui,
      marginBottom: 18,
    },
    urlInputRow: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: 18,
    },
    urlInput: {
      flex: 1,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.9)',
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 14.5,
      color: '#0F172A',
      backgroundColor: 'rgba(255, 255, 255, 0.85)',
      fontFamily: FONTS.ui,
    },
    pasteBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 16,
      borderRadius: 14,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.22,
      shadowRadius: 6,
      elevation: 3,
    },
    pasteBtnText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.5,
      fontFamily: FONTS.ui,
    },
    sheetRow: {
      flexDirection: 'row',
      gap: 12,
    },
    sheetCancelBtn: {
      flex: 1,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      borderRadius: 14,
      paddingVertical: 13,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    sheetCancelText: {
      fontSize: 14.5,
      fontWeight: '600',
      color: '#64748B',
      fontFamily: FONTS.ui,
    },
    sheetSaveBtn: {
      flex: 2,
      borderRadius: 14,
      paddingVertical: 13,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: 8,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 10,
      elevation: 4,
    },
    sheetSaveText: {
      fontSize: 14.5,
      fontWeight: '700',
      color: '#FFFFFF',
      fontFamily: FONTS.ui,
    },
    modalRoot: {
      flex: 1,
      backgroundColor: '#FFFFFF',
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: 10,
    },
    modalTitleWrap: {
      flex: 1,
      alignItems: 'center',
    },
    modalTitleText: {
      fontSize: 18,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.heading,
    },
    modalSubText: {
      fontSize: 11.5,
      color: '#64748B',
      fontFamily: FONTS.ui,
      marginTop: 2,
    },
    modalBody: {
      flex: 1,
      paddingHorizontal: 18,
      paddingBottom: 16,
    },
    articlePreviewCard: {
      borderRadius: 16,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      padding: 12,
      marginBottom: 12,
      gap: 8,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 6,
    },
    articlePreviewRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    previewFavicon: {
      width: 18,
      height: 18,
      borderRadius: 4,
    },
    previewTitle: {
      flex: 1,
      fontSize: 12.5,
      color: '#0F172A',
      fontWeight: '500',
      fontFamily: FONTS.ui,
    },
    previewMore: {
      fontSize: 11.5,
      color: '#64748B',
      fontFamily: FONTS.ui,
      paddingTop: 2,
    },
    loadingCard: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
      borderRadius: 22,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      gap: 12,
      marginVertical: 10,
    },
    loadingTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.heading,
    },
    loadingSubtext: {
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 19,
      color: '#64748B',
      fontFamily: FONTS.ui,
      maxWidth: 280,
    },
    errorCard: {
      padding: 18,
      borderRadius: 16,
      backgroundColor: 'rgba(239, 68, 68, 0.08)',
      borderWidth: 1,
      borderColor: 'rgba(239, 68, 68, 0.25)',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginVertical: 12,
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      color: '#DC2626',
      lineHeight: 18,
      fontFamily: FONTS.ui,
    },
    contentFlexWrapper: {
      flex: 1,
      gap: 10,
    },
    extractedScrollWrapper: {
      flex: 1,
      borderRadius: 20,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.06,
      shadowRadius: 10,
    },
    extractedScrollView: {
      flex: 1,
    },
    saveConfigCard: {
      borderRadius: 18,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      padding: 14,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 6,
    },
    fieldLabel: {
      fontSize: 11,
      fontWeight: '700',
      color: '#64748B',
      letterSpacing: 0.6,
      fontFamily: FONTS.ui,
      marginBottom: 6,
    },
    noteTitleInput: {
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.9)',
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontSize: 13.5,
      color: '#0F172A',
      backgroundColor: 'rgba(255, 255, 255, 0.85)',
      fontFamily: FONTS.ui,
    },
    subjectRow: {
      flexDirection: 'row',
      gap: 8,
      paddingVertical: 2,
    },
    subjectPill: {
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      borderRadius: 18,
      paddingHorizontal: 13,
      paddingVertical: 6,
      backgroundColor: 'rgba(255, 255, 255, 0.7)',
      overflow: 'hidden',
    },
    subjectPillActive: {
      borderColor: '#0284C7',
    },
    subjectPillText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#64748B',
      fontFamily: FONTS.ui,
    },
    subjectPillTextActive: {
      color: '#FFFFFF',
    },
    modalBottomRow: {
      flexDirection: 'row',
      gap: 12,
      paddingTop: 10,
    },
    successCard: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 28,
      borderRadius: 24,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
      marginVertical: 20,
    },
    floatingSuccessIcon: {
      marginBottom: 16,
    },
    successTitle: {
      fontSize: 22,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.heading,
      marginBottom: 8,
      textAlign: 'center',
    },
    successBody: {
      fontSize: 14,
      lineHeight: 21,
      color: '#64748B',
      fontFamily: FONTS.ui,
      textAlign: 'center',
      maxWidth: 300,
      marginBottom: 24,
    },
    successDoneBtn: {
      paddingHorizontal: 36,
      paddingVertical: 13,
      borderRadius: 18,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 10,
      elevation: 4,
    },
    securityModalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.55)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
    },
    securityModalCard: {
      width: '100%',
      maxWidth: 360,
      borderRadius: 26,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      padding: 24,
      alignItems: 'center',
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.20,
      shadowRadius: 24,
      elevation: 12,
    },
    floatingSecurityIcon: {
      marginBottom: 14,
    },
    securityModalTitle: {
      fontSize: 19,
      fontWeight: '700',
      color: '#0F172A',
      fontFamily: FONTS.heading,
      textAlign: 'center',
      marginBottom: 8,
    },
    securityDomainBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 11,
      paddingVertical: 4,
      borderRadius: 14,
      backgroundColor: 'rgba(2, 132, 199, 0.08)',
      borderWidth: 1,
      borderColor: 'rgba(2, 132, 199, 0.18)',
      marginBottom: 12,
    },
    securityDomainText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: '#0284C7',
      fontFamily: FONTS.ui,
    },
    securityModalMessage: {
      fontSize: 13,
      lineHeight: 19,
      color: '#475569',
      fontFamily: FONTS.ui,
      textAlign: 'center',
      marginBottom: 16,
    },
    securityTipBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 9,
      padding: 12,
      borderRadius: 14,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      backgroundColor: 'rgba(255, 255, 255, 0.75)',
      marginBottom: 20,
      width: '100%',
    },
    securityTipText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      color: '#334155',
      fontFamily: FONTS.ui,
    },
    securityActions: {
      width: '100%',
      gap: 10,
    },
    securityPrimaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderRadius: 15,
      paddingVertical: 13,
      overflow: 'hidden',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 10,
      elevation: 4,
    },
    securityPrimaryBtnText: {
      color: '#FFFFFF',
      fontSize: 14.5,
      fontWeight: '700',
      fontFamily: FONTS.ui,
    },
    securitySecondaryBtn: {
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 15,
      paddingVertical: 11,
      borderWidth: 1.2,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      overflow: 'hidden',
    },
    securitySecondaryBtnText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: '#64748B',
      fontFamily: FONTS.ui,
    },
  });
}
