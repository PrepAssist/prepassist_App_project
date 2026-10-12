import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'), notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'), selectionAsync: () => ReactNativeHapticFeedback.trigger('selection') };
import { LinearGradient } from 'react-native-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useColors } from '@/hooks/useColors';
import { fetchFlashcards, getDefaultFlashcards, Flashcard } from '@/lib/flashcards';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_W = Math.max(300, Math.min(SCREEN_WIDTH - 48, 330));
const CARD_H = 190;

type Language = 'English' | 'Hindi';

function FlipCard({ card, onExpand }: { card: Flashcard; onExpand: (card: Flashcard, color: string) => void }) {
  const [flipped, setFlipped] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;

  const frontRotate = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });
  const backRotate = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ['180deg', '360deg'],
  });

  function flip() {
    Haptics.impactAsync();
    const target = flipped ? 0 : 1;
    setFlipped(!flipped);
    Animated.spring(anim, {
      toValue: target,
      friction: 8,
      tension: 45,
      useNativeDriver: true,
    }).start();
  }

  return (
    <View style={s.cardWrapper}>
      {/* Front Face (Question) */}
      <Animated.View
        style={[
          s.face,
          {
            transform: [{ perspective: 1200 }, { rotateY: frontRotate }],
            backfaceVisibility: 'hidden',
            zIndex: flipped ? 0 : 1,
          },
        ]}
      >
        <Pressable onPress={flip} style={s.cardInner}>
          {/* Header: Clean Subject Badge */}
          <View style={s.cardHeader}>
            <View style={s.subjectBadge}>
              <Text style={s.subjectBadgeText}>{card.topic}</Text>
            </View>
          </View>

          {/* Question Body */}
          <View style={s.bodyContainer}>
            <Text style={s.questionText} numberOfLines={4}>
              {card.frontText}
            </Text>
          </View>

          {/* Footer: Subtle prompt */}
          <View style={s.cardFooter}>
            <Text style={s.questionCategoryTag}>Prelims Active Recall</Text>
            <View style={s.answerRevealLink}>
              <Text style={s.answerRevealText}>See Answer</Text>
              <Feather name="arrow-right" size={12} color="#4338CA" />
            </View>
          </View>
        </Pressable>
      </Animated.View>

      {/* Back Face (Answer) */}
      <Animated.View
        style={[
          s.face,
          s.backFace,
          {
            transform: [{ perspective: 1200 }, { rotateY: backRotate }],
            backfaceVisibility: 'hidden',
            position: 'absolute',
            top: 0,
            left: 0,
            zIndex: flipped ? 1 : 0,
          },
        ]}
      >
        <Pressable onPress={flip} style={s.cardInner}>
          {/* Header */}
          <View style={s.cardHeader}>
            <View style={s.answerKeyBadge}>
              <Feather name="check" size={12} color="#047857" />
              <Text style={s.answerKeyText}>KEY EXPLANATION</Text>
            </View>
          </View>

          {/* Answer Body */}
          <View style={s.bodyContainer}>
            <Text style={s.answerText} numberOfLines={4}>
              {card.backText}
            </Text>
          </View>

          {/* Footer */}
          <View style={s.cardFooter}>
            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation();
                onExpand(card, '#4338CA');
              }}
              style={s.expandLink}
              activeOpacity={0.7}
            >
              <Text style={s.expandLinkText}>Full Study Note</Text>
              <Feather name="arrow-up-right" size={13} color="#4338CA" />
            </TouchableOpacity>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

export default function FlashcardCarousel() {
  const colors = useColors();
  const [language, setLanguage] = useState<Language>('English');
  const [cards, setCards] = useState<Flashcard[]>(() => getDefaultFlashcards('English'));
  const [loading, _setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [expandedCard, setExpandedCard] = useState<{ card: Flashcard; color: string } | null>(null);

  const fetchCards = useCallback(async (lang: Language) => {
    try {
      const data = await fetchFlashcards(lang, 10);
      if (data && data.length > 0) {
        setCards(data);
        setError(false);
      }
    } catch {
      // keep existing cards on network error
    }
  }, []);

  useEffect(() => {
    // Immediately switch to default cards for the chosen language
    setCards(getDefaultFlashcards(language));
    fetchCards(language);
  }, [language, fetchCards]);

  if (!loading && !error && cards.length === 0) {return null;}

  return (
    <View style={{ marginTop: 24 }}>
      {/* Header row with language toggle */}
      <View style={s.sectionRow}>
        <Text
          style={{
            flex: 1,
            color: colors.foreground,
            fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
            fontSize: 18,
            fontWeight: '700',
            letterSpacing: -0.4,
          }}
        >
          Daily Flashcards
        </Text>
        <View style={[s.langToggle, { borderColor: colors.border }]}>
          {(['English', 'Hindi'] as Language[]).map((lang) => (
            <TouchableOpacity
              key={lang}
              style={[
                s.langBtn,
                language === lang && { backgroundColor: colors.primary },
              ]}
              onPress={() => setLanguage(lang)}
            >
              <Text
                style={[
                  s.langBtnText,
                  {
                    color:
                      language === lang ? '#fff' : colors.mutedForeground,
                  },
                ]}
              >
                {lang === 'English' ? 'EN' : 'हि'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {loading ? (
        <View style={s.loadingRow}>
          <ActivityIndicator color={colors.primary} size="small" />
          <Text style={[s.loadingText, { color: colors.mutedForeground }]}>
            Loading cards…
          </Text>
        </View>
      ) : error ? (
        <View style={s.errorRow}>
          <Feather name="wifi-off" size={16} color={colors.mutedForeground} />
          <Text style={[s.errorText, { color: colors.mutedForeground }]}>
            Couldn't load flashcards
          </Text>
          <TouchableOpacity onPress={() => fetchCards(language)}>
            <Text style={{ color: colors.primary, fontSize: 13 }}>
              Retry
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={cards}
          keyExtractor={(c) => c.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.listContent}
          snapToInterval={CARD_W + 12}
          decelerationRate="fast"
          renderItem={({ item }) => <FlipCard card={item} onExpand={(card, color) => setExpandedCard({ card, color })} />}
          ListFooterComponent={<View style={{ width: 8 }} />}
        />
      )}

      {/* Expanded Modal */}
      <Modal
        visible={!!expandedCard}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setExpandedCard(null)}
      >
        <View style={s.modalOverlay}>
          <View style={[s.modalContent, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {expandedCard && (
              <>
                <View style={s.modalHeader}>
                  <View style={[s.topicBadge, { backgroundColor: expandedCard.color + '30', borderColor: expandedCard.color + '60', borderWidth: 1 }]}>
                     <Text style={[s.topicText, { color: expandedCard.color }]}>{expandedCard.card.topic}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setExpandedCard(null)} style={s.closeBtn}>
                    <Feather name="x" size={20} color={colors.foreground} />
                  </TouchableOpacity>
                </View>

                <ScrollView style={s.modalScroll} showsVerticalScrollIndicator={false}>
                  <Text style={[s.modalFrontText, { color: colors.foreground }]}>{expandedCard.card.frontText}</Text>
                  <View style={[s.modalDivider, { backgroundColor: colors.border }]} />
                  <Text style={[s.modalBackText, { color: colors.foreground }]}>{expandedCard.card.backText}</Text>
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  langToggle: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 2,
    backgroundColor: 'rgba(150, 150, 150, 0.08)',
  },
  langBtn: {
    paddingHorizontal: 12,
    paddingVertical: 4.5,
    borderRadius: 999,
  },
  langBtnText: {
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
    fontSize: 11.5,
    fontWeight: '700',
  },
  listContent: {
    paddingLeft: 20,
    paddingRight: 20,
    gap: 12,
  },
  pressableFill: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  cardWrapper: {
    width: CARD_W,
    height: CARD_H,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  face: {
    width: CARD_W,
    height: CARD_H,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  backFace: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
  },
  cardInner: {
    flex: 1,
    padding: 18,
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subjectBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  subjectBadgeText: {
    color: '#4338CA',
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  answerKeyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  answerKeyText: {
    color: '#047857',
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },

  bodyContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 6,
  },
  questionText: {
    color: '#0F172A',
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif', default: 'System' }),
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  answerText: {
    color: '#1E293B',
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif', default: 'System' }),
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 21,
    letterSpacing: -0.1,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  questionCategoryTag: {
    color: '#94A3B8',
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif', default: 'System' }),
    fontSize: 11,
    fontWeight: '600',
  },
  answerRevealLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  answerRevealText: {
    color: '#4338CA',
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
    fontSize: 11.5,
    fontWeight: '700',
  },
  expandLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  expandLinkText: {
    color: '#4338CA',
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
    fontSize: 11.5,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    maxHeight: '80%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  closeBtn: {
    padding: 6,
    backgroundColor: 'rgba(100,100,100,0.1)',
    borderRadius: 16,
  },
  modalScroll: {
    flexGrow: 0,
  },
  modalFrontText: {
    fontSize: 18,
    lineHeight: 26,
    marginBottom: 16,
  },
  modalDivider: {
    height: 1,
    width: '100%',
    marginBottom: 16,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 24,
  },
  loadingText: {
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
    fontSize: 13,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 24,
  },
  errorText: {
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
    fontSize: 13,
  },
  topicBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  topicText: {
    fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  modalBackText: {
    fontSize: 15,
    lineHeight: 24,
  },
});
