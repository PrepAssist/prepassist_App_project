import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from "react-native-haptic-feedback";
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger("impactLight"), notificationAsync: () => ReactNativeHapticFeedback.trigger("notificationSuccess"), selectionAsync: () => ReactNativeHapticFeedback.trigger("selection") };
import { LinearGradient } from 'react-native-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { SectionHeader } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { fetchFlashcards, Flashcard } from "@/lib/flashcards";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const CARD_W = Math.max(280, Math.min(SCREEN_WIDTH - 64, 315));
const CARD_H = 185;

type Language = "English" | "Hindi";

function FlipCard({ card, onExpand }: { card: Flashcard; onExpand: (card: Flashcard, color: string) => void }) {
  const colors = useColors();
  const [flipped, setFlipped] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;

  const frontRotate = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "180deg"],
  });
  const backRotate = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ["180deg", "360deg"],
  });

  function flip() {
    Haptics.impactAsync();
    const target = flipped ? 0 : 1;
    setFlipped(!flipped);
    Animated.spring(anim, {
      toValue: target,
      friction: 7,
      tension: 40,
      useNativeDriver: true,
    }).start();
  }

  const topicColors: Record<string, [string, string]> = {
    Polity: ["#4F39F6", "#5B8DEF"],
    History: ["#8B5CF6", "#EC4899"],
    Geography: ["#10B981", "#06B6D4"],
    Economy: ["#F59E0B", "#EF4444"],
    Environment: ["#10B981", "#84CC16"],
    "Art & Culture": ["#EC4899", "#8B5CF6"],
    "Science & Tech": ["#06B6D4", "#4F39F6"],
  };
  const [g1, g2] = topicColors[card.topic] ?? ["#4F39F6", "#06B6D4"];

  return (
    <View style={s.cardWrapper}>
      {/* Front face */}
      <Animated.View
        style={[
          s.face,
          {
            transform: [{ perspective: 1200 }, { rotateY: frontRotate }],
            backfaceVisibility: "hidden",
            zIndex: flipped ? 0 : 1,
          },
        ]}
      >
        <Pressable onPress={flip} style={{ flex: 1, width: "100%", height: "100%", borderRadius: 20, overflow: "hidden" }}>
          <LinearGradient
            colors={[g1, g2]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={s.faceGradient}
          >
            {/* Topic + hint */}
            <View style={s.faceTop}>
              <View style={s.topicBadge}>
                <Text style={s.topicText} numberOfLines={1}>{card.topic}</Text>
              </View>
              <View style={s.tapHint}>
                <Feather name="refresh-cw" size={11} color="rgba(255,255,255,0.7)" />
                <Text style={s.tapHintText}>Tap to reveal</Text>
              </View>
            </View>

            {/* Question */}
            <Text style={s.frontText} numberOfLines={4}>
              {card.frontText}
            </Text>
          </LinearGradient>
        </Pressable>
      </Animated.View>

      {/* Back face */}
      <Animated.View
        style={[
          s.face,
          {
            transform: [{ perspective: 1200 }, { rotateY: backRotate }],
            backfaceVisibility: "hidden",
            position: "absolute",
            top: 0,
            left: 0,
            zIndex: flipped ? 1 : 0,
          },
        ]}
      >
        <View style={[s.faceGradient, s.backFace]}>
          <Pressable onPress={flip} style={{ flex: 1, width: "100%", height: "100%", zIndex: 1, borderRadius: 20, overflow: "hidden" }}>
            {/* Back header */}
            <View style={s.faceTop}>
              <View style={[s.topicBadge, { backgroundColor: g1 + "30", borderColor: g1 + "60", borderWidth: 1 }]}>
                <Text style={[s.topicText, { color: g1 }]} numberOfLines={1}>{card.topic}</Text>
              </View>
              <View style={s.tapHint}>
                <Feather name="refresh-cw" size={11} color="#94A3B8" />
                <Text style={[s.tapHintText, { color: "#94A3B8" }]}>Question</Text>
              </View>
            </View>

            {/* Answer */}
            <Text style={s.backText} numberOfLines={4}>
              {card.backText}
            </Text>
          </Pressable>

          {/* Bottom Actions */}
          <View style={{ zIndex: 2, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
            <View style={[s.backAccent, { backgroundColor: g1, marginTop: 0 }]} />
            <TouchableOpacity onPress={() => onExpand(card, g1)} style={s.readMoreBtn}>
              <Text style={[s.readMoreText, { color: g1 }]}>Read Full</Text>
              <Feather name="maximize-2" size={12} color={g1} />
            </TouchableOpacity>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

export default function FlashcardCarousel() {
  const colors = useColors();
  const [language, setLanguage] = useState<Language>("English");
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [expandedCard, setExpandedCard] = useState<{ card: Flashcard; color: string } | null>(null);

  const fetchCards = useCallback(async (lang: Language) => {
    setLoading(true);
    setError(false);
    try {
      const data = await fetchFlashcards(lang, 10);
      if (!data || data.length === 0) {
        setError(true);
      } else {
        setCards(data);
        setError(false);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCards(language);
  }, [language, fetchCards]);

  if (!loading && !error && cards.length === 0) return null;

  return (
    <View style={{ marginTop: 24 }}>
      {/* Header row with language toggle */}
      <View style={s.sectionRow}>
        <Text
          style={{
            flex: 1,
            color: colors.foreground,
            fontSize: 18,
            letterSpacing: -0.3,
          }}
        >
          Daily Flashcards
        </Text>
        <View style={[s.langToggle, { borderColor: colors.border }]}>
          {(["English", "Hindi"] as Language[]).map((lang) => (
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
                      language === lang ? "#fff" : colors.mutedForeground,
                  },
                ]}
              >
                {lang === "English" ? "EN" : "हि"}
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

      <Text style={[s.hint, { color: colors.mutedForeground }]}>
        Tap any card to flip it
      </Text>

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
                  <View style={[s.topicBadge, { backgroundColor: expandedCard.color + "30", borderColor: expandedCard.color + "60", borderWidth: 1 }]}>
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
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  langToggle: {
    flexDirection: "row",
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
  },
  langBtn: {
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  langBtnText: {
    fontSize: 12,
    },
  listContent: {
    paddingLeft: 20,
    paddingRight: 20,
    gap: 12,
  },
  cardWrapper: {
    width: CARD_W,
    height: CARD_H,
  },
  face: {
    width: CARD_W,
    height: CARD_H,
    borderRadius: 20,
    overflow: "hidden",
  },
  faceGradient: {
    flex: 1,
    width: "100%",
    height: "100%",
    padding: 14,
    paddingHorizontal: 16,
    borderRadius: 20,
    justifyContent: "flex-start",
    gap: 10,
    overflow: "hidden",
  },
  backFace: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  faceTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    gap: 6,
    marginBottom: 6,
  },
  topicBadge: {
    backgroundColor: "rgba(255,255,255,0.22)",
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 1,
  },
  topicText: {
    color: "#fff",
    fontSize: 10,
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  tapHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    flexShrink: 0,
  },
  tapHintText: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 10,
  },
  frontText: {
    color: "#fff",
    fontSize: 14,
    lineHeight: 20,
    width: "100%",
    alignSelf: "stretch",
    marginTop: 4,
  },
  backText: {
    color: "#1E293B",
    fontSize: 13,
    lineHeight: 18,
    width: "100%",
    alignSelf: "stretch",
  },
  backAccent: {
    height: 3,
    borderRadius: 2,
    width: 32,
    marginTop: 8,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 20,
    height: CARD_H,
  },
  loadingText: {
    fontSize: 14,
    },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 20,
    height: 56,
  },
  errorText: {
    fontSize: 13,
    flex: 1,
  },
  hint: {
    fontSize: 11,
    textAlign: "center",
    marginTop: 8,
    marginBottom: 4,
  },
  readMoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: "rgba(100,100,100,0.05)",
    borderRadius: 12,
  },
  readMoreText: {
    fontSize: 11,
    textTransform: "uppercase",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContent: {
    width: "100%",
    maxHeight: "80%",
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  closeBtn: {
    padding: 6,
    backgroundColor: "rgba(100,100,100,0.1)",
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
    width: "100%",
    marginBottom: 16,
  },
  modalBackText: {
    fontSize: 15,
    lineHeight: 24,
  },
});
