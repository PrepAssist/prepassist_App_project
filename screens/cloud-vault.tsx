import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'), notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'), selectionAsync: () => ReactNativeHapticFeedback.trigger('selection') };
import React, { useEffect, useState } from 'react';
import LinearGradient from 'react-native-linear-gradient';
import { BlurView } from '@react-native-community/blur';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  Platform,
  Pressable,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as FileSystem from 'react-native-fs';
import { Share } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import Markdown from 'react-native-markdown-display';
import { getMarkdownContent, formatNoteTitle } from '@/lib/normalize-content';
import { useSafeAreaInsets } from 'react-native-safe-area-context';


import { useAuth } from '@/contexts/AuthContext';
import { useApp } from '@/contexts/AppContext';
import { useColors } from '@/hooks/useColors';
import { useNavigation } from '@react-navigation/native';
import {
  CloudNote,
  deleteCloudNote,
  subscribeCloudNotes,
  formatBytes,
  getCloudNoteWeight,
} from '@/lib/cloud_notes';
import { calculateStorageLimit } from '@/lib/credits';
import { onSnapshot, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';


function ExtractionProgress({ jobId, colors }: { jobId: string, colors: ReturnType<typeof useColors> }) {
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('Initializing...');

  useEffect(() => {
    if (!jobId) {return;}
    const unsubscribe = onSnapshot(doc(db, 'extraction_jobs', jobId), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.progress !== undefined) {setProgress(data.progress);}
        if (data.status) {setStatus(data.status);}
      }
    });
    return () => unsubscribe();
  }, [jobId]);

  return (
    <View style={{
      marginTop: 12,
      backgroundColor: 'rgba(255, 255, 255, 0.80)',
      padding: 14,
      borderRadius: 14,
      borderWidth: 1.2,
      borderColor: 'rgba(186, 230, 253, 0.85)',
      shadowColor: '#0284C7',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 10,
    }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ActivityIndicator size="small" color="#0284C7" />
          <Text style={{ fontSize: 11, fontWeight: '700', color: '#0284C7', textTransform: 'uppercase', letterSpacing: 0.5 }}>{status}</Text>
        </View>
        <Text style={{ fontSize: 11, fontWeight: '800', color: '#0F172A' }}>{progress}%</Text>
      </View>
      <View style={{ width: '100%', height: 6, backgroundColor: 'rgba(186, 230, 253, 0.45)', borderRadius: 3, overflow: 'hidden' }}>
        <View style={{ width: `${progress}%`, height: '100%', backgroundColor: '#0284C7', borderRadius: 3 }} />
      </View>
    </View>
  );
}

// formatNoteTitle imported from @/lib/normalize-content


const FONTS = {
  heading: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  title: Platform.select({
    ios: 'System',
    android: 'sans-serif-medium',
    default: 'System',
  }),
  ui: Platform.OS === 'ios' ? 'System' : 'sans-serif',
};

const vaultMdStyles = {
  body: {
    color: '#334155',
    fontSize: 15.5,
    lineHeight: 25,
    fontFamily: FONTS.ui,
    letterSpacing: -0.1,
  },
  heading1: {
    fontSize: 22,
    fontFamily: FONTS.heading,
    fontWeight: '800' as const,
    color: '#0F172A',
    marginTop: 20,
    marginBottom: 8,
    letterSpacing: -0.4,
  },
  heading2: {
    fontSize: 18,
    fontFamily: FONTS.heading,
    fontWeight: '700' as const,
    color: '#0F172A',
    marginTop: 16,
    marginBottom: 6,
    letterSpacing: -0.3,
  },
  heading3: {
    fontSize: 16,
    fontFamily: FONTS.heading,
    fontWeight: '700' as const,
    color: '#0F172A',
    marginTop: 12,
    marginBottom: 4,
  },
  strong: {
    fontFamily: FONTS.heading,
    color: '#0F172A',
    fontWeight: '700' as const,
  },
  em: {
    fontStyle: 'italic' as const,
    color: '#475569',
  },
  bullet_list: {
    marginTop: 4,
    marginBottom: 12,
  },
  ordered_list: {
    marginTop: 4,
    marginBottom: 12,
  },
  bullet_list_item: {
    marginBottom: 6,
  },
  ordered_list_item: {
    marginBottom: 6,
  },
  list_item: {
    flexDirection: 'row' as const,
    alignItems: 'flex-start' as const,
    marginBottom: 6,
  },
  bullet_list_icon: {
    color: '#0284C7',
    fontSize: 16,
    marginRight: 8,
    marginTop: 1,
    lineHeight: 24,
  },
  code_inline: {
    backgroundColor: 'rgba(2, 132, 199, 0.08)',
    color: '#0284C7',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    fontWeight: '600' as const,
  },
  fence: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 14,
    marginVertical: 10,
  },
  code_block: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 14,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    color: '#F8FAFC',
  },
  blockquote: {
    borderLeftWidth: 3.5,
    borderLeftColor: '#0284C7',
    backgroundColor: 'rgba(240, 249, 255, 0.65)',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginVertical: 10,
    color: '#0F172A',
  },
  hr: {
    backgroundColor: 'rgba(186, 230, 253, 0.60)',
    height: 1,
    marginVertical: 16,
  },
  link: { color: '#0284C7', textDecorationLine: 'underline' as const },
  table: { borderWidth: 1, borderColor: 'rgba(186, 230, 253, 0.60)', borderRadius: 8 },
  th: {
    backgroundColor: 'rgba(240, 249, 255, 0.70)',
    fontFamily: FONTS.heading,
    fontWeight: '700' as const,
    padding: 8,
  },
  td: { padding: 8, borderTopWidth: 1, borderTopColor: 'rgba(186, 230, 253, 0.60)' },
};

export default function CloudVaultManager() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { user, profile } = useAuth();
  const { dataVolumeBytes } = useApp();
  const colors = useColors();

  const [notes, setNotes] = useState<CloudNote[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'size'>('date');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'raw' | 'tracker'>('all');
  const [selectedNote, setSelectedNote] = useState<CloudNote | null>(null);
  const [copied, setCopied] = useState(false);

  const userStorageLimit = calculateStorageLimit(profile);

  useEffect(() => {
    if (!user?.uid) {
      setIsLoading(false);
      return;
    }
    const unsubscribe = subscribeCloudNotes(user.uid, (data) => {
      setNotes(data);
      setIsLoading(false);
    });
    return () => {
      unsubscribe();
    };
  }, [user]);

  const getWeight = (n: CloudNote) => getCloudNoteWeight(n);

  const handleDeleteNode = (note: CloudNote) => {
    Alert.alert(
      'Purge Document?',
      'Are you absolutely sure you want to permanently purge this document from your Cloud Database? This is non-reversible.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Purge',
          style: 'destructive',
          onPress: async () => {
            setIsDeleting(note.id || 'processing');
            const freedSpace = getWeight(note);
            try {
              await deleteCloudNote(note);
              setNotes((prev) => prev.filter((n) => n.id !== note.id));
              if (Platform.OS !== 'web') {
                Haptics.notificationAsync();
              }
              if (freedSpace > 0) {
                Alert.alert('Success!', `You have freed ${formatBytes(freedSpace)} of Cloud Space.`);
              } else {
                Alert.alert('Success', 'Node purged successfully.');
              }
            } catch (e: any) {
              Alert.alert('Failed to securely purge data', e.message);
            }
            setIsDeleting(null);
          },
        },
      ]
    );
  };


  const handleDownloadNode = async (note: CloudNote) => {
    try {
      if (note.fileUrl && note.type === 'file') {
        // Physical blob: open in browser to download natively
        await Linking.openURL(note.fileUrl);
      } else {
        // Extracted text: generate text file and share/save
        const safeTitle = (note.title || 'extracted-note').replace(/[^a-z0-9]/gi, '_').toLowerCase();
        const fileUri = `${FileSystem.DocumentDirectoryPath}${safeTitle}.txt`;
        await FileSystem.writeFile(fileUri, note.content || 'No extracted content.', 'utf8');

        try {
          await Share.share({
            url: fileUri,
            title: note.title,
          });
        } catch (error) {
          Alert.alert('Sharing Unavailable', 'Cannot share file on this device.');
        }
      }
    } catch (e: any) {
      Alert.alert('Download Failed', e.message);
    }
  };

  const totalUploads = notes.length;
  const documentNodesCount = notes.filter((n) => n.type === 'file').length;

  let displayedNotes = [...notes];
  if (categoryFilter === 'raw') {
    displayedNotes = displayedNotes.filter((n) => n.isStaged);
  } else if (categoryFilter === 'tracker') {
    displayedNotes = displayedNotes.filter((n) => !n.isStaged);
  }

  if (sortBy === 'size') {
    displayedNotes.sort((a, b) => getWeight(b) - getWeight(a));
  } else {
    displayedNotes.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  if (searchQuery.trim()) {
    const sq = searchQuery.toLowerCase();
    displayedNotes = displayedNotes.filter(
      (n) => n.title.toLowerCase().includes(sq) || n.subject.toLowerCase().includes(sq)
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: '#FFFFFF' }]}>
      {/* Luminous Ambient White & Blue Refraction Canvas */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient
          colors={['#FFFFFF', '#F0F9FF', '#E0F2FE', '#BAE6FD', '#F0F9FF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.6, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {/* Soft Luminous Blue Refraction Orbs */}
        <View style={{ position: 'absolute', top: -40, right: -30, width: 360, height: 360, borderRadius: 180, backgroundColor: '#38BDF8', opacity: 0.22 }} />
        <View style={{ position: 'absolute', top: 240, left: -50, width: 340, height: 340, borderRadius: 170, backgroundColor: '#60A5FA', opacity: 0.18 }} />
        <View style={{ position: 'absolute', top: 580, right: -40, width: 320, height: 320, borderRadius: 160, backgroundColor: '#38BDF8', opacity: 0.16 }} />
        <View style={{ position: 'absolute', bottom: -40, left: -30, width: 360, height: 360, borderRadius: 180, backgroundColor: '#0284C7', opacity: 0.14 }} />
        <BlurView
          style={StyleSheet.absoluteFill}
          blurType="light"
          blurAmount={Platform.OS === 'ios' ? 30 : 20}
          reducedTransparencyFallbackColor="#FFFFFF"
        />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: insets.top + 8, paddingBottom: 6 }}>
        <TouchableOpacity
          onPress={() => {
            Haptics.selectionAsync();
            if (navigation?.canGoBack && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Tabs');
            }
          }}
          style={styles.backBtn}
          hitSlop={8}
          activeOpacity={0.8}
        >
          <Feather name="arrow-left" size={19} color="#0F172A" />
        </TouchableOpacity>
      </View>

      <FlatList
        data={displayedNotes}
        keyExtractor={(item, index) => item.id || `vault_item_${index}`}
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            {/* Hero Header */}
            <View style={styles.heroSection}>
              <View style={styles.heroPillRow}>
                <View style={styles.heroPill}>
                  <Feather name="database" size={12} color="#0284C7" />
                  <Text style={styles.heroPillText}>Cloud Array</Text>
                </View>
                <View style={styles.storagePill}>
                  <Feather name="hard-drive" size={12} color="#059669" />
                  <Text style={styles.storagePillText}>
                    {formatBytes(dataVolumeBytes)} / {userStorageLimit > 0 ? formatBytes(userStorageLimit) : '0 B'}
                  </Text>
                </View>
              </View>
              <Text style={styles.heroTitle}>Secured Data Vault</Text>
              <Text style={styles.heroSubtitle}>
                Chronological tracker of every PDF, document, and text node injected into your Cloud infrastructure. Total control over your raw data.
              </Text>
              <TouchableOpacity
                style={styles.uploadVaultBtn}
                onPress={() => {
                  Haptics.selectionAsync();
                  navigation.navigate('RawNotes');
                }}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={['#0284C7', '#0369A1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <Feather name="upload-cloud" size={16} color="#FFFFFF" />
                <Text style={styles.uploadVaultBtnText}>Upload New Document</Text>
              </TouchableOpacity>
            </View>

            {/* Metrics Row (Bento Frosted Glass) */}
            <View style={styles.metricsRow}>
              <View style={styles.metricCard}>
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.70)', 'rgba(224, 242, 254, 0.60)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                />
                <Text style={styles.metricLabel}>Total Nodes</Text>
                <Text style={styles.metricValue}>{totalUploads}</Text>
              </View>

              <View style={styles.metricCard}>
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.70)', 'rgba(224, 242, 254, 0.60)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                />
                <Text style={styles.metricLabel}>Blobs (PDF)</Text>
                <Text style={[styles.metricValue, { color: '#0284C7' }]}>{documentNodesCount}</Text>
              </View>

              <View style={[styles.metricCard, { flex: 1.2 }]}>
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(240, 249, 255, 0.70)', 'rgba(224, 242, 254, 0.60)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                />
                <Text style={styles.metricLabel}>Storage</Text>
                <Text style={[styles.metricValue, { color: '#059669' }]} numberOfLines={1} adjustsFontSizeToFit>
                  {formatBytes(dataVolumeBytes)}
                </Text>
                <Text style={styles.metricSub}>
                  of {userStorageLimit > 0 ? formatBytes(userStorageLimit) : '0 B'}
                </Text>
              </View>
            </View>

            {/* Filter Buttons */}
            <View style={styles.filterContainer}>
              <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.85)', 'rgba(240, 249, 255, 0.60)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              {(['all', 'raw', 'tracker'] as const).map((cat) => {
                const active = categoryFilter === cat;
                const label = cat === 'all' ? 'All Data' : cat === 'raw' ? 'Raw Uploads' : 'Notes Tracker';
                return (
                  <Pressable
                    key={cat}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setCategoryFilter(cat);
                    }}
                    style={[
                      styles.filterButton,
                      active && styles.filterButtonActive,
                    ]}
                  >
                    <Text style={[styles.filterButtonText, active ? { color: '#0284C7', fontWeight: '700' } : { color: '#64748B' }]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Search & Sort */}
            <View style={styles.searchSortContainer}>
              <View style={styles.searchBox}>
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(224, 242, 254, 0.60)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
                />
                <Feather name="search" size={17} color="#0284C7" />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Query documents by Title or Subject..."
                  placeholderTextColor="#94A3B8"
                  style={styles.searchInput}
                />
              </View>

              <View style={styles.sortRow}>
                <View style={styles.sortLabel}>
                  <Feather name="sliders" size={12} color="#0284C7" />
                  <Text style={styles.sortLabelText}>SORT SCOPE:</Text>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {(['date', 'size'] as const).map((sortOpt) => {
                    const active = sortBy === sortOpt;
                    const label = sortOpt === 'date' ? 'Chronology Pipeline' : 'Memory Weight';
                    return (
                      <Pressable
                        key={sortOpt}
                        onPress={() => {
                          Haptics.selectionAsync();
                          setSortBy(sortOpt);
                        }}
                        style={[
                          styles.sortButton,
                          active ? styles.sortButtonActive : styles.sortButtonInactive,
                        ]}
                      >
                        <Text style={[styles.sortButtonText, active ? { color: '#FFFFFF', fontWeight: '700' } : { color: '#64748B' }]}>
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            </View>

            {/* Warning Message */}
            <View style={styles.warningBox}>
              <Feather name="info" size={14} color="#0284C7" style={{ marginTop: 2 }} />
              <Text style={styles.warningText}>
                Purging a physical blob natively from the Cloud Vault permanently deletes it from Firebase Data Storage Arrays. AI Extracted texts derived from that blob remain intact in your Core Notes.
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.centerContainer}>
              <ActivityIndicator size="large" color="#0284C7" />
              <Text style={styles.loadingText}>Synchronizing with Firebase Vault...</Text>
            </View>
          ) : (
            <View style={styles.emptyContainer}>
              <Feather name="database" size={48} color="#38BDF8" style={{ marginBottom: 16 }} />
              <Text style={styles.emptyTitle}>Silo is Empty</Text>
              <Text style={styles.emptySubtitle}>
                You haven't pushed any Raw Notes or PDFs into the Vault Array yet. Or your search query returned zero matches.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const isLegacy = !item.fileSizeBytes;
          const displayedBytes = formatBytes(getWeight(item));
          const isFile = item.type === 'file';
          const isDocx = item.fileUrl?.toLowerCase().includes('.docx');
          const formatTypology = isFile ? (isDocx ? 'DOCX Blob' : 'PDF Blob') : 'Extracted Text';

          const dateStr = item.createdAt
            ? new Date(item.createdAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
            : 'Archive Era';

          return (
            <View style={styles.nodeCard}>
              <BlurView
                style={StyleSheet.absoluteFill}
                blurType="light"
                blurAmount={28}
                reducedTransparencyFallbackColor="#FFFFFF"
              />
              {/* Frosted White to Azure Glass Gradient */}
              <LinearGradient
                colors={[
                  'rgba(255, 255, 255, 0.95)',
                  'rgba(255, 255, 255, 0.88)',
                  'rgba(240, 249, 255, 0.65)',
                  'rgba(219, 239, 254, 0.55)',
                ]}
                locations={[0, 0.45, 0.78, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0.85, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              {/* Specular Diagonal Sheen */}
              <LinearGradient
                colors={[
                  'rgba(255, 255, 255, 0.55)',
                  'rgba(255, 255, 255, 0.12)',
                  'transparent',
                  'rgba(224, 242, 254, 0.20)',
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0.85, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
              {/* Top Specular Rim */}
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.25)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5 }}
              />

              <View style={styles.cardTopRow}>
                {/* Floating Outline Icon: NO background, NO border */}
                <View style={styles.floatingIcon}>
                  <Feather name={isFile ? 'file' : 'file-text'} size={21} color="#0284C7" />
                </View>
                <View style={styles.cardHeaderContent}>
                  <Text style={styles.nodeTitle} numberOfLines={1}>
                    {formatNoteTitle(item.title)}
                  </Text>
                  <View style={styles.nodeMetaRow}>
                    <View style={styles.metaBadge}>
                      <Feather name="hash" size={10.5} color="#0284C7" />
                      <Text style={styles.metaBadgeText}>{item.subject}</Text>
                    </View>
                    <Text style={styles.metaDot}>•</Text>
                    <View style={styles.metaBadge}>
                      <Feather name="clock" size={10.5} color="#64748B" />
                      <Text style={styles.metaBadgeText}>{dateStr}</Text>
                    </View>
                  </View>
                </View>
              </View>

              <View style={styles.cardBadgesRow}>
                <View style={styles.formatBadge}>
                  <Text style={styles.formatBadgeTextContent}>
                    {formatTypology}
                  </Text>
                </View>
                <View style={styles.sizeBadge}>
                  <Feather name="hard-drive" size={10} color="#64748B" />
                  <Text style={styles.sizeBadgeText}>{displayedBytes}</Text>
                </View>
                {isLegacy && (
                  <View style={styles.legacyBadge}>
                    <Text style={styles.legacyBadgeText}>LEGACY</Text>
                  </View>
                )}
              </View>

              {item.isExtracting && item.jobId && (
                <ExtractionProgress jobId={item.jobId} colors={colors} />
              )}

              <View style={styles.cardDivider} />

              <View style={styles.cardBottomRow}>
                <View style={{ flex: 1 }} />
                <View style={styles.nodeActions}>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync();
                      setSelectedNote(item);
                    }}
                    style={styles.actionBtn}
                    activeOpacity={0.8}
                  >
                    <Feather name="eye" size={13.5} color="#0284C7" />
                    <Text style={styles.actionBtnText}>View Payload</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      handleDownloadNode(item);
                    }}
                    style={styles.circleActionBtn}
                    activeOpacity={0.8}
                  >
                    <Feather name="download" size={14} color="#0284C7" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync();
                      handleDeleteNode(item);
                    }}
                    disabled={isDeleting === item.id}
                    style={styles.trashBtn}
                    activeOpacity={0.8}
                  >
                    {isDeleting === item.id ? (
                      <ActivityIndicator size="small" color="#EF4444" />
                    ) : (
                      <Feather name="trash-2" size={14} color="#EF4444" />
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
        }}
      />

      {/* Payload Viewer Modal */}
      <Modal visible={!!selectedNote} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSelectedNote(null)}>
        <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
          {/* Luminous Ambient White & Blue Refraction Canvas */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <LinearGradient
              colors={['#FFFFFF', '#F0F9FF', '#E0F2FE', '#BAE6FD', '#F0F9FF']}
              start={{ x: 0, y: 0 }}
              end={{ x: 0.6, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            {/* Soft Luminous Blue Refraction Orbs */}
            <View style={{ position: 'absolute', top: -40, right: -30, width: 360, height: 360, borderRadius: 180, backgroundColor: '#38BDF8', opacity: 0.22 }} />
            <View style={{ position: 'absolute', top: 260, left: -50, width: 340, height: 340, borderRadius: 170, backgroundColor: '#60A5FA', opacity: 0.18 }} />
            <View style={{ position: 'absolute', top: 580, right: -40, width: 320, height: 320, borderRadius: 160, backgroundColor: '#38BDF8', opacity: 0.16 }} />
            <View style={{ position: 'absolute', bottom: -40, left: -30, width: 360, height: 360, borderRadius: 180, backgroundColor: '#0284C7', opacity: 0.14 }} />
            <BlurView
              style={StyleSheet.absoluteFill}
              blurType="light"
              blurAmount={Platform.OS === 'ios' ? 30 : 20}
              reducedTransparencyFallbackColor="#FFFFFF"
            />
          </View>

          {/* Frosted Glass Top Navigation Bar */}
          <View style={styles.modalHeader}>
            {/* Left: Close Button */}
            <TouchableOpacity
              onPress={() => setSelectedNote(null)}
              style={styles.modalNavBtn}
              hitSlop={8}
              activeOpacity={0.8}
            >
              <Feather name="x" size={19} color="#0F172A" />
            </TouchableOpacity>

            {/* Center: Frosted Subject Badge */}
            <View style={styles.modalSubjectPill}>
              <View style={styles.modalSubjectDot} />
              <Text style={styles.modalSubjectText}>{selectedNote?.subject || 'Vault'}</Text>
            </View>

            {/* Right: Actions Cluster */}
            <View style={styles.modalHeaderActions}>
              {selectedNote?.fileUrl ? (
                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync();
                    Linking.openURL(selectedNote.fileUrl!);
                  }}
                  style={styles.modalNavBtn}
                  hitSlop={6}
                  activeOpacity={0.8}
                >
                  <Feather name="external-link" size={15} color="#0284C7" />
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                onPress={() => {
                  const md = getMarkdownContent(selectedNote?.content || '');
                  Clipboard.setString(md);
                  Haptics.notificationAsync();
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                style={styles.modalNavBtn}
                hitSlop={6}
                activeOpacity={0.8}
              >
                <Feather name={copied ? 'check' : 'copy'} size={15} color={copied ? '#059669' : '#64748B'} />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={async () => {
                  Haptics.selectionAsync();
                  const md = getMarkdownContent(selectedNote?.content || '');
                  try {
                    await Share.share({
                      title: selectedNote?.title || 'PrepAssist Note',
                      message: `# ${selectedNote?.title || 'Notes'}\n\n${md}`,
                    });
                  } catch (e) {
                    console.error('Share error', e);
                  }
                }}
                style={styles.modalNavBtn}
                hitSlop={6}
                activeOpacity={0.8}
              >
                <Feather name="share-2" size={15} color="#64748B" />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 40 }}
            showsVerticalScrollIndicator={false}
          >
            {/* Hero Title & Meta */}
            <View style={styles.modalHeroBlock}>
              <Text style={styles.modalHeroTitle}>
                {formatNoteTitle(selectedNote?.title || '')}
              </Text>
              <View style={styles.modalHeroMetaRow}>
                <View style={styles.modalMetaItem}>
                  <Feather name="hard-drive" size={12} color="#64748B" />
                  <Text style={styles.modalMetaText}>
                    {formatBytes(selectedNote?.fileSizeBytes || selectedNote?.size || 0)}
                  </Text>
                </View>
                <View style={styles.modalMetaDot} />
                <View style={styles.modalMetaItem}>
                  <Feather name="clock" size={12} color="#64748B" />
                  <Text style={styles.modalMetaText}>
                    {selectedNote?.createdAt
                      ? new Date(selectedNote.createdAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
                      : 'Vault Archive'}
                  </Text>
                </View>
              </View>
              <View style={styles.modalHeroDivider} />
            </View>

            {selectedNote?.jobId && selectedNote?.isExtracting ? (
              <View style={{ marginBottom: 16 }}>
                <ExtractionProgress jobId={selectedNote.jobId} colors={colors} />
              </View>
            ) : null}

            {selectedNote?.fileUrl ? (
              <View style={styles.sourceDocBanner}>
                <BlurView style={StyleSheet.absoluteFill} blurType="light" blurAmount={20} reducedTransparencyFallbackColor="#FFFFFF" />
                <LinearGradient
                  colors={['rgba(240, 249, 255, 0.90)', 'rgba(224, 242, 254, 0.75)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  <Feather name="file" size={18} color="#0284C7" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sourceDocTitle} numberOfLines={1}>
                      {selectedNote.title || 'Attached Document'}
                    </Text>
                    {(selectedNote.fileSizeBytes || selectedNote.size) ? (
                      <Text style={styles.sourceDocSize}>
                        {formatBytes(selectedNote.fileSizeBytes || selectedNote.size || 0)} • Cloud Storage
                      </Text>
                    ) : null}
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => Linking.openURL(selectedNote.fileUrl!)}
                  style={styles.sourceDocOpenBtn}
                  activeOpacity={0.8}
                >
                  <Text style={styles.sourceDocOpenText}>View Document</Text>
                  <Feather name="external-link" size={11} color="#0284C7" />
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Seamless Luxury Editorial Flow: NO STARK WHITE CARD BOX */}
            <View style={styles.readingFlowContainer}>
              <Markdown style={vaultMdStyles}>
                {getMarkdownContent(selectedNote?.content || 'No extracted content available.')}
              </Markdown>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  listHeader: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  heroSection: {
    marginBottom: 20,
  },
  heroPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(240, 249, 255, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    paddingHorizontal: 12,
    paddingVertical: 5.5,
    borderRadius: 16,
    gap: 6,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  heroPillText: {
    color: '#0284C7',
    fontSize: 11,
    fontWeight: '700',
    fontFamily: FONTS.ui,
    letterSpacing: -0.2,
  },
  storagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(236, 253, 245, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(167, 243, 208, 0.75)',
    paddingHorizontal: 12,
    paddingVertical: 5.5,
    borderRadius: 16,
    gap: 6,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  storagePillText: {
    color: '#059669',
    fontSize: 11,
    fontWeight: '700',
    fontFamily: FONTS.ui,
  },
  heroTitle: {
    fontFamily: FONTS.heading,
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  heroSubtitle: {
    fontFamily: FONTS.ui,
    fontSize: 13.5,
    color: '#64748B',
    lineHeight: 20,
    marginBottom: 16,
  },
  uploadVaultBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 20,
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.20,
    shadowRadius: 10,
    elevation: 3,
  },
  uploadVaultBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    fontFamily: FONTS.ui,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  metricCard: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    padding: 13,
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
    fontFamily: FONTS.ui,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  metricValue: {
    fontFamily: FONTS.heading,
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  metricSub: {
    fontSize: 10,
    color: '#059669',
    fontFamily: FONTS.ui,
    fontWeight: '600',
    marginTop: 2,
  },
  filterContainer: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.70)',
    padding: 4,
    marginBottom: 16,
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  filterButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
  },
  filterButtonActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    shadowColor: '#0284C7',
    shadowOpacity: 0.10,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 2,
  },
  filterButtonText: {
    fontSize: 11.5,
    fontFamily: FONTS.ui,
    letterSpacing: -0.2,
  },
  searchSortContainer: {
    marginBottom: 18,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    paddingHorizontal: 16,
    paddingVertical: 11,
    overflow: 'hidden',
    marginBottom: 12,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#0F172A',
    fontFamily: FONTS.ui,
    padding: 0,
  },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sortLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  sortLabelText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0284C7',
    fontFamily: FONTS.ui,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sortButton: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
  },
  sortButtonActive: {
    backgroundColor: '#0284C7',
    borderColor: '#0284C7',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  sortButtonInactive: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderColor: 'rgba(186, 230, 253, 0.70)',
  },
  sortButtonText: {
    fontSize: 11,
    fontFamily: FONTS.ui,
    letterSpacing: -0.2,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(240, 249, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.70)',
    borderRadius: 14,
    padding: 14,
    gap: 10,
    marginBottom: 20,
  },
  warningText: {
    flex: 1,
    fontSize: 11.5,
    color: '#0369A1',
    lineHeight: 18,
    fontFamily: FONTS.ui,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 11,
    color: '#0284C7',
    fontFamily: FONTS.ui,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontFamily: FONTS.heading,
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 13.5,
    color: '#64748B',
    fontFamily: FONTS.ui,
    textAlign: 'center',
    lineHeight: 21,
  },
  nodeCard: {
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.70)',
    padding: 18,
    marginHorizontal: 20,
    marginBottom: 16,
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.10,
    shadowRadius: 16,
    elevation: 3,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  floatingIcon: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeaderContent: {
    flex: 1,
  },
  nodeTitle: {
    fontFamily: FONTS.title,
    fontSize: 16.5,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
    letterSpacing: -0.3,
  },
  nodeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
  },
  metaBadgeText: {
    fontSize: 11,
    color: '#64748B',
    fontFamily: FONTS.ui,
    fontWeight: '500',
  },
  metaDot: {
    color: '#CBD5E1',
    fontSize: 10,
  },
  cardBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  formatBadge: {
    backgroundColor: 'rgba(240, 249, 255, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  formatBadgeTextContent: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0284C7',
    fontFamily: FONTS.ui,
    letterSpacing: -0.2,
  },
  sizeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(224, 242, 254, 0.80)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  sizeBadgeText: {
    fontSize: 10.5,
    color: '#64748B',
    fontFamily: FONTS.ui,
    fontWeight: '500',
  },
  legacyBadge: {
    backgroundColor: 'rgba(254, 243, 199, 0.85)',
    borderColor: 'rgba(253, 230, 138, 0.80)',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  legacyBadgeText: {
    fontSize: 10,
    color: '#D97706',
    fontWeight: '700',
    fontFamily: FONTS.ui,
    letterSpacing: 0.5,
  },
  cardDivider: {
    height: 1,
    backgroundColor: 'rgba(226, 232, 240, 0.70)',
    marginBottom: 14,
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  nodeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(240, 249, 255, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  actionBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0284C7',
    fontFamily: FONTS.ui,
  },
  circleActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  trashBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(254, 242, 242, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(254, 202, 202, 0.70)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(226, 232, 240, 0.70)',
  },
  modalNavBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
  },
  modalSubjectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(240, 249, 255, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  modalSubjectDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#0284C7',
  },
  modalSubjectText: {
    fontFamily: FONTS.ui,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0284C7',
    letterSpacing: -0.2,
  },
  modalHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalHeroBlock: {
    marginBottom: 16,
  },
  modalHeroTitle: {
    fontFamily: FONTS.heading,
    fontSize: 23,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
    lineHeight: 31,
    marginBottom: 12,
  },
  modalHeroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  modalMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  modalMetaText: {
    fontFamily: FONTS.ui,
    fontSize: 12.5,
    fontWeight: '500',
    color: '#64748B',
  },
  modalMetaDot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
  },
  modalHeroDivider: {
    height: 1,
    backgroundColor: 'rgba(226, 232, 240, 0.70)',
    marginBottom: 6,
  },
  sourceDocBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    padding: 14,
    marginBottom: 16,
    gap: 12,
    overflow: 'hidden',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  sourceDocTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: FONTS.heading,
  },
  sourceDocSize: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
    fontFamily: FONTS.ui,
  },
  sourceDocOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(186, 230, 253, 0.75)',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
  },
  sourceDocOpenText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0284C7',
    fontFamily: FONTS.ui,
  },
  readingFlowContainer: {
    paddingTop: 8,
    paddingBottom: 24,
  },
});
