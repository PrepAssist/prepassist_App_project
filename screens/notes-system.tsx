import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Share,
  Platform,
  RefreshControl,
  BackHandler,
  Linking,
  StatusBar,
  useColorScheme,
  Alert,
  Image,
  NativeModules,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Feather from 'react-native-vector-icons/Feather';
import LinearGradient from 'react-native-linear-gradient';
import Markdown from 'react-native-markdown-display';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';

import { useColors } from '@/hooks/useColors';
import cacheManager from '@/lib/cacheManager';
import {
  AdminNoteItem,
  NOTE_SUBJECTS,
  NoteSubject,
  fetchNotes,
  incrementNoteView,
  calculateReadTime,
  extractTableOfContents,
  normalizeNoteContent,
  TocItem,
} from '@/lib/notes-system';
import { generateNotePdf } from '@/lib/generate-pdf';
import * as RNFS from 'react-native-fs';
import notifee, { AndroidImportance } from '@notifee/react-native';

const Haptics = {
  impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'),
  selectionAsync: () => ReactNativeHapticFeedback.trigger('selection'),
  notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'),
};

export default function NotesSystemScreen() {
  const isDark = useColorScheme() === 'dark';
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  const [notes, setNotes] = useState<AdminNoteItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<NoteSubject>('All Subjects');

  // Reader Studio States
  const [activeNote, setActiveNote] = useState<AdminNoteItem | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [fontSizeMode, setFontSizeMode] = useState<'sm' | 'md' | 'lg'>('md');
  const [isHelpful, setIsHelpful] = useState<boolean | null>(null);
  const [isTocOpen, setIsTocOpen] = useState<boolean>(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);

  const articleScrollRef = useRef<ScrollView>(null);

  const CACHE_KEY = 'notes_system_published_v1';

  const loadNotes = useCallback(async (isPullToRefresh = false) => {
    if (!isPullToRefresh) {
      const cached = await cacheManager.get<AdminNoteItem[]>(CACHE_KEY);
      if (cached && cached.length > 0) {
        setNotes(cached);
        setIsLoading(false);
      }
    }

    try {
      const liveData = await fetchNotes(true);
      if (liveData && liveData.length >= 0) {
        setNotes(liveData);
        cacheManager.set(CACHE_KEY, liveData, 12 * 60 * 60 * 1000);
      }
    } catch (err) {
      console.warn('Notes system load failed:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  // Android Hardware Back Button Handling
  useEffect(() => {
    const onBackPress = () => {
      if (activeNote) {
        Haptics.impactAsync();
        setActiveNote(null);
        setIsFullscreen(false);
        setIsTocOpen(false);
        return true;
      }
      if (navigation.canGoBack()) {
        navigation.goBack();
        return true;
      }
      return false;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => backHandler.remove();
  }, [activeNote, navigation]);

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    Haptics.impactAsync();
    loadNotes(true);
  }, [loadNotes]);

  const handleOpenNote = (note: AdminNoteItem) => {
    Haptics.selectionAsync();
    setActiveNote(note);
    setIsHelpful(null);
    setIsTocOpen(false);
    incrementNoteView(note.id);
  };

  const handleCloseViewer = () => {
    Haptics.impactAsync();
    setActiveNote(null);
    setIsFullscreen(false);
    setIsTocOpen(false);
  };

  const handleCycleFontSize = () => {
    Haptics.selectionAsync();
    setFontSizeMode((prev) => (prev === 'sm' ? 'md' : prev === 'md' ? 'lg' : 'sm'));
  };

  const handleOpenOriginalPdf = async () => {
    if (!activeNote?.pdfUrl) {return;}
    Haptics.selectionAsync();
    try {
      const supported = await Linking.canOpenURL(activeNote.pdfUrl);
      if (supported) {
        await Linking.openURL(activeNote.pdfUrl);
      }
    } catch {
      // Non-fatal
    }
  };

  /**
   * Generates and opens the official PrepAssist Branded Study Note PDF
   * with authentic dual-tone header, emblem watermark, subject tags, synopsis,
   * takeaways, running footer, and continuous content flow matching the website template sheet.
   */
  const handleDownloadPdf = async () => {
    if (!activeNote || isDownloadingPdf) {return;}
    Haptics.impactAsync();
    setIsDownloadingPdf(true);

    try {
      const filePath = await generateNotePdf(activeNote);

      if (filePath) {
        Haptics.notificationAsync();
        const safeTitle = (activeNote.title || 'PrepAssist_Study_Note')
          .replace(/[^a-zA-Z0-9_\-]/g, '_')
          .replace(/_+/g, '_')
          .substring(0, 60);
        const fileName = `${safeTitle}_PrepAssist.pdf`;

        if (Platform.OS === 'android') {
          try {
            const channelId = await notifee.createChannel({
              id: 'downloads',
              name: 'Downloads',
              importance: AndroidImportance.HIGH,
            });
            await notifee.displayNotification({
              title: '📄 PDF Download Complete',
              body: `${activeNote.title} saved to Downloads folder.`,
              android: {
                channelId,
                smallIcon: 'ic_launcher',
                pressAction: { id: 'default' },
              },
            });
          } catch {
            // Non-fatal
          }

          Alert.alert(
            '✅ PDF Downloaded Successfully',
            `"${activeNote.title}" has been saved to your device's Downloads folder as:\n\n📁 ${fileName}\n\nYou can access it in your Files / Downloads app or open it now.`,
            [
              { text: 'Done', style: 'cancel' },
              {
                text: 'Open PDF',
                onPress: async () => {
                  try {
                    const { ShareIntentModule } = NativeModules;
                    if (ShareIntentModule?.openPdf) {
                      await ShareIntentModule.openPdf(filePath, activeNote.title);
                    } else {
                      const fileUri = filePath.startsWith('file://') ? filePath : `file://${filePath}`;
                      await Linking.openURL(fileUri);
                    }
                  } catch (openErr: any) {
                    Alert.alert('PDF Saved', `The file is saved in your Downloads folder (${fileName}). You can open it anytime from your Files app.`);
                  }
                },
              },
            ]
          );
        } else {
          Alert.alert(
            '📄 PDF Ready',
            `"${activeNote.title}" has been compiled as an Official PrepAssist PDF (${(activeNote.keyTakeaways?.length ?? 0) > 0 ? 'with Key Takeaways' : 'full notes'}).`,
            [
              { text: 'Done', style: 'cancel' },
              {
                text: 'Share / Save to Files',
                onPress: async () => {
                  try {
                    const fileUri = filePath.startsWith('file://') ? filePath : `file://${filePath}`;
                    await Share.share({
                      title: activeNote.title,
                      url: fileUri,
                    });
                  } catch {
                    // Non-fatal
                  }
                },
              },
            ]
          );
        }
      } else {
        Alert.alert('PDF Error', 'Could not generate the PDF. Please try again.');
      }
    } catch (err: any) {
      console.error('PDF generation error:', err);
      Alert.alert('PDF Error', `Failed to generate PDF: ${err?.message || 'Unknown error'}. Please try again.`);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleShareNote = async () => {
    if (!activeNote) {return;}
    Haptics.selectionAsync();
    try {
      await Share.share({
        title: activeNote.title,
        message: `📚 *${activeNote.title}* (${activeNote.subject})\n\nOfficial PrepAssist UPSC Study Note.\n\nRead on PrepAssist: https://prepassist.in/notes`,
      });
    } catch {
      // Non-fatal
    }
  };

  const handleHelpfulVote = (vote: boolean) => {
    Haptics.notificationAsync();
    setIsHelpful(vote);
  };

  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      const matchesSearch =
        !searchQuery ||
        n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        n.subject.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (n.description || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (n.badge || '').toLowerCase().includes(searchQuery.toLowerCase());

      const matchesSubject =
        selectedSubject === 'All Subjects' || n.subject === selectedSubject;

      return matchesSearch && matchesSubject;
    });
  }, [notes, searchQuery, selectedSubject]);

  const activeContent = activeNote?.content || '';
  const displayContent = useMemo(() => {
    return normalizeNoteContent(activeContent);
  }, [activeContent]);
  const tableOfContents: TocItem[] = useMemo(() => {
    if (!activeContent) {return [];}
    return extractTableOfContents(activeContent);
  }, [activeContent]);

  const effectiveTakeaways = activeNote?.keyTakeaways || [];
  const relatedNotes = useMemo(() => {
    if (!activeNote) {return [];}
    return notes.filter(n => n.id !== activeNote.id && n.subject === activeNote.subject).slice(0, 3);
  }, [notes, activeNote]);

  const fontScale = fontSizeMode === 'sm' ? 0.9 : fontSizeMode === 'lg' ? 1.12 : 1.0;

  const markdownRules = useMemo(
    () => ({
      image: (node: any) => {
        const { src, alt } = node.attributes || {};
        if (!src) {return null;}
        return (
          <Image
            key={node.key}
            source={{ uri: src }}
            accessible={Boolean(alt)}
            accessibilityLabel={alt || 'Study note diagram'}
            style={s.markdownImage}
            resizeMode="contain"
          />
        );
      },
    }),
    []
  );

  const markdownStyles = useMemo(() => ({
    body: {
      color: '#1E293B',
      fontSize: Math.round(15 * fontScale),
      lineHeight: Math.round(25 * fontScale),
      fontFamily: Platform.OS === 'ios' ? 'System' : 'Roboto',
    },
    heading1: {
      fontSize: Math.round(22 * fontScale),
      fontWeight: '900' as const,
      color: '#0F172A',
      marginTop: 20,
      marginBottom: 8,
      lineHeight: Math.round(28 * fontScale),
      borderBottomWidth: 1.5,
      borderBottomColor: '#E2E8F0',
      paddingBottom: 6,
    },
    heading2: {
      fontSize: Math.round(18 * fontScale),
      fontWeight: '800' as const,
      color: '#1E293B',
      marginTop: 16,
      marginBottom: 6,
      lineHeight: Math.round(24 * fontScale),
    },
    heading3: {
      fontSize: Math.round(16 * fontScale),
      fontWeight: '700' as const,
      color: '#334155',
      marginTop: 14,
      marginBottom: 4,
      lineHeight: Math.round(22 * fontScale),
    },
    strong: {
      fontWeight: '800' as const,
      color: '#0F172A',
    },
    em: {
      fontStyle: 'italic' as const,
      color: '#475569',
    },
    bullet_list: {
      marginBottom: 10,
    },
    ordered_list: {
      marginBottom: 10,
    },
    list_item: {
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      marginBottom: 6,
    },
    bullet_list_icon: {
      color: '#F59E0B',
      fontSize: 16,
      marginRight: 8,
      marginTop: 2,
    },
    blockquote: {
      borderLeftWidth: 3.5,
      borderLeftColor: '#F59E0B',
      backgroundColor: '#FFFBEB',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 6,
      marginVertical: 10,
    },
    code_inline: {
      backgroundColor: '#F1F5F9',
      color: '#B45309',
      borderRadius: 4,
      paddingHorizontal: 6,
      paddingVertical: 2,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 13,
      fontWeight: '600' as const,
    },
    fence: {
      backgroundColor: '#0F172A',
      color: '#F8FAFC',
      borderRadius: 10,
      padding: 12,
      marginVertical: 10,
    },
    code_block: {
      color: '#F8FAFC',
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 13,
    },
    table: {
      borderWidth: 1,
      borderColor: '#E2E8F0',
      borderRadius: 8,
      marginVertical: 12,
    },
    th: {
      backgroundColor: '#F8FAFC',
      fontWeight: '800' as const,
      padding: 8,
      color: '#0F172A',
    },
    td: {
      padding: 8,
      borderTopWidth: 1,
      borderTopColor: '#E2E8F0',
      color: '#334155',
    },
    paragraph: {
      marginBottom: 12,
    },
    hr: {
      backgroundColor: '#E2E8F0',
      height: 1,
      marginVertical: 16,
    },
    link: {
      color: '#0066FF',
      textDecorationLine: 'underline' as const,
      fontWeight: '600' as const,
    },
  }), [fontScale]);

  return (
    <SafeAreaView
      style={[
        s.root,
        { backgroundColor: isFullscreen ? '#FAF7F0' : colors.background },
      ]}
      edges={['top']}
    >
      <StatusBar
        barStyle={isFullscreen ? 'dark-content' : (isDark ? 'light-content' : 'dark-content')}
        backgroundColor={isFullscreen ? '#FAF7F0' : colors.background}
      />
      {/* ========================================================================= */}
      {/* VIEW 1: INTERACTIVE ARTICLE STUDIO (STUDENT READER)                      */}
      {/* ========================================================================= */}
      {activeNote ? (
        <View style={[s.readerRoot, isFullscreen && s.fullscreenReader]}>
          {/* Top Sticky Reader Action Bar */}
          <View style={[s.readerTopBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleCloseViewer}
              style={[s.readerBackBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
            >
              <Feather name="arrow-left" size={16} color="#D97706" />
              <Text style={[s.readerBackBtnText, { color: colors.foreground }]}>Catalogue</Text>
            </TouchableOpacity>

            <View style={s.readerSubjectBadge}>
              <Text style={s.readerSubjectBadgeText} numberOfLines={1}>
                {activeNote.subject}
              </Text>
            </View>

            <View style={s.readerRightActions}>
              {/* Direct Download Official PDF Button */}
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={handleDownloadPdf}
                disabled={isDownloadingPdf}
                style={s.downloadPdfBtn}
                accessibilityLabel="Download official PrepAssist PDF document"
              >
                {isDownloadingPdf ? (
                  <ActivityIndicator size="small" color="#0F172A" />
                ) : (
                  <>
                    <Feather name="download" size={12} color="#0F172A" />
                    <Text style={s.downloadPdfBtnText}>Download PDF</Text>
                  </>
                )}
              </TouchableOpacity>

              {/* Font Size Toggle */}
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={handleCycleFontSize}
                style={[s.readerIconBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
                accessibilityLabel="Toggle text size"
              >
                <Text style={[s.fontSizeBtnText, { color: colors.foreground }]}>
                  {fontSizeMode === 'sm' ? 'A-' : fontSizeMode === 'lg' ? 'A+' : 'A'}
                </Text>
              </TouchableOpacity>

              {tableOfContents.length > 0 && (
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setIsTocOpen(!isTocOpen);
                  }}
                  style={[s.readerIconBtn, isTocOpen && s.readerIconBtnActive, { backgroundColor: colors.background, borderColor: colors.border }]}
                  accessibilityLabel="Table of Contents"
                >
                  <Feather name="list" size={15} color={isTocOpen ? '#D97706' : colors.foreground} />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={handleShareNote}
                style={[s.readerIconBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
                accessibilityLabel="Share note"
              >
                <Feather name="share-2" size={15} color={colors.foreground} />
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  Haptics.impactAsync();
                  setIsFullscreen(!isFullscreen);
                }}
                style={[s.readerIconBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
                accessibilityLabel="Fullscreen focus mode"
              >
                <Feather name={isFullscreen ? 'minimize-2' : 'maximize-2'} size={15} color={colors.foreground} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Interactive TOC Drawer (if open) */}
          {isTocOpen && tableOfContents.length > 0 && (
            <View style={[s.tocDrawer, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={s.tocHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Feather name="hash" size={14} color="#D97706" />
                  <Text style={s.tocTitle}>TABLE OF CONTENTS</Text>
                </View>
                <TouchableOpacity onPress={() => setIsTocOpen(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <Feather name="x" size={16} color={colors.mutedForeground} />
                </TouchableOpacity>
              </View>
              <ScrollView style={s.tocScroll} showsVerticalScrollIndicator={false}>
                {tableOfContents.map((item, idx) => (
                  <TouchableOpacity
                    key={item.id || idx}
                    activeOpacity={0.7}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setIsTocOpen(false);
                      if (idx === 0) {
                        articleScrollRef.current?.scrollTo({ y: 0, animated: true });
                      }
                    }}
                    style={[
                      s.tocItem,
                      item.level === 2 && s.tocItemLevel2,
                      item.level >= 3 && s.tocItemLevel3,
                    ]}
                  >
                    <Text
                      style={[
                        s.tocItemText,
                        item.level === 1 ? s.tocItemTextL1 : s.tocItemTextL2,
                        { color: item.level === 1 ? colors.foreground : colors.mutedForeground },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Main Article Document Body */}
          <ScrollView
            ref={articleScrollRef}
            style={s.articleScroll}
            contentContainerStyle={[s.articleScrollContent, { paddingBottom: insets.bottom + 60 }]}
            showsVerticalScrollIndicator={false}
          >
            {/* Sheet Card Body */}
            <View style={s.articleSheetCard}>
              {/* Dual-Tone Publication Header Banner — Amber/Orange Left ╲ Cobalt Blue Right */}
              <View style={s.sheetPublicationBanner}>
                {/* Layer 1: Cobalt Blue fills the FULL banner background */}
                <LinearGradient
                  colors={['#0055FF', '#0066FF', '#0088FF']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={StyleSheet.absoluteFillObject}
                />

                {/* Layer 2: Amber/Orange covers the LEFT ~55% absolutely */}
                <LinearGradient
                  colors={['#FF7700', '#FF9900', '#FFAA00']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.bannerAmberWing}
                />

                {/* Layer 3: Diagonal wedge */}
                <View style={s.bannerDiagonalWedge} />

                {/* Layer 4: Content row — full width above all layers */}
                <View style={s.bannerContentRow}>
                  <View style={s.bannerLeftContent}>
                    {/* Actual PrepAssist app logo in white emblem box (matches website) */}
                    <View style={s.bannerEmblemBox}>
                      <Image
                        source={require('../assets/images/app-icon.png')}
                        style={s.bannerLogoImage}
                        resizeMode="contain"
                      />
                    </View>
                    <View>
                      <Text style={s.bannerBrandTitle}>PrepAssist</Text>
                      <Text style={s.bannerBrandTagline}>AI MENTOR FOR YOUR PREPARATION</Text>
                    </View>
                  </View>
                  {/* Right side intentionally empty — badge removed per design */}
                </View>
              </View>

              {/* Header Meta Content */}
              <View style={s.sheetHeader}>
                <View style={s.sheetBadgeRow}>
                  <View style={s.sheetSubjectRow}>
                    <Text style={s.sheetSubjectText} numberOfLines={1}>{activeNote.subject}</Text>
                    <Text style={s.sheetDivider}>•</Text>
                    <Text style={s.sheetStandardText}>UPSC STANDARD</Text>
                  </View>
                  <Text style={s.sheetReadTimeText}>
                    ⏱ {activeNote.readTimeMinutes || calculateReadTime(activeContent)} min read
                  </Text>
                </View>

                <Text style={s.sheetTitle}>{activeNote.title}</Text>

                <View style={s.sheetMetaInfoRow}>
                  <Text style={s.sheetMetaDate}>
                    Published {new Date(activeNote.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </Text>
                  <Text style={s.sheetMetaSubject}>· Verified Faculty Compendium</Text>
                </View>

                {activeNote.description ? (
                  <View style={s.sheetDescriptionBox}>
                    <View style={s.sheetDescriptionTitleRow}>
                      <Feather name="bookmark" size={13} color="#D97706" />
                      <Text style={s.sheetDescriptionHeading}>EXECUTIVE SYNOPSIS & SYLLABUS LINKAGE</Text>
                    </View>
                    <Text style={s.sheetDescriptionText}>{activeNote.description}</Text>
                  </View>
                ) : null}
              </View>

              {/* Key Takeaways Callout (if present) */}
              {effectiveTakeaways.length > 0 && (
                <View style={s.takeawaysCard}>
                  <View style={s.takeawaysHeader}>
                    <Feather name="zap" size={14} color="#D97706" />
                    <Text style={s.takeawaysTitle}>HIGH-YIELD KEY TAKEAWAYS (UPSC FOCUS)</Text>
                  </View>
                  <View style={s.takeawaysList}>
                    {effectiveTakeaways.map((item, idx) => (
                      <View key={idx} style={s.takeawayRow}>
                        <View style={s.takeawayNumberBadge}>
                          <Text style={s.takeawayNumberText}>{idx + 1}</Text>
                        </View>
                        <Text style={s.takeawayText}>{item}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Rich Markdown Article Content */}
              <View style={s.markdownContainer}>
                <Markdown
                  rules={markdownRules}
                  style={markdownStyles}
                  onLinkPress={(url) => {
                    Linking.openURL(url).catch(() => {});
                    return false;
                  }}
                >
                  {displayContent || 'No study note content available.'}
                </Markdown>
              </View>

              {/* Official Sheet Footer */}
              <View style={s.sheetFooter}>
                <View style={s.sheetFooterTopRow}>
                  <View style={s.sheetFooterLeft}>
                    <View style={s.sheetFooterLogoBox}>
                      <Feather name="book-open" size={11} color="#0055FF" />
                    </View>
                    <View>
                      <Text style={s.sheetFooterTitle}>PrepAssist Intelligence Systems</Text>
                      <Text style={s.sheetFooterSubtitle}>Academic Research & Civil Services Directorate</Text>
                    </View>
                  </View>
                  <View style={s.sheetFooterPagePill}>
                    <Text style={s.sheetFooterPageText}>OFFICIAL COMPENDIUM</Text>
                  </View>
                  <View style={s.sheetFooterRight}>
                    <Text style={s.sheetFooterLink}>www.prepassist.in</Text>
                    <Text style={s.sheetFooterVerified}>Verified Digital Edition</Text>
                  </View>
                </View>
                {/* Dual Tone Bottom Hairline */}
                <LinearGradient
                  colors={['#FF7700', '#FF9900', '#0066FF', '#0088FF']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.footerHairline}
                />
              </View>

              {/* Document Specs Summary Box */}
              <View style={s.specsCard}>
                <View style={s.specsHeader}>
                  <Feather name="file-text" size={14} color="#4338CA" />
                  <Text style={s.specsTitle}>DOCUMENT SPECIFICATIONS</Text>
                </View>
                <View style={s.specsRow}>
                  <Text style={s.specsLabel}>Format</Text>
                  <Text style={s.specsValue}>Official PrepAssist Study Article</Text>
                </View>
                <View style={s.specsRow}>
                  <Text style={s.specsLabel}>Subject Module</Text>
                  <Text style={[s.specsValue, { color: '#B45309', fontWeight: '800' }]}>{activeNote.subject}</Text>
                </View>
                <View style={s.specsRow}>
                  <Text style={s.specsLabel}>Reading Length</Text>
                  <Text style={s.specsValue}>{activeNote.readTimeMinutes || calculateReadTime(activeContent)} Minutes</Text>
                </View>
                <View style={s.specsRow}>
                  <Text style={s.specsLabel}>Published Status</Text>
                  <Text style={[s.specsValue, { color: '#16A34A', fontWeight: '800' }]}>Verified UPSC Faculty Index</Text>
                </View>
                {activeNote.pdfUrl ? (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={handleOpenOriginalPdf}
                    style={[s.specsRow, { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 6, marginTop: 4 }]}
                  >
                    <Text style={s.specsLabel}>Original Source PDF</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Text style={[s.specsValue, { color: '#D97706', fontWeight: '800', maxWidth: 160 }]} numberOfLines={1}>
                        {activeNote.fileName || 'View PDF'}
                      </Text>
                      <Feather name="external-link" size={12} color="#D97706" />
                    </View>
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* Helpful Feedback Block */}
              <View style={s.helpfulBox}>
                <Text style={s.helpfulPrompt}>Was this study note helpful for your revision?</Text>
                <View style={s.helpfulBtnRow}>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => handleHelpfulVote(true)}
                    style={[s.helpfulBtn, isHelpful === true && s.helpfulBtnActive]}
                  >
                    <Feather name="thumbs-up" size={14} color={isHelpful === true ? '#FFFFFF' : '#D97706'} />
                    <Text style={[s.helpfulBtnText, isHelpful === true && s.helpfulBtnTextActive]}>Yes, Helpful</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => handleHelpfulVote(false)}
                    style={[s.helpfulBtn, isHelpful === false && s.helpfulBtnActiveWrong]}
                  >
                    <Feather name="thumbs-down" size={14} color={isHelpful === false ? '#FFFFFF' : '#64748B'} />
                    <Text style={[s.helpfulBtnText, isHelpful === false && s.helpfulBtnTextActive]}>Needs Details</Text>
                  </TouchableOpacity>
                </View>
                {isHelpful !== null && (
                  <Text style={s.helpfulThanks}>Thank you for your feedback!</Text>
                )}
              </View>

              {/* Related Notes in Same Subject */}
              {relatedNotes.length > 0 && (
                <View style={s.relatedSection}>
                  <View style={s.relatedHeader}>
                    <Feather name="layers" size={14} color="#059669" />
                    <Text style={s.relatedTitle}>MORE IN {activeNote.subject.toUpperCase()}</Text>
                  </View>
                  <View style={s.relatedList}>
                    {relatedNotes.map((relNote) => (
                      <TouchableOpacity
                        key={relNote.id}
                        activeOpacity={0.75}
                        onPress={() => handleOpenNote(relNote)}
                        style={s.relatedCard}
                      >
                        <Text style={s.relatedCardTitle} numberOfLines={2}>{relNote.title}</Text>
                        <Text style={s.relatedCardMeta}>
                          {relNote.readTimeMinutes || calculateReadTime(relNote.content)} min read · Tap to read
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
            </View>
          </ScrollView>
        </View>
      ) : (
        /* ========================================================================= */
        /* VIEW 2: MAIN CATALOGUE GRID VIEW                                         */
        /* ========================================================================= */
        <View style={s.catalogueContainer}>
          {/* Top Sticky Catalogue Action Bar */}
          <View style={[s.catalogueTopBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                Haptics.impactAsync();
                navigation.goBack();
              }}
              style={[s.catalogueBackBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
              accessibilityLabel="Go Back"
            >
              <Feather name="arrow-left" size={16} color={colors.foreground} />
            </TouchableOpacity>

            <View style={s.catalogueTitleWrap}>
              <Text style={[s.catalogueHeaderTitle, { color: colors.foreground }]}>Notes System</Text>
              <Text style={[s.catalogueHeaderSubtitle, { color: colors.mutedForeground }]}>Official UPSC Compendiums</Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={onRefresh}
              style={[s.catalogueIconBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
              accessibilityLabel="Refresh Notes"
            >
              <Feather name="refresh-cw" size={15} color={colors.foreground} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={s.catalogueScroll}
            contentContainerStyle={[s.catalogueScrollContent, { paddingBottom: insets.bottom + 80 }]}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={onRefresh}
                tintColor="#D97706"
                colors={['#D97706']}
              />
            }
          >
            {/* Header Hero Banner */}
            <LinearGradient
              colors={['#FFFFFF', '#FDF8F0', '#F7EFE1']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[s.heroBanner, { borderColor: '#E5DCCE' }]}
            >
              <View style={s.heroTopRow}>
                <View style={s.heroIconCircle}>
                  <Feather name="book" size={20} color="#D97706" />
                </View>
                <View style={s.heroBadge}>
                  <Text style={s.heroBadgeText}>OFFICIAL FACULTY COMPENDIUMS</Text>
                </View>
              </View>
              <Text style={s.heroTitle}>Official Notes System</Text>
              <Text style={s.heroSubtitle}>
                Verified subject compendiums, high-yield synopses, and foundational standard book extractions presented as interactive study articles.
              </Text>
            </LinearGradient>

          {/* Search & Filter Controls */}
          <View style={[s.filterBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {/* Search Bar */}
            <View style={[s.searchBar, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Feather name="search" size={16} color={colors.mutedForeground} />
              <TextInput
                style={[s.searchInput, { color: colors.foreground }]}
                placeholder="Search by topic, keyword, or chapter..."
                placeholderTextColor={colors.mutedForeground}
                value={searchQuery}
                onChangeText={setSearchQuery}
                returnKeyType="search"
              />
              {searchQuery ? (
                <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Feather name="x-circle" size={16} color={colors.mutedForeground} />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Subject Filter Carousel */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.subjectPillsRow}
            >
              {NOTE_SUBJECTS.map((sub) => {
                const isSelected = selectedSubject === sub;
                return (
                  <TouchableOpacity
                    key={sub}
                    activeOpacity={0.75}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSelectedSubject(sub);
                    }}
                    style={[
                      s.subjectPill,
                      isSelected ? s.subjectPillActive : { backgroundColor: colors.background, borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={[
                        s.subjectPillText,
                        isSelected ? s.subjectPillTextActive : { color: colors.mutedForeground },
                      ]}
                    >
                      {sub}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Count Indicator */}
            <View style={s.resultsMetaRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Feather name="bookmark" size={12} color="#D97706" />
                <Text style={[s.resultsMetaText, { color: colors.mutedForeground }]}>
                  {filteredNotes.length} Article{filteredNotes.length === 1 ? '' : 's'} Available
                </Text>
              </View>
              {selectedSubject !== 'All Subjects' && (
                <TouchableOpacity onPress={() => setSelectedSubject('All Subjects')}>
                  <Text style={s.clearFilterText}>Reset Filter</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Notes Grid */}
          {isLoading ? (
            <View style={[s.loadingCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <ActivityIndicator size="large" color="#D97706" />
              <Text style={[s.loadingText, { color: colors.mutedForeground }]}>
                Loading Verified Study Articles...
              </Text>
            </View>
          ) : filteredNotes.length === 0 ? (
            <View style={[s.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={s.emptyIconCircle}>
                <Feather name="book-open" size={28} color="#D97706" />
              </View>
              <Text style={[s.emptyTitle, { color: colors.foreground }]}>No Notes Found</Text>
              <Text style={[s.emptySubtitle, { color: colors.mutedForeground }]}>
                {notes.length === 0
                  ? 'Official notes are currently being indexed by the faculty. Please check back shortly.'
                  : "Try selecting 'All Subjects' or clearing your search query."}
              </Text>
              {(searchQuery || selectedSubject !== 'All Subjects') && (
                <TouchableOpacity
                  style={s.emptyResetBtn}
                  onPress={() => {
                    setSearchQuery('');
                    setSelectedSubject('All Subjects');
                  }}
                >
                  <Text style={s.emptyResetBtnText}>View All Notes</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={s.notesList}>
              {filteredNotes.map((note) => (
                <TouchableOpacity
                  key={note.id}
                  activeOpacity={0.8}
                  onPress={() => handleOpenNote(note)}
                  style={[s.noteCard, { backgroundColor: colors.card, borderColor: '#E5DCCE' }]}
                >
                  {/* Card Header: Subject & Badge */}
                  <View style={s.cardTopRow}>
                    <View style={s.cardSubjectPill}>
                      <Feather name="book-open" size={11} color="#D97706" />
                      <Text style={s.cardSubjectText} numberOfLines={1}>
                        {note.subject}
                      </Text>
                    </View>
                    {note.badge && (
                      <View style={s.cardBadgePill}>
                        <Text style={s.cardBadgeText} numberOfLines={1}>{note.badge}</Text>
                      </View>
                    )}
                  </View>

                  {/* Title & Description */}
                  <Text style={[s.cardTitle, { color: colors.foreground }]} numberOfLines={2}>
                    {note.title}
                  </Text>
                  {note.description ? (
                    <Text style={[s.cardDesc, { color: colors.mutedForeground }]} numberOfLines={2}>
                      {note.description}
                    </Text>
                  ) : null}

                  {/* Card Footer */}
                  <View style={s.cardFooterRow}>
                    <Text style={[s.cardReadTime, { color: colors.mutedForeground }]}>
                      ⏱ {note.readTimeMinutes || calculateReadTime(note.content)} min read
                    </Text>
                    <View style={s.cardReadBtn}>
                      <Text style={s.cardReadBtnText}>Read Note</Text>
                      <Feather name="chevron-right" size={13} color="#FFFFFF" />
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
          </ScrollView>
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
  },
  // Catalogue Styles
  catalogueContainer: {
    flex: 1,
  },
  catalogueTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  catalogueBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catalogueTitleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  catalogueHeaderTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  catalogueHeaderSubtitle: {
    fontSize: 11,
    fontWeight: '600',
  },
  catalogueIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catalogueScroll: {
    flex: 1,
  },
  catalogueScrollContent: {
    padding: 16,
    gap: 16,
  },
  heroBanner: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  heroBadgeText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#92400E',
    letterSpacing: 0.5,
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: '#475569',
    fontWeight: '500',
  },
  filterBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    paddingVertical: 0,
  },
  subjectPillsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  subjectPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  subjectPillActive: {
    backgroundColor: '#F59E0B',
    borderColor: '#D97706',
  },
  subjectPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  subjectPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  resultsMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  resultsMetaText: {
    fontSize: 11,
    fontWeight: '700',
  },
  clearFilterText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D97706',
  },
  loadingCard: {
    padding: 40,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  emptyCard: {
    padding: 36,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 10,
  },
  emptyIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  emptySubtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
    maxWidth: 280,
  },
  emptyResetBtn: {
    marginTop: 8,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  emptyResetBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  notesList: {
    gap: 14,
  },
  noteCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 16,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardSubjectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    maxWidth: '65%',
  },
  cardSubjectText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#92400E',
    textTransform: 'uppercase',
  },
  cardBadgePill: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    maxWidth: '35%',
  },
  cardBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#4338CA',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 22,
  },
  cardDesc: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  cardReadTime: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardReadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#D97706',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  cardReadBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },

  // Reader Studio Styles
  readerRoot: {
    flex: 1,
  },
  fullscreenReader: {
    backgroundColor: '#FAF7F0',
  },
  readerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  readerBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  readerBackBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  readerSubjectBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    maxWidth: 130,
  },
  readerSubjectBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#92400E',
    textTransform: 'uppercase',
  },
  readerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  readerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readerIconBtnActive: {
    borderColor: '#D97706',
    backgroundColor: '#FEF3C7',
  },
  fontSizeBtnText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  tocDrawer: {
    borderBottomWidth: 1,
    maxHeight: 200,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  tocHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 6,
  },
  tocTitle: {
    fontSize: 10,
    fontWeight: '900',
    color: '#92400E',
    letterSpacing: 0.8,
  },
  tocScroll: {
    maxHeight: 140,
  },
  tocItem: {
    paddingVertical: 4,
  },
  tocItemLevel2: {
    paddingLeft: 12,
  },
  tocItemLevel3: {
    paddingLeft: 24,
  },
  tocItemText: {
    fontSize: 12,
  },
  tocItemTextL1: {
    fontWeight: '800',
  },
  tocItemTextL2: {
    fontWeight: '600',
  },
  articleScroll: {
    flex: 1,
  },
  articleScrollContent: {
    padding: 14,
  },
  articleSheetCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5DCCE',
    padding: 18,
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  sheetHeader: {
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 14,
  },
  sheetBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  sheetBadgePillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#92400E',
  },
  sheetReadTimeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  sheetTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
    lineHeight: 28,
  },
  sheetMetaInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sheetMetaDate: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  sheetMetaSubject: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D97706',
  },
  sheetDescriptionBox: {
    backgroundColor: '#FAF7F0',
    borderRadius: 8,
    padding: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#D97706',
  },
  sheetDescriptionText: {
    fontSize: 13,
    lineHeight: 19,
    color: '#334155',
    fontWeight: '500',
  },
  takeawaysCard: {
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: 14,
    gap: 10,
  },
  takeawaysHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  takeawaysTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: '#92400E',
    letterSpacing: 0.8,
  },
  downloadPdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    shadowColor: '#D97706',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  downloadPdfBtnText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#0F172A',
  },
  sheetPublicationBanner: {
    borderRadius: 10,
    overflow: 'hidden',
    marginBottom: 4,
    height: 52,
  },
  // Amber/Orange wing: absolutely covers the LEFT 55% of the banner
  bannerAmberWing: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '55%',
  },
  // Diagonal wedge using RN border triangle trick:
  // borderTopColor=amber + borderRightColor=transparent creates an amber triangle
  // that tapers from full width at top to zero at bottom — simulating the clip-path diagonal
  bannerDiagonalWedge: {
    position: 'absolute',
    left: '55%',
    top: 0,
    width: 0,
    height: 0,
    borderTopWidth: 52,
    borderRightWidth: 18,
    borderTopColor: '#FFAA00', // amber — fills the top-left triangle
    borderRightColor: 'transparent', // blue shows through bottom-right
  },
  // Content row: spans full banner, above all background layers
  bannerContentRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    zIndex: 10,
  },
  bannerLeftContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bannerEmblemBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  // The actual PrepAssist logo image inside the white emblem box
  bannerLogoImage: {
    width: 22,
    height: 22,
  },
  bannerBrandTitle: {
    fontSize: 14.5,
    fontWeight: '900',
    color: '#0F172A', // dark slate — matches website (text-slate-950)
    letterSpacing: -0.3,
  },
  bannerBrandTagline: {
    fontSize: 7,
    fontWeight: '800',
    color: '#1E293B', // dark — matches website (text-slate-900/85)
    letterSpacing: 1.0,
    textTransform: 'uppercase',
    marginTop: 1,
  },
  sheetSubjectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '70%',
  },
  sheetSubjectText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#D97706',
    textTransform: 'uppercase',
  },
  sheetDivider: {
    fontSize: 10,
    color: '#94A3B8',
  },
  sheetStandardText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#0055FF',
    letterSpacing: 0.3,
  },
  sheetDescriptionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  sheetDescriptionHeading: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#9A3412',
    letterSpacing: 0.5,
  },
  takeawayNumberBadge: {
    width: 18,
    height: 18,
    borderRadius: 5,
    backgroundColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  takeawayNumberText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  takeawaysList: {
    gap: 8,
  },
  takeawayRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  takeawayText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: '#78350F',
  },
  sheetFooter: {
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    overflow: 'hidden',
    marginTop: 8,
  },
  sheetFooterTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    gap: 8,
  },
  sheetFooterLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  sheetFooterLogoBox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetFooterTitle: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#0F172A',
  },
  sheetFooterSubtitle: {
    fontSize: 7.5,
    fontWeight: '600',
    color: '#64748B',
  },
  sheetFooterPagePill: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  sheetFooterPageText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#475569',
  },
  sheetFooterRight: {
    alignItems: 'flex-end',
  },
  sheetFooterLink: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#0066FF',
  },
  sheetFooterVerified: {
    fontSize: 7.5,
    fontWeight: '600',
    color: '#64748B',
  },
  footerHairline: {
    height: 3,
    width: '100%',
  },
  markdownContainer: {
    minHeight: 100,
  },
  specsCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    gap: 8,
  },
  specsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 6,
    marginBottom: 2,
  },
  specsTitle: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#4338CA',
    letterSpacing: 0.8,
  },
  specsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  specsLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  specsValue: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  helpfulBox: {
    backgroundColor: '#FAF7F0',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5DCCE',
    padding: 16,
    alignItems: 'center',
    gap: 10,
  },
  helpfulPrompt: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  helpfulBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  helpfulBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5DCCE',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  helpfulBtnActive: {
    backgroundColor: '#D97706',
    borderColor: '#B45309',
  },
  helpfulBtnActiveWrong: {
    backgroundColor: '#64748B',
    borderColor: '#475569',
  },
  helpfulBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  helpfulBtnTextActive: {
    color: '#FFFFFF',
  },
  helpfulThanks: {
    fontSize: 11,
    fontWeight: '700',
    color: '#16A34A',
  },
  relatedSection: {
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 14,
  },
  relatedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  relatedTitle: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#059669',
    letterSpacing: 0.8,
  },
  relatedList: {
    gap: 8,
  },
  relatedCard: {
    backgroundColor: '#FAF7F0',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5DCCE',
    padding: 12,
    gap: 4,
  },
  relatedCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  relatedCardMeta: {
    fontSize: 11,
    fontWeight: '500',
    color: '#64748B',
  },
  markdownImage: {
    width: '100%',
    height: 220,
    borderRadius: 8,
    marginVertical: 12,
    backgroundColor: '#F1F5F9',
  },
});
