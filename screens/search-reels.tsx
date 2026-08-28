import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Platform, View, 
  Text, 
  StyleSheet, 
  Dimensions, 
  FlatList, 
  Pressable, 
  ActivityIndicator,
  TextInput,
  Image } from "react-native";
import { useNavigation } from '@react-navigation/native';
import { collection, query, orderBy, getDocs, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import Feather from 'react-native-vector-icons/Feather';
import Video from 'react-native-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';

const { width } = Dimensions.get('window');
const SPACING = 2;
const COLUMN_COUNT = 3;
const ITEM_WIDTH = (width - (SPACING * (COLUMN_COUNT - 1))) / COLUMN_COUNT;
const ITEM_HEIGHT = ITEM_WIDTH * (16 / 9);

interface Reel {
  id: string;
  title: string;
  description: string;
  videoUrl?: string;
  playbackId?: string;
  courseLink?: string;
  ctaLabel?: string;
  ctaIcon?: string;
  createdAt?: any;
}

export default function SearchReelsScreen() {
  const [allReels, setAllReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'reels'), (snapshot) => {
      const fetchedReels = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Reel[];
      fetchedReels.sort((a, b) => {
        const timeA = a.createdAt?.toMillis?.() || (a.createdAt?.seconds ? a.createdAt.seconds * 1000 : (typeof a.createdAt === 'number' ? a.createdAt : 0));
        const timeB = b.createdAt?.toMillis?.() || (b.createdAt?.seconds ? b.createdAt.seconds * 1000 : (typeof b.createdAt === 'number' ? b.createdAt : 0));
        return timeB - timeA;
      });
      setAllReels(fetchedReels);
      setLoading(false);
    }, (error) => {
      console.error('Error fetching reels in real-time:', error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const filteredReels = useMemo(() => {
    if (!searchQuery.trim()) return allReels;
    
    const queryLower = searchQuery.toLowerCase();
    return allReels.filter(reel => 
      reel.title?.toLowerCase().includes(queryLower) || 
      reel.description?.toLowerCase().includes(queryLower)
    );
  }, [allReels, searchQuery]);

  const handleReelPress = useCallback((item: Reel) => {
    // Find the global index of this reel in the original allReels array
    // so the ReelsFeed starts exactly where they expect
    const globalIndex = allReels.findIndex(r => r.id === item.id);
    if (globalIndex !== -1) {
      navigation.navigate('ReelsFeed', { initialIndex: globalIndex });
    }
  }, [allReels, navigation]);

  const renderItem = useCallback(({ item }: { item: Reel }) => {
    return (
      <Pressable 
        style={styles.gridItem} 
        onPress={() => handleReelPress(item)}
      >
        <View style={styles.thumbnail}>
          {item.playbackId ? (
            <Image
              source={{ uri: `https://image.mux.com/${item.playbackId}/thumbnail.png?time=1` }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : (
            <Video
              source={{ uri: item.videoUrl }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              paused={true}
              muted={true}
            />
          )}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.2)', justifyContent: 'center', alignItems: 'center' }]}>
            <View style={styles.thumbnailCenter}>
              <Feather name="play" size={24} color="#FFF" style={{ marginLeft: 2 }} />
            </View>
          </View>
          
          <LinearGradient
            colors={['transparent', 'rgba(0,0,0,0.9)']}
            style={styles.titleOverlay}
          >
            <Text style={styles.reelTitle} numberOfLines={2}>{item.title}</Text>
          </LinearGradient>
        </View>
      </Pressable>
    );
  }, [handleReelPress]);

  return (
    <View style={styles.container}>
      {/* Header & Search Bar */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.searchRow}>
          {Platform.OS !== 'ios' && (
          <Pressable 
            style={styles.backButton} 
            onPress={() => {
              if (navigation?.canGoBack && navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.navigate('Tabs');
              }
            }}
          >
            <Feather name="chevron-left" size={28} color="#000" />
          </Pressable>
          )}
          
          <View style={styles.searchContainer}>
            <Feather name="search" size={20} color="#9CA3AF" style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search reels..."
              placeholderTextColor="#9CA3AF"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
              selectionColor="#4F46E5"
            />
            {searchQuery.length > 0 && (
              <Pressable 
                style={styles.clearButton} 
                onPress={() => setSearchQuery('')}
              >
                <Feather name="x-circle" size={18} color="#9CA3AF" />
              </Pressable>
            )}
          </View>
        </View>
      </View>

      {/* Main Content */}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : filteredReels.length === 0 ? (
        <View style={styles.centerContainer}>
          <Feather name="video-off" size={48} color="#4B5563" />
          <Text style={styles.emptyText}>No reels found for "{searchQuery}"</Text>
        </View>
      ) : (
        <FlatList
          data={filteredReels}
          renderItem={renderItem}
          keyExtractor={(item) => item.id}
          numColumns={COLUMN_COUNT}
          contentContainerStyle={styles.gridContainer}
          columnWrapperStyle={styles.columnWrapper}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFF',
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    backgroundColor: '#FFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
    zIndex: 10,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: -8,
  },
  searchContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    height: 44,
    paddingHorizontal: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: '#111827',
    fontSize: 16,
    fontFamily: 'Inter_500Medium',
    padding: 0, // Removes default Android padding
  },
  clearButton: {
    padding: 4,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emptyText: {
    color: '#6B7280',
    fontSize: 16,
    fontFamily: 'Inter_500Medium',
    marginTop: 16,
    textAlign: 'center',
  },
  gridContainer: {
    paddingTop: SPACING,
    paddingBottom: 40,
  },
  columnWrapper: {
    gap: SPACING,
    marginBottom: SPACING,
  },
  gridItem: {
    width: ITEM_WIDTH,
    height: ITEM_HEIGHT,
  },
  thumbnail: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  thumbnailCenter: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 8,
    paddingTop: 24, // Gradient fade length
  },
  reelTitle: {
    color: '#FFF',
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
    lineHeight: 14,
  }
});
