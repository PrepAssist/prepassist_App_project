import Feather from 'react-native-vector-icons/Feather';

import { useRoute, useNavigation } from '@react-navigation/native';
import React, { useMemo } from "react";
import { Platform, ScrollView, StyleSheet, Text, View, Image, TouchableOpacity } from "react-native";

import { Card, Pill, ProgressBar } from "@/components/ui";
import { useApp } from "@/contexts/AppContext";
import { useColors } from "@/hooks/useColors";

const RUBRIC_LABELS: Record<string, string> = {
  structure: "Structure & Flow",
  content: "Content Depth",
  relevance: "Relevance",
  presentation: "Presentation",
  valueAddition: "Value Addition",
};

export default function MainsResultScreen() {
  const colors = useColors();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const id = route.params?.id;
  const { evaluations } = useApp();
  const e = useMemo(() => evaluations.find((x) => x.id === id), [evaluations, id]);

  if (!e) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, paddingHorizontal: 20, paddingTop: 40 }}>
        {Platform.OS !== 'ios' && (
        <TouchableOpacity
          onPress={() => {
            if (navigation?.canGoBack && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Tabs');
            }
          }}
          style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, marginBottom: 16 }}
        >
          <Feather name="arrow-left" size={20} color={colors.foreground} />
        </TouchableOpacity>
        )}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", marginTop: -60 }}>
          <Text style={{ color: colors.mutedForeground }}>Evaluation not found.</Text>
        </View>
      </View>
    );
  }

  const safeMax = e.maxScore || 100;
  let displayScore = e.totalScore;
  if (Number.isNaN(displayScore) || displayScore == null) {
    displayScore = 0;
  } else if (safeMax !== 100 && safeMax > 0) {
    displayScore = Math.round((displayScore / safeMax) * 100);
  }

  const pct = displayScore;
  const grade =
    pct >= 75 ? "A" : pct >= 65 ? "B+" : pct >= 55 ? "B" : pct >= 45 ? "C" : "D";
  const gradeColor =
    pct >= 65 ? colors.success : pct >= 50 ? colors.warning : colors.destructive;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 30 }}>
      <View style={{ paddingHorizontal: 20, paddingVertical: 12 }}>
        {Platform.OS !== 'ios' && (
        <TouchableOpacity
          onPress={() => {
            if (navigation?.canGoBack && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Tabs');
            }
          }}
          style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}
        >
          <Feather name="arrow-left" size={20} color={colors.foreground} />
        </TouchableOpacity>
        )}
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 16 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Score hero */}
      <Card>
        <View style={{ alignItems: "center", paddingVertical: 12 }}>
          <Pill
            label={e.paper}
            color={colors.primary}
            background={colors.primary + "12"}
          />
          <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 16, gap: 4 }}>
            <Text
              style={{
                color: colors.foreground,
                fontSize: 64,
                letterSpacing: -2,
                lineHeight: 64,
              }}
            >
              {displayScore}
            </Text>
            <Text
              style={{
                color: colors.mutedForeground,
                fontSize: 18,
                marginBottom: 10,
              }}
            >
              / 100
            </Text>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              marginTop: 6,
            }}
          >
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: gradeColor + "18",
              }}
            >
              <Text
                style={{
                  color: gradeColor,
                  fontSize: 14,
                }}
              >
                Grade {grade}
              </Text>
            </View>
            <Text
              style={{
                color: colors.mutedForeground,
                fontSize: 13,
              }}
            >
              {Math.round(pct)}% · {e.wordCount} words
            </Text>
          </View>
        </View>
      </Card>

      {/* Question */}
      <Card>
        <Text
          style={{
            color: colors.mutedForeground,
            fontSize: 11,
            letterSpacing: 0.6,
            marginBottom: 8,
          }}
        >
          QUESTION
        </Text>
        <Text
          style={{
            color: colors.foreground,
            fontSize: 15,
            lineHeight: 22,
          }}
        >
          {e.question}
        </Text>
      </Card>

      {/* Image */}
      {e.imageUri && (
        <Card padded={false}>
          <Image
            source={{ uri: e.imageUri }}
            style={{ width: "100%", height: 240, borderRadius: 20 }}
            resizeMode="cover"
          />
        </Card>
      )}

      {/* Rubric breakdown */}
      <Card>
        <Text
          style={{
            color: colors.foreground,
            fontSize: 16,
            marginBottom: 14,
            letterSpacing: -0.2,
          }}
        >
          Rubric breakdown
        </Text>
        {Object.entries(e.scores).map(([k, v], idx, arr) => (
          <View
            key={k}
            style={{ marginBottom: idx === arr.length - 1 ? 0 : 14 }}
          >
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                marginBottom: 6,
              }}
            >
              <Text
                style={{
                  color: colors.foreground,
                  fontSize: 13,
                }}
              >
                {RUBRIC_LABELS[k] ?? k}
              </Text>
              <Text
                style={{
                  color: colors.foreground,
                  fontSize: 13,
                }}
              >
                {v}
                <Text
                  style={{
                    color: colors.mutedForeground,
                    }}
                >
                  /10
                </Text>
              </Text>
            </View>
            <ProgressBar
              value={v}
              max={10}
              color={
                v >= 7.5
                  ? colors.success
                  : v >= 6
                    ? colors.primary
                    : colors.warning
              }
            />
          </View>
        ))}
      </Card>

      {/* Feedback */}
      <Card>
        <Text
          style={{
            color: colors.foreground,
            fontSize: 16,
            marginBottom: 12,
            letterSpacing: -0.2,
          }}
        >
          Examiner feedback
        </Text>
        <View style={{ gap: 12 }}>
          {e.feedback.map((f, i) => (
            <View key={i} style={styles.feedbackRow}>
              <View
                style={[
                  styles.bullet,
                  { backgroundColor: colors.primary + "18" },
                ]}
              >
                <Feather name="check" size={12} color={colors.primary} />
              </View>
              <Text
                style={{
                  flex: 1,
                  color: colors.foreground,
                  fontSize: 13.5,
                  lineHeight: 20,
                }}
              >
                {f}
              </Text>
            </View>
          ))}
        </View>
      </Card>

      {/* Model answer hint */}
      <Card style={{ backgroundColor: colors.primary + "08", borderColor: colors.primary + "30" }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            marginBottom: 8,
          }}
        >
          <Feather name="star" size={16} color={colors.primary} />
          <Text
            style={{
              color: colors.primary,
              fontSize: 13,
              letterSpacing: 0.2,
              textTransform: "uppercase",
            }}
          >
            Ranker insight
          </Text>
        </View>
        <Text
          style={{
            color: colors.foreground,
            fontSize: 14,
            lineHeight: 21,
          }}
        >
          {e.modelAnswerHint}
        </Text>
      </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  feedbackRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
  },
  bullet: {
    width: 22,
    height: 22,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
});
