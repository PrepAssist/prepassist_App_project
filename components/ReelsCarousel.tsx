import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Dimensions, Image, Platform } from 'react-native';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useColors } from '../hooks/useColors';
import Feather from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';

const { width } = Dimensions.get('window');
const CARD_WIDTH = width * 0.35;
const CARD_HEIGHT = CARD_WIDTH * (16 / 9);

export default function ReelsCarousel() {
  const [reels, setReels] = useState<any[]>([]);
  const [_loading, setLoading] = useState(true);
  const colors = useColors();
  const navigation = useNavigation<any>();

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'reels'), (snapshot) => {
      const fetchedReels = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as any[];
      fetchedReels.sort((a, b) => {
        const timeA = a.createdAt?.toMillis?.() || (a.createdAt?.seconds ? a.createdAt.seconds * 1000 : (typeof a.createdAt === 'number' ? a.createdAt : 0));
        const timeB = b.createdAt?.toMillis?.() || (b.createdAt?.seconds ? b.createdAt.seconds * 1000 : (typeof b.createdAt === 'number' ? b.createdAt : 0));
        return timeB - timeA;
      });
      setReels(fetchedReels.slice(0, 5));
      setLoading(false);
    }, (error) => {
      console.error('Error subscribing to reels in real-time:', error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  if (reels.length === 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.foreground }]}>Latest Reels</Text>
        <Pressable onPress={() => navigation.navigate('ReelsFeed', { initialIndex: 0 })}>
          <Text style={[styles.seeAll, { color: colors.primary }]}>Watch All</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        snapToInterval={CARD_WIDTH + 12}
        decelerationRate="fast"
      >
        {reels.map((reel, index) => {
          const posterUri = reel.playbackId
            ? `https://image.mux.com/${reel.playbackId}/thumbnail.png?time=1`
            : reel.thumbnailUrl;

          return (
            <Pressable
              key={reel.id}
              style={[styles.card, { borderColor: colors.border }]}
              onPress={() => navigation.navigate('ReelsFeed', { initialIndex: index })}
            >
              <View style={StyleSheet.absoluteFill}>
                {posterUri ? (
                  <Image
                    source={{ uri: posterUri }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: '#1e1b4b' }]} />
                )}
                <View style={[StyleSheet.absoluteFill, { justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.25)' }]}>
                  <Feather name="play-circle" size={32} color="rgba(255,255,255,0.9)" style={styles.playIcon} />
                </View>
                <LinearGradient
                  colors={['transparent', 'rgba(0,0,0,0.9)']}
                  style={styles.overlay}
                >
                  <Text style={styles.reelTitle} numberOfLines={2}>{reel.title}</Text>
                </LinearGradient>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 24,
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  title: {
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  seeAll: {
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif', default: 'System' }),
    fontSize: 13.5,
    fontWeight: '600',
  },
  scrollContent: {
    paddingHorizontal: 20,
    gap: 12,
  },
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    backgroundColor: '#0f172a',
  },
  playIcon: {
    position: 'absolute',
  },
  overlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 12,
    paddingTop: 32,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  reelTitle: {
    color: '#fff',
    fontFamily: 'Inter_700Bold',
    fontSize: 12,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});
