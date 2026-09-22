import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'), notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'), selectionAsync: () => ReactNativeHapticFeedback.trigger('selection') };

import Clipboard from '@react-native-clipboard/clipboard';
import React, { useEffect, useMemo, useState, useCallback } from 'react';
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

  const [_readingArticle, setReadingArticle] = useState<SavedArticle | null>(null);
  const [_showArticleModal, setShowArticleModal] = useState(false);
  const [_extractingArticle, setExtractingArticle] = useState<SavedArticle | null>(null);

  const { user, loading: authLoading } = useAuth();
  const handledSharedUrlRef = React.useRef<string | null>(null);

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
    if (!extractedContent) {return;}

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
    } catch (err) {
      setExtractError('Failed to save note.');
    } finally {
      setIsSavingNote(false);
    }
  };

  // Auth guard is placed below state declarations (line ~217)
  // so isExtracting and isSavingNote are in scope.
  useEffect(() => {
    const sharedUrl = route?.params?.sharedUrl;
    const key = `${sharedUrl}_${route?.params?.sharedAt || ''}`;
    if (sharedUrl && handledSharedUrlRef.current !== key) {
      handledSharedUrlRef.current = key;
      const autoEx = route?.params?.autoExtract || route?.params?.autoStart;
      const paramTitle = route?.params?.title;
      navigation.setParams({ sharedUrl: undefined, autoExtract: undefined, autoStart: undefined, sharedAt: undefined, title: undefined });

      let url = sharedUrl.trim().replace(/[.,;:!)]+$/, '');
      if (!url.startsWith('http')) {
        url = 'https://' + url;
      }
      const existing = savedArticles.find(a => a.url.toLowerCase() === url.toLowerCase());
      if (existing) {
        setReadingArticle(existing);
        setIsViewOnly(true);
        setShowArticleModal(true);
      } else if (autoEx) {
        const artId = `art_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const newArt: SavedArticle = {
          id: artId,
          url: url,
          title: paramTitle || getDomain(url),
          savedAt: Date.now(),
          status: 'extracting',
          extractStatus: 'running',
          subject: 'General',
        };
        addSavedArticle(newArt);
        setExtractingArticle(newArt);
        setIsViewOnly(false);
        setIsExtracting(true);
        setShowExtractModal(true);
        performExtraction([artId], [newArt]);
      } else {
        setUrlInput(sharedUrl);
        setShowAddModal(true);
      }
    }
  }, [route?.params?.sharedUrl, route?.params?.sharedAt, route?.params?.autoExtract, route?.params?.autoStart, route?.params?.title, savedArticles, addSavedArticle, performExtraction, navigation]);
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

  const [multiSelect, setMultiSelect] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);



  // Strict Authentication Guard — skip redirect while article is extracting or saving
  useEffect(() => {
    if (!authLoading && !user && !isExtracting && !isSavingNote) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    }
  }, [user, authLoading, navigation, isExtracting, isSavingNote]);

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

  function toggleSelect(id: string) {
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
    if (!url) {return;}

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
    const first = savedArticles.find((a) => ids[0] === a.id);
    setExtractIds(ids);
    setNoteTitle(first ? first.title : '');
    setExtractSubject('None');
    setExtractError('');
    setExtractDone(false);
    setExtractedContent(null);
    setIsViewOnly(viewOnly);
    setShowExtractModal(true);
    performExtraction(ids);
  }



  function renderArticle({ item }: { item: SavedArticle }) {
    const isSelected = selected.includes(item.id);
    const contentVal = validateArticleContent(item.content);
    const isExtracted = contentVal.isValid && !!item.extractedAt;
    const isFirewallBlocked = !contentVal.isValid && !!item.content && contentVal.reason === 'FIREWALL';
    const isTooShort = !contentVal.isValid && !!item.content && contentVal.reason === 'TOO_SHORT';

    return (
      <TouchableOpacity
        style={[
          s.articleCard,
          { borderColor: isSelected ? colors.primary : colors.border },
          isSelected && { backgroundColor: colors.primary + '0D' },
        ]}
        activeOpacity={0.75}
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
        {multiSelect && (
          <View
            style={[
              s.checkbox,
              isSelected && { backgroundColor: colors.primary, borderColor: colors.primary },
            ]}
          >
            {isSelected && <Feather name="check" size={12} color="#fff" />}
          </View>
        )}

        <Image
          source={{ uri: getFaviconUrl(item.url) }}
          style={s.favicon}
        />

        <View style={s.articleInfo}>
          <Text style={[s.articleTitle, { color: colors.foreground }]} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={[s.articleMeta, { color: colors.mutedForeground }]}>
            {getDomain(item.url)} · {formatDate(item.savedAt)}
          </Text>
        </View>

        <View style={s.articleRight}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
            <TouchableOpacity onPress={() => removeSavedArticle(item.id)} style={{ padding: 4 }}>
              <Feather name="trash-2" size={14} color="#EF4444" />
            </TouchableOpacity>
            {isExtracted ? (
              <View style={[s.statusBadge, { backgroundColor: '#10B98120' }]}>
                <Feather name="check-circle" size={11} color="#10B981" />
                <Text style={[s.statusText, { color: '#10B981' }]}>Extracted</Text>
              </View>
            ) : isFirewallBlocked ? (
              <View style={[s.statusBadge, { backgroundColor: '#EF444420' }]}>
                <Feather name="shield" size={11} color="#EF4444" />
                <Text style={[s.statusText, { color: '#EF4444' }]}>Firewall</Text>
              </View>
            ) : isTooShort ? (
              <View style={[s.statusBadge, { backgroundColor: '#F59E0B20' }]}>
                <Feather name="alert-triangle" size={11} color="#F59E0B" />
                <Text style={[s.statusText, { color: '#F59E0B' }]}>Protected</Text>
              </View>
            ) : (
              <View style={[s.statusBadge, { backgroundColor: colors.primary + '18' }]}>
                <Feather name="clock" size={11} color={colors.primary} />
                <Text style={[s.statusText, { color: colors.primary }]}>New</Text>
              </View>
            )}
          </View>
          {!multiSelect && !isExtracted && (
            <TouchableOpacity
              style={[s.extractBtn, { borderColor: isFirewallBlocked || isTooShort ? colors.border : colors.primary }]}
              onPress={() => openExtractModal([item.id])}
            >
              <Text style={[s.extractBtnText, { color: isFirewallBlocked || isTooShort ? colors.mutedForeground : colors.primary }]}>
                {isFirewallBlocked || isTooShort ? 'Retry' : 'Extract'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <View style={[s.root, { backgroundColor: colors.background, paddingTop: insets.top }]}>

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity
          onPress={() => {
            if (navigation?.canGoBack && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Tabs');
            }
          }}
          style={[s.backBtn, { backgroundColor: colors.card }]}
        >
          <Feather name="arrow-left" size={20} color={colors.foreground} />
        </TouchableOpacity>
        <View>
          <Text style={[s.headerTitle, { color: colors.foreground }]}>Saved Articles</Text>
          <Text style={[s.headerSub, { color: colors.mutedForeground }]}>
            {savedArticles.length} article{savedArticles.length !== 1 ? 's' : ''} saved
          </Text>
        </View>
        {savedArticles.length > 0 && (
          <TouchableOpacity
            style={[s.selectBtn, { borderColor: colors.border }]}
            onPress={() => {
              setMultiSelect((v) => !v);
              setSelected([]);
            }}
          >
            <Text style={[s.selectBtnText, { color: multiSelect ? colors.primary : colors.mutedForeground }]}>
              {multiSelect ? 'Cancel' : 'Select'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Share hint banner */}
      {savedArticles.length === 0 && (
        <View style={[s.hintBanner, { backgroundColor: colors.primary + '12', borderColor: colors.primary + '30' }]}>
          <Feather name="share-2" size={16} color={colors.primary} />
          <Text style={[s.hintText, { color: colors.primary }]}>
            {Platform.OS === 'android'
              ? "Share any webpage to PrepAssist using your browser's Share button — it'll appear here instantly."
              : 'Tap + to paste a URL, or use the Share sheet → Copy Link → paste it here. iOS Share Extension coming soon.'}
          </Text>
        </View>
      )}

      {/* List */}
      <FlatList
        data={savedArticles}
        keyExtractor={(a) => a.id}
        renderItem={renderArticle}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={
          savedArticles.length === 0 ? s.emptyContainer : s.listContent
        }
        ListEmptyComponent={
          <View style={s.emptyInner}>
            <View style={[s.emptyIcon, { backgroundColor: colors.primary + '15' }]}>
              <Feather name="bookmark" size={36} color={colors.primary} />
            </View>
            <Text style={[s.emptyTitle, { color: colors.foreground }]}>No saved articles yet</Text>
            <Text style={[s.emptyBody, { color: colors.mutedForeground }]}>
              Articles you save from other apps will appear here. Tap + to add a URL manually.
            </Text>
          </View>
        }
      />

      {/* Multi-select bottom bar */}
      {multiSelect && selected.length > 0 && (
        <View style={[s.multiBar, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
          <TouchableOpacity
            style={[s.multiBarBtn, { backgroundColor: colors.primary }]}
            onPress={() => openExtractModal(selected)}
          >
            <Feather name="download" size={16} color="#fff" />
            <Text style={s.multiBarBtnText}>
              Extract {selected.length} Article{selected.length > 1 ? 's' : ''}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* FAB */}
      <TouchableOpacity
        style={[s.fab, { backgroundColor: colors.primary }]}
        onPress={() => {
          setUrlInput('');
          setShowAddModal(true);
        }}
        activeOpacity={0.85}
      >
        <Feather name="plus" size={26} color="#fff" />
      </TouchableOpacity>

      {/* ── Add URL Overlay (Fix for iOS Paste Bug) ── */}
      <Modal visible={showAddModal} transparent animationType="fade" onRequestClose={() => setShowAddModal(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowAddModal(false)} />
          <View style={[s.sheet, { backgroundColor: colors.background, paddingBottom: Platform.OS === 'ios' ? insets.bottom + 20 : 36 }]}>
            <View style={[s.sheetHandle, { backgroundColor: colors.border }]} />
            <Text style={[s.sheetTitle, { color: colors.foreground }]}>Add Article URL</Text>
            <Text style={[s.sheetSub, { color: colors.mutedForeground }]}>
              Paste a link to any article, news page, or blog post.
            </Text>

            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
              <TextInput
                style={[s.urlInput, { flex: 1, marginBottom: 0, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.muted }]}
                placeholder="https://..."
                placeholderTextColor={colors.mutedForeground}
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
                style={{ justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, backgroundColor: colors.primary, borderRadius: 12, shadowColor: colors.primary, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4, elevation: 4 }}
                onPress={async () => {
                  try {
                    const text = await Clipboard.getString();
                    if (text) {
                      setUrlInput(text);
                      Haptics.notificationAsync();
                    } else {
                      Alert.alert('Clipboard Empty', "No text found in clipboard. If you are using the Simulator, press Cmd+V or check 'Automatically Sync Pasteboard' in the Edit menu.");
                    }
                  } catch (e) {
                    Alert.alert('Paste Error', 'Failed to access clipboard.');
                  }
                }}
              >
                <Feather name="clipboard" size={24} color="#fff" />
                <Text style={{ color: '#fff', fontSize: 10, fontWeight: 'bold', marginTop: 4 }}>PASTE</Text>
              </TouchableOpacity>
            </View>

            <View style={s.sheetRow}>
              <TouchableOpacity
                style={[s.sheetCancelBtn, { borderColor: colors.border }]}
                onPress={() => setShowAddModal(false)}
              >
                <Text style={[s.sheetCancelText, { color: colors.mutedForeground }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.sheetSaveBtn, { backgroundColor: colors.primary }]}
                onPress={handleAddUrl}
              >
                <Text style={s.sheetSaveText}>Save Article</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Extract Modal ── */}
      <Modal
        visible={showExtractModal}
        transparent={false}
        animationType="slide"
        onRequestClose={closeExtractModal}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
          <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20, backgroundColor: colors.background }}>
            {/* Custom handle for full screen modal to allow swiping down or just visual indicator */}
            <View style={[s.sheetHandle, { backgroundColor: colors.border }]} />

            {extractDone ? (
              <View style={s.successState}>
                <View style={[s.successIcon, { backgroundColor: '#10B98120' }]}>
                  <Feather name="check-circle" size={40} color="#10B981" />
                </View>
                <Text style={[s.successTitle, { color: colors.foreground }]}>
                  {extractSubject === 'None' ? 'Article Extracted!' : 'Saved to Notes!'}
                </Text>
                <Text style={[s.successBody, { color: colors.mutedForeground }]}>
                  {extractSubject === 'None'
                    ? 'The article content has been scraped successfully and can now be read offline.'
                    : <>The extracted content has been saved under <Text style={{ color: colors.primary }}>{extractSubject}</Text>.</>
                  }
                </Text>
                <TouchableOpacity
                  style={[s.sheetSaveBtn, { backgroundColor: colors.primary, marginTop: 20 }]}
                  onPress={closeExtractModal}
                >
                  <Text style={s.sheetSaveText}>Done</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {isViewOnly ? (
                  <Text style={[s.sheetTitle, { color: colors.foreground, marginBottom: 16 }]}>Extracted Content</Text>
                ) : (
                  <>
                    <Text style={[s.sheetTitle, { color: colors.foreground }]}>Extract & Save as Note</Text>
                    <Text style={[s.sheetSub, { color: colors.mutedForeground }]}>
                      {extractIds.length === 1
                        ? 'The article content will be scraped and saved as a note.'
                        : `Content from ${extractIds.length} articles will be merged into one note.`}
                    </Text>

                    {/* Article previews */}
                    <View style={[s.articlePreviewList, { borderColor: colors.border }]}>
                      {extractIds.slice(0, 3).map((id) => {
                        const a = savedArticles.find((x) => x.id === id);
                        if (!a) {return null;}
                        return (
                          <View key={id} style={s.articlePreviewRow}>
                            <Image
                              source={{ uri: getFaviconUrl(a.url) }}
                              style={s.previewFavicon}

                            />
                            <Text
                              style={[s.previewTitle, { color: colors.foreground }]}
                              numberOfLines={1}
                            >
                              {a.title}
                            </Text>
                            {a.extractedAt && (
                              <Feather name="check-circle" size={13} color="#10B981" style={{ marginLeft: 4 }} />
                            )}
                          </View>
                        );
                      })}
                      {extractIds.length > 3 && (
                        <Text style={[s.previewMore, { color: colors.mutedForeground }]}>
                          +{extractIds.length - 3} more
                        </Text>
                      )}
                    </View>
                  </>
                )}

                {isExtracting ? (
                  <View style={s.loadingBox}>
                    <ActivityIndicator size="large" color={colors.primary} />
                    <Text style={[s.loadingText, { color: colors.foreground }]}>Scraping Resource...</Text>
                    <Text style={[s.loadingSubtext, { color: colors.mutedForeground }]}>
                      Neural language models are parsing the HTML DOM and transforming unstructured data strictly into Markdown...
                    </Text>
                  </View>
                ) : extractError ? (
                  <Text style={s.errorText}>{extractError}</Text>
                ) : extractedContent ? (
                  <>
                    <View style={{ flex: 1, marginVertical: 12 }}>
                      <ScrollView
                        style={[s.extractedContentBox, { backgroundColor: colors.muted, borderColor: colors.border }]}
                        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
                      >
                        <Markdown
                          style={{
                            body: { color: colors.foreground, fontSize: 14, lineHeight: 22 },
                            heading1: { marginTop: 0, lineHeight: 40 },
                            heading2: { marginTop: 0, lineHeight: 34 },
                            heading3: { marginTop: 0, lineHeight: 28 },
                          }}
                        >
                          {getMarkdownContent(extractedContent)}
                        </Markdown>
                      </ScrollView>
                    </View>

                    {extractDone ? (
                      <View style={s.successBox}>
                        <Feather name="check-circle" size={20} color="#10B981" />
                        <Text style={s.successText}>Embedded to Notes Vault Successfully!</Text>
                      </View>
                    ) : (
                      <View style={[s.saveForm, { borderTopColor: colors.border }]}>
                        {extractSubject !== 'None' && (
                          <>
                            <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Note Title</Text>
                            <TextInput
                              style={[s.urlInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                              placeholder="Enter note title…"
                              placeholderTextColor={colors.mutedForeground}
                              value={noteTitle}
                              onChangeText={setNoteTitle}
                            />
                          </>
                        )}

                        <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Save under Subject</Text>
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          style={s.subjectScroll}
                          contentContainerStyle={s.subjectRow}
                        >
                          {['None', ...allSubjects].map((subj) => {
                            const active = extractSubject === subj;
                            return (
                              <TouchableOpacity
                                key={subj}
                                style={[
                                  s.subjectPill,
                                  { borderColor: active ? colors.primary : colors.border },
                                  active && { backgroundColor: colors.primary },
                                ]}
                                onPress={() => setExtractSubject(subj)}
                              >
                                <Text
                                  style={[
                                    s.subjectPillText,
                                    { color: active ? '#fff' : colors.mutedForeground },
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
                  </>
                ) : null}

                <View style={s.sheetRow}>
                  <TouchableOpacity
                    style={[s.sheetCancelBtn, { borderColor: colors.border }]}
                    onPress={closeExtractModal}
                    disabled={isExtracting || isSavingNote}
                  >
                    <Text style={[s.sheetCancelText, { color: colors.mutedForeground }]}>Close</Text>
                  </TouchableOpacity>
                  {extractedContent && !extractDone && (
                    <TouchableOpacity
                      style={[s.sheetSaveBtn, { backgroundColor: colors.primary, opacity: isSavingNote ? 0.7 : 1 }]}
                      onPress={saveExtractedNote}
                      disabled={isSavingNote}
                    >
                      {isSavingNote ? (
                        <ActivityIndicator color="#fff" size="small" />
                      ) : (
                        <Text style={s.sheetSaveText}>{extractSubject === 'None' ? 'Mark as Extracted' : 'Save to Notes Tracker'}</Text>
                      )}
                    </TouchableOpacity>
                  )}
                </View>
              </>
            )}
          </View>
        </SafeAreaView>
      </Modal>

      {/* ── Firewall & Security Alert Popup ── */}
      <Modal
        visible={securityPopup.visible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSecurityPopup((prev) => ({ ...prev, visible: false }))}
      >
        <View style={s.securityModalBackdrop}>
          <View style={[s.securityModalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View
              style={[
                s.securityIconCircle,
                {
                  backgroundColor:
                    securityPopup.type === 'FIREWALL'
                      ? 'rgba(239, 68, 68, 0.12)'
                      : securityPopup.type === 'INVALID_URL'
                      ? 'rgba(244, 63, 94, 0.12)'
                      : 'rgba(245, 158, 11, 0.12)',
                },
              ]}
            >
              <Feather
                name={
                  securityPopup.type === 'FIREWALL'
                    ? 'shield'
                    : securityPopup.type === 'INVALID_URL'
                    ? 'slash'
                    : 'alert-triangle'
                }
                size={34}
                color={
                  securityPopup.type === 'FIREWALL'
                    ? '#EF4444'
                    : securityPopup.type === 'INVALID_URL'
                    ? '#F43F5E'
                    : '#F59E0B'
                }
              />
            </View>

            <Text style={[s.securityModalTitle, { color: colors.foreground }]}>
              {securityPopup.title}
            </Text>

            {securityPopup.url ? (
              <View style={[s.securityDomainBadge, { backgroundColor: colors.muted, borderColor: colors.border }]}>
                <Feather name="globe" size={12} color={colors.mutedForeground} />
                <Text style={[s.securityDomainText, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {getDomain(securityPopup.url)}
                </Text>
              </View>
            ) : null}

            <Text style={[s.securityModalMessage, { color: colors.mutedForeground }]}>
              {securityPopup.message}
            </Text>

            <View style={[s.securityTipBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Feather name="info" size={14} color={colors.primary} style={{ marginTop: 2 }} />
              <Text style={[s.securityTipText, { color: colors.foreground }]}>
                {securityPopup.title.includes('404')
                  ? 'The website domain is active, but the article path returned 404 Not Found. Make sure you are sharing the full article URL.'
                  : securityPopup.type === 'INVALID_URL'
                  ? 'Make sure you paste a link to an actual article or blog post, not an image or media link.'
                  : securityPopup.type === 'TOO_SHORT'
                  ? 'Incomplete snippets under 500 characters are hidden for quality. You can open and read the original article directly.'
                  : 'You can open and read the original article directly in your browser.'}
              </Text>
            </View>

            <View style={s.securityActions}>
              <TouchableOpacity
                style={[s.securityPrimaryBtn, { backgroundColor: colors.primary }]}
                onPress={() => {
                  const targetUrl = securityPopup.url;
                  setSecurityPopup((prev) => ({ ...prev, visible: false }));
                  if (targetUrl) {
                    Linking.openURL(targetUrl).catch((e) => console.error('Could not open URL:', e));
                  }
                }}
              >
                <Feather name="external-link" size={16} color="#fff" />
                <Text style={s.securityPrimaryBtnText}>Open in Browser</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.securitySecondaryBtn, { borderColor: colors.border }]}
                onPress={() => setSecurityPopup((prev) => ({ ...prev, visible: false }))}
              >
                <Text style={[s.securitySecondaryBtnText, { color: colors.mutedForeground }]}>Dismiss</Text>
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
    root: { flex: 1 },
    backBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: 12,
    },
    headerTitle: {
      fontSize: 24,
      },
    headerSub: {
      fontSize: 13,
      marginTop: 2,
    },
    selectBtn: {
      borderWidth: 1,
      borderRadius: 20,
      paddingHorizontal: 14,
      paddingVertical: 6,
    },
    selectBtnText: {
      fontSize: 13,
      },
    hintBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      marginHorizontal: 16,
      marginBottom: 10,
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
    },
    hintText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
    },
    listContent: {
      paddingHorizontal: 16,
      paddingBottom: 120,
      gap: 10,
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 32,
    },
    emptyInner: { alignItems: 'center' },
    emptyIcon: {
      width: 80,
      height: 80,
      borderRadius: 40,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    emptyTitle: {
      fontSize: 18,
      marginBottom: 8,
      textAlign: 'center',
    },
    emptyBody: {
      fontSize: 14,
      textAlign: 'center',
      lineHeight: 21,
    },
    articleCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderRadius: 14,
      borderWidth: 1,
      padding: 12,
    },
    checkbox: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 2,
      borderColor: '#CBD5E1',
      alignItems: 'center',
      justifyContent: 'center',
    },
    favicon: {
      width: 36,
      height: 36,
      borderRadius: 8,
      backgroundColor: '#E2E8F0',
    },
    articleInfo: {
      flex: 1,
      gap: 4,
    },
    articleTitle: {
      fontSize: 14,
      lineHeight: 20,
    },
    articleMeta: {
      fontSize: 12,
      },
    articleRight: {
      alignItems: 'flex-end',
      gap: 8,
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderRadius: 20,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    statusText: {
      fontSize: 11,
      },
    extractBtn: {
      borderWidth: 1,
      borderRadius: 20,
      paddingHorizontal: 12,
      paddingVertical: 5,
    },
    extractBtnText: {
      fontSize: 12,
      },
    multiBar: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      padding: 16,
      paddingBottom: 32,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    multiBarBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderRadius: 14,
      paddingVertical: 14,
    },
    multiBarBtnText: {
      fontSize: 15,
      color: '#fff',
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
      shadowColor: '#4F39F6',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.3,
      shadowRadius: 8,
      elevation: 8,
    },
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.4)',
    },
    sheet: {
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      paddingBottom: 36,
    },
    extractSheet: {
      maxHeight: '88%',
    },
    sheetHandle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      alignSelf: 'center',
      marginBottom: 16,
    },
    sheetTitle: {
      fontSize: 18,
      marginBottom: 6,
    },
    sheetSub: {
      fontSize: 14,
      lineHeight: 20,
      marginBottom: 16,
    },
    urlInput: {
      borderWidth: 1,
      borderRadius: 12,
      padding: 13,
      fontSize: 15,
      marginBottom: 16,
    },
    sheetRow: {
      flexDirection: 'row',
      gap: 10,
    },
    sheetCancelBtn: {
      flex: 1,
      borderWidth: 1,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: 'center',
    },
    sheetCancelText: {
      fontSize: 15,
      },
    sheetSaveBtn: {
      flex: 2,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: 6,
    },
    sheetSaveText: {
      fontSize: 15,
      color: '#fff',
    },
    articlePreviewList: {
      borderWidth: 1,
      borderRadius: 12,
      padding: 12,
      marginBottom: 14,
      gap: 8,
    },
    loadingBox: {
      padding: 24,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      minHeight: 180,
    },
    loadingText: {
      fontSize: 16,
      },
    loadingSubtext: {
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 20,
    },
    extractedContentBox: {
      flex: 1,
      borderWidth: 1,
      borderRadius: 12,
      padding: 16,
      marginBottom: 16,
    },
    extractedText: {
      fontSize: 14,
      lineHeight: 24,
    },
    successBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      padding: 16,
      backgroundColor: '#ECFDF5',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: '#A7F3D0',
      marginBottom: 16,
    },
    successText: {
      fontSize: 14,
      color: '#065F46',
    },
    saveForm: {
      paddingTop: 16,
      borderTopWidth: 1,
      marginBottom: 16,
    },
    articlePreviewRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    previewFavicon: {
      width: 20,
      height: 20,
      borderRadius: 4,
      backgroundColor: '#E2E8F0',
    },
    previewTitle: {
      flex: 1,
      fontSize: 13,
      },
    previewMore: {
      fontSize: 12,
      paddingTop: 4,
    },
    fieldLabel: {
      fontSize: 12,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginBottom: 8,
    },
    subjectScroll: { marginBottom: 16 },
    subjectRow: { gap: 8, paddingVertical: 2 },
    subjectPill: {
      borderWidth: 1,
      borderRadius: 20,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    subjectPillText: {
      fontSize: 13,
      },
    errorText: {
      color: '#EF4444',
      fontSize: 13,
      marginBottom: 12,
    },
    successState: {
      alignItems: 'center',
      paddingVertical: 20,
    },
    successIcon: {
      width: 80,
      height: 80,
      borderRadius: 40,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    successTitle: {
      fontSize: 20,
      marginBottom: 8,
    },
    successBody: {
      fontSize: 14,
      textAlign: 'center',
      lineHeight: 21,
    },
    securityModalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
    },
    securityModalCard: {
      width: '100%',
      maxWidth: 360,
      borderRadius: 24,
      padding: 24,
      alignItems: 'center',
      borderWidth: 1,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.25,
      shadowRadius: 16,
      elevation: 12,
    },
    securityIconCircle: {
      width: 68,
      height: 68,
      borderRadius: 34,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    securityModalTitle: {
      fontSize: 18,
      fontWeight: '700',
      textAlign: 'center',
      marginBottom: 8,
    },
    securityDomainBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 20,
      borderWidth: 1,
      marginBottom: 14,
    },
    securityDomainText: {
      fontSize: 12,
      fontWeight: '500',
    },
    securityModalMessage: {
      fontSize: 13,
      lineHeight: 20,
      textAlign: 'center',
      marginBottom: 16,
    },
    securityTipBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      marginBottom: 20,
      width: '100%',
    },
    securityTipText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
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
      borderRadius: 14,
      paddingVertical: 13,
    },
    securityPrimaryBtnText: {
      color: '#fff',
      fontSize: 15,
      fontWeight: '600',
    },
    securitySecondaryBtn: {
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      paddingVertical: 11,
      borderWidth: 1,
    },
    securitySecondaryBtnText: {
      fontSize: 14,
      fontWeight: '500',
    },
  });
}
