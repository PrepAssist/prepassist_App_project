import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  FlatList,
  Pressable,
  ActivityIndicator,
  Linking,
  ViewToken,
  useWindowDimensions,
  Platform,
  AppState
} from 'react-native';
import { useNavigation, useRoute, useIsFocused, CommonActions } from '@react-navigation/native';
import { collection, query, orderBy, getDocs, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import Feather from 'react-native-vector-icons/Feather';
import Video from 'react-native-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';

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

export const getFeatherIconName = (iconId?: string): string => {
  switch (iconId) {
    case 'zap': return 'zap';
    case 'book-open': return 'book-open';
    case 'calendar': return 'calendar';
    case 'play-circle': return 'play-circle';
    case 'shopping-bag': return 'shopping-bag';
    case 'arrow-right': return 'arrow-right';
    case 'star': return 'star';
    case 'gift': return 'gift';
    case 'check-circle': return 'check-circle';
    case 'flame': return 'trending-up';
    case 'sparkles': return 'star';
    case 'external-link':
    default:
      return 'external-link';
  }
};

export const getCtaConfig = (courseLink?: string, customLabel?: string, customIcon?: string) => {
  const link = (courseLink || '').trim();
  if (!link) return null;

  const lower = link.toLowerCase();

  let defaultType: 'pricing' | 'appointment' | 'courses' | 'website' = 'website';
  let defaultLabel = 'Visit Website';
  let defaultIcon = 'external-link';

  if (lower.includes('/pricing') || lower.includes('pricing')) {
    defaultType = 'pricing';
    defaultLabel = 'Upgrade Tier';
    defaultIcon = 'zap';
  } else if (lower.includes('schedule-appointment') || lower.includes('appointment')) {
    defaultType = 'appointment';
    defaultLabel = 'Book Appointment';
    defaultIcon = 'calendar';
  } else if (lower.includes('purchase-courses')) {
    defaultType = 'courses';
    defaultLabel = 'Explore Courses';
    defaultIcon = 'book-open';
  } else if (lower.includes('learn.prepassist.in')) {
    defaultType = 'courses';
    defaultLabel = 'Learning Hub';
    defaultIcon = 'book-open';
  }

  return {
    type: defaultType,
    label: customLabel && customLabel.trim() ? customLabel.trim() : defaultLabel,
    icon: customIcon && customIcon.trim() ? customIcon.trim() : defaultIcon,
    url: link,
  };
};

const ReelItem = React.memo(({
  item,
  isFocused,
  shouldMount,
  isGlobalMuted,
  toggleGlobalMute,
  insets,
  onBack,
  onSearch,
  onCtaPress,
  windowHeight
}: {
  item: Reel,
  isFocused: boolean,
  shouldMount: boolean,
  isGlobalMuted: boolean,
  toggleGlobalMute: () => void,
  insets: any,
  onBack: () => void,
  onSearch: () => void,
  onCtaPress: (link?: string) => void,
  windowHeight: number
}) => {
  const [isPaused, setIsPaused] = useState(false);
  const [isVideoLoaded, setIsVideoLoaded] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const videoRef = useRef<any>(null);
  const bufferingTimerRef = useRef<any>(null);

  const ctaConfig = getCtaConfig(item.courseLink, item.ctaLabel, item.ctaIcon);

  // Reset state when video goes out of focus
  useEffect(() => {
    if (!isFocused) {
      setIsPaused(false);
      // Delay clearing buffering state to avoid flicker
      if (bufferingTimerRef.current) clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = setTimeout(() => setIsBuffering(false), 300);
    }
    return () => {
      if (bufferingTimerRef.current) clearTimeout(bufferingTimerRef.current);
    };
  }, [isFocused]);

  const handlePress = () => {
    setIsPaused(!isPaused);
  };

  return (
    <View style={[styles.reelContainer, { height: windowHeight }]}>
      {/* Video Player */}
      {shouldMount ? (
        <>
          <Video
            ref={videoRef}
            source={{ uri: item.playbackId ? `https://stream.mux.com/${item.playbackId}.m3u8` : item.videoUrl }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            repeat={true}
            poster={item.playbackId ? `https://image.mux.com/${item.playbackId}/thumbnail.png` : undefined}
            posterResizeMode="cover"
            paused={!isFocused || isPaused}
            rate={isFocused && !isPaused ? 1.0 : 0.0}
            muted={!isFocused || isGlobalMuted}
            volume={!isFocused ? 0 : (isGlobalMuted ? 0 : 1.0)}
            playInBackground={false}
            playWhenInactive={false}
            ignoreSilentSwitch="ignore"
            hideShutterView={true}
            maxBitRate={1500000}
            onReadyForDisplay={() => { setIsVideoLoaded(true); setIsBuffering(false); }}
            onLoad={(data) => {
              setIsVideoLoaded(true);
              setIsBuffering(false);
              setDuration(data.duration);
            }}
            onProgress={(data) => {
              if (!isVideoLoaded) setIsVideoLoaded(true);
              if (duration > 0) {
                setProgress((data.currentTime / duration) * 100);
              }
            }}
            onBuffer={({ isBuffering: buffering }) => {
              if (isFocused) setIsBuffering(buffering);
            }}
            onError={() => setIsBuffering(false)}
          />
          {(!isVideoLoaded || isBuffering) && isFocused && (
            <View style={[StyleSheet.absoluteFill, { justifyContent: 'center', alignItems: 'center', backgroundColor: isVideoLoaded ? 'rgba(0,0,0,0.3)' : '#000' }]} pointerEvents="none">
              <ActivityIndicator size="large" color="#FFF" />
            </View>
          )}
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} />
      )}

      {/* Tap Overlay to Pause/Play */}
      <Pressable style={StyleSheet.absoluteFill} onPress={handlePress} />

      {/* Gradient Overlay for text readability */}
      <View pointerEvents="none" style={styles.gradientContainer}>
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.8)']}
          style={StyleSheet.absoluteFill}
        />
      </View>

      {/* Top Controls: Back & Search */}
      <View style={[styles.topControls, { top: insets.top + 10 }]} pointerEvents="box-none">
        {Platform.OS !== 'ios' ? (
          <Pressable style={styles.iconButton} onPress={onBack}>
            <Feather name="chevron-left" size={28} color="#FFF" />
          </Pressable>
        ) : <View style={{ width: 44 }} />}
        <Pressable style={styles.iconButton} onPress={onSearch}>
          <Feather name="search" size={24} color="#FFF" />
        </Pressable>
      </View>

      {/* Center Play/Pause Overlay */}
      <View style={styles.centerOverlay} pointerEvents="box-none">
        {isPaused ? (
          <View style={{ alignItems: 'center', gap: 12 }} pointerEvents="box-none">
            <View style={styles.pauseIconContainer} pointerEvents="none">
              <Feather name="play" size={32} color="#FFF" style={{ marginLeft: 4 }} />
            </View>
          </View>
        ) : null}
      </View>

      {/* Overlay Content */}
      <View style={[styles.contentOverlay, { bottom: insets.bottom + 80 }]} pointerEvents="box-none">
        <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.description} numberOfLines={3}>{item.description}</Text>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
          {ctaConfig ? (
            <Pressable
              style={styles.actionButton}
              onPress={(e) => {
                e.stopPropagation();
                onCtaPress(item.courseLink);
              }}
            >
              <Feather name={getFeatherIconName(ctaConfig.icon) as any} size={16} color="#4F46E5" />
              <Text style={styles.actionButtonText}>{ctaConfig.label}</Text>
            </Pressable>
          ) : <View />}

          {/* Mute toggle button in bottom right */}
          <Pressable
            style={[styles.muteIconButton, { width: 40, height: 40, borderRadius: 20 }]}
            onPress={(e) => {
              e.stopPropagation();
              toggleGlobalMute();
            }}
          >
            <Feather name={isGlobalMuted ? "volume-x" : "volume-2"} size={18} color="#FFF" />
          </Pressable>
        </View>
      </View>

      {/* Scrubber Bar (Draggable) */}
      <View
        style={[styles.scrubberContainer, { bottom: insets.bottom }]}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          const percent = Math.max(0, Math.min(1, e.nativeEvent.pageX / Dimensions.get('window').width));
          if (videoRef.current && duration > 0) {
            videoRef.current.seek(percent * duration);
            setProgress(percent * 100);
          }
        }}
        onResponderMove={(e) => {
          const percent = Math.max(0, Math.min(1, e.nativeEvent.pageX / Dimensions.get('window').width));
          if (videoRef.current && duration > 0) {
            videoRef.current.seek(percent * duration);
            setProgress(percent * 100);
          }
        }}
      >
        <View style={styles.scrubberTrack}>
          <View style={[styles.scrubberFill, { width: `${progress}%` }]} />
        </View>
      </View>
    </View>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.isFocused === nextProps.isFocused &&
    prevProps.shouldMount === nextProps.shouldMount &&
    prevProps.isGlobalMuted === nextProps.isGlobalMuted &&
    prevProps.item.id === nextProps.item.id &&
    prevProps.item.title === nextProps.item.title &&
    prevProps.item.description === nextProps.item.description &&
    prevProps.item.playbackId === nextProps.item.playbackId &&
    prevProps.item.videoUrl === nextProps.item.videoUrl &&
    prevProps.item.courseLink === nextProps.item.courseLink &&
    prevProps.item.ctaLabel === nextProps.item.ctaLabel &&
    prevProps.item.ctaIcon === nextProps.item.ctaIcon
  );
});

export default function ReelsFeedScreen() {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isGlobalMuted, setIsGlobalMuted] = useState(false);

  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const isScreenFocused = useIsFocused();
  const [appState, setAppState] = useState(AppState.currentState);

  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const initialIndex = route.params?.initialIndex || 0;
  const flatListRef = useRef<FlatList>(null);
  const isResettingToHome = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextAppState => {
      setAppState(nextAppState);
    });
    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e: any) => {
      if (isResettingToHome.current) {
        return;
      }
      e.preventDefault();
      isResettingToHome.current = true;
      navigation.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [{ name: 'Tabs' }],
        })
      );
    });
    return unsubscribe;
  }, [navigation]);

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'reels'), (snapshot) => {
      const fetchedReels = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Reel[];
      fetchedReels.sort((a, b) => {
        const timeA = a.createdAt?.toMillis?.() || (a.createdAt?.seconds ? a.createdAt.seconds * 1000 : (typeof a.createdAt === 'number' ? a.createdAt : 0));
        const timeB = b.createdAt?.toMillis?.() || (b.createdAt?.seconds ? b.createdAt.seconds * 1000 : (typeof b.createdAt === 'number' ? b.createdAt : 0));
        return timeB - timeA;
      });
      setReels(fetchedReels);

      if (loading && initialIndex < fetchedReels.length) {
        setCurrentIndex(initialIndex);
      }
      setLoading(false);
    }, (error) => {
      console.error('Error fetching reels in real-time:', error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    if (viewableItems.length > 0 && viewableItems[0].isViewable) {
      setCurrentIndex(viewableItems[0].index || 0);
    }
  }, []);

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 80,
    minimumViewTime: 300
  }).current;

  const toggleGlobalMute = useCallback(() => {
    setIsGlobalMuted(prev => !prev);
  }, []);

  const handleBack = useCallback(() => {
    isResettingToHome.current = true;
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'Tabs' }],
      })
    );
  }, [navigation]);

  const handleSearch = useCallback(() => {
    navigation.navigate('SearchReels');
  }, [navigation]);

  const handleCtaPress = useCallback(async (courseLink?: string) => {
    const config = getCtaConfig(courseLink);
    if (!config) return;

    if (config.type === 'pricing') {
      isResettingToHome.current = true;
      navigation.dispatch(
        CommonActions.reset({
          index: 1,
          routes: [
            { name: 'Tabs' },
            { name: 'Upgrade' }
          ],
        })
      );
      return;
    }

    if (config.type === 'appointment') {
      isResettingToHome.current = true;
      navigation.dispatch(
        CommonActions.reset({
          index: 1,
          routes: [
            { name: 'Tabs' },
            {
              name: 'Courses',
              params: {
                targetUrl: config.url,
                title: 'Schedule Appointment',
              }
            }
          ],
        })
      );
      return;
    }

    if (config.type === 'courses') {
      isResettingToHome.current = true;
      navigation.dispatch(
        CommonActions.reset({
          index: 1,
          routes: [
            { name: 'Tabs' },
            {
              name: 'Courses',
              params: {
                targetUrl: config.url,
                title: 'Learning Hub',
              }
            }
          ],
        })
      );
      return;
    }

    if (config.type === 'website') {
      try {
        let urlToOpen = config.url;
        if (!urlToOpen.startsWith('http://') && !urlToOpen.startsWith('https://')) {
          urlToOpen = `https://${urlToOpen}`;
        }
        await Linking.openURL(urlToOpen);
      } catch (err) {
        console.error('Failed to open URL in browser:', err);
      }
    }
  }, [navigation]);

  const renderItem = useCallback(({ item, index }: { item: Reel, index: number }) => {
    const isCurrentlyActive = index === currentIndex && isScreenFocused && appState === 'active';
    return (
      <ReelItem
        item={item}
        isFocused={isCurrentlyActive}
        shouldMount={Math.abs(index - currentIndex) <= 1}
        isGlobalMuted={isGlobalMuted}
        toggleGlobalMute={toggleGlobalMute}
        insets={insets}
        onBack={handleBack}
        onSearch={handleSearch}
        onCtaPress={handleCtaPress}
        windowHeight={windowHeight}
      />
    );
  }, [currentIndex, isScreenFocused, appState, isGlobalMuted, insets, handleBack, handleSearch, handleCtaPress]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#4F46E5" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        ref={flatListRef}
        data={reels}
        extraData={{ currentIndex, isGlobalMuted, isScreenFocused, reels }}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        snapToInterval={windowHeight}
        snapToAlignment="start"
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        initialScrollIndex={initialIndex < reels.length ? initialIndex : 0}
        getItemLayout={(data, index) => ({
          length: windowHeight,
          offset: windowHeight * index,
          index,
        })}
        windowSize={3} // Prevents rendering too many offscreen items
        maxToRenderPerBatch={2}
        initialNumToRender={2}
        removeClippedSubviews={Platform.OS === 'android'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  reelContainer: {
    width: '100%',
    position: 'relative',
  },
  gradientContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '50%',
  },
  topControls: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 5,
  },
  pauseIconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  muteIconButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 10,
  },
  title: {
    color: '#FFF',
    fontSize: 20,
    fontFamily: 'Inter_800ExtraBold',
    marginBottom: 8,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  description: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
    marginBottom: 16,
    lineHeight: 20,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    alignSelf: 'flex-start',
    gap: 8,
  },
  actionButtonText: {
    color: '#4F46E5',
    fontFamily: 'Inter_700Bold',
    fontSize: 14,
  },
  scrubberContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 30, // Taller for easier touch area
    justifyContent: 'flex-end',
    paddingBottom: 4, // Shift track close to the bottom edge
    zIndex: 20,
  },
  scrubberTrack: {
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    width: '100%',
  },
  scrubberFill: {
    height: '100%',
    backgroundColor: 'rgba(255,255,255,0.6)',
    shadowColor: '#FFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
});
