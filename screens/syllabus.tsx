import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Dimensions,
  Modal,
  Platform,
  ActivityIndicator,
  StatusBar,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from "react-native-vector-icons/Feather";
import LinearGradient from "react-native-linear-gradient";
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from "react-native-svg";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/contexts/AuthContext";
import {
  fetchAllUpscKeywords,
  fetchUserKeywordAttendanceMap,
  subscribeUserKeywordAttendance,
  fetchAssociatedQuestionsForKeyword,
  AssociatedQuestionItem,
  getMasteryDetails,
  UPSCKeyword,
  UserKeywordAttendance,
} from "@/lib/keywords";
import ReactNativeHapticFeedback from "react-native-haptic-feedback";

const Haptics = {
  impactAsync: () => {
    try {
      ReactNativeHapticFeedback.trigger("impactLight");
    } catch (e) {}
  },
  notificationAsync: () => {
    try {
      ReactNativeHapticFeedback.trigger("notificationSuccess");
    } catch (e) {}
  },
  selectionAsync: () => {
    try {
      ReactNativeHapticFeedback.trigger("selection");
    } catch (e) {}
  },
};

const { width } = Dimensions.get("window");

export interface KeywordItem {
  id: string;
  name: string;
  keyword: string;
  topic?: string;
  paper?: "GS1" | "GS2" | "GS3" | "GS4" | "General";
  category?: string;
  totalOccurrences: number; // total available questions
  totalPrelimsCount: number; // total in Prelims Bank
  totalMainsCount: number; // total in Mains Bank
  totalQuizSeriesCount?: number;
  isHighYield?: boolean;
  groupTag?: string;
  rawItems?: KeywordItem[];
}

interface KeywordGroup {
  id: string;
  name: string;
  items: KeywordItem[];
  totalSolved: number;
  totalAvailable: number;
  isAttempted: boolean;
  paper: string;
}

const CATEGORIES = [
  "All",
  "History",
  "Polity",
  "Economy",
  "Environment",
  "Art & Culture",
  "Geography",
  "Ethics",
] as const;

const PAPERS = ["All", "GS1", "GS2", "GS3", "GS4"] as const;

// ─── COLOR COMBINATIONS (Exact PrepAssist Dashboard Theme) ─────────
const THEME = {
  bg: "#fff9f2",
  card: "#fdfbf7",
  cardHover: "#f3efe9",
  cardSecondary: "#f9f7f4",
  border: "#e5e0d8",
  borderLight: "rgba(229, 224, 216, 0.6)",
  textDark: "#2a2a2a",
  textMuted: "#8b5a2b",
  primary: "#f97316",
  primaryLight: "rgba(249, 115, 22, 0.12)",
  emerald: "#10b981",
  emeraldText: "#059669",
  emeraldBg: "#f2f8f5",
  rose: "#f43f5e",
  roseText: "#e11d48",
  roseBg: "#fdf2f2",
  amber: "#f59e0b",
  amberText: "#d97706",
  amberBg: "rgba(245, 158, 11, 0.1)",
  indigo: "#6366f1",
  indigoText: "#4f46e5",
  indigoBg: "rgba(99, 102, 241, 0.1)",
  purple: "#a855f7",
  purpleText: "#7c3aed",
  purpleBg: "rgba(168, 85, 247, 0.1)",
  cyan: "#06b6d4",
  cyanText: "#0891b2",
};

export default function SyllabusScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  // Data states
  const [allKeywords, setAllKeywords] = useState<KeywordItem[]>([]);
  const [userAttendance, setUserAttendance] = useState<Record<string, UserKeywordAttendance>>({});
  const [isLoading, setIsLoading] = useState(true);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPaper, setSelectedPaper] = useState<string>("All");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [filterCoverage, setFilterCoverage] = useState<"all" | "covered" | "pending" | "unattempted">("all");
  const [visibleCount, setVisibleCount] = useState(24);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  // Selected Detail Modal state
  const [selectedKeyword, setSelectedKeyword] = useState<KeywordItem | null>(null);
  const [associatedQuestions, setAssociatedQuestions] = useState<AssociatedQuestionItem[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionFilter, setQuestionFilter] = useState<"all" | "prelims" | "quiz" | "mains">("all");

  // 1. Fetch syllabus keywords once on mount & calculate occurrences identically to website
  useEffect(() => {
    let isMounted = true;
    async function loadKeywords() {
      try {
        setIsLoading(true);
        const firestoreKws = await fetchAllUpscKeywords();
        if (isMounted) {
          if (firestoreKws && firestoreKws.length > 0) {
            const mapped: KeywordItem[] = firestoreKws.map((k) => {
              const occ =
                (k.totalPrelimsCount || 0) +
                  (k.totalMainsCount || 0) +
                  ((k as any).totalQuizSeriesCount || 0) ||
                k.totalOccurrences ||
                1;
              return {
                id: k.id,
                name: k.keyword,
                keyword: k.keyword,
                topic: (k as any).topic || k.keyword || "General Topic",
                paper: (k.paper as any) || "General",
                category: k.category || "General",
                totalOccurrences: occ,
                totalPrelimsCount: k.totalPrelimsCount || 0,
                totalMainsCount: k.totalMainsCount || 0,
                totalQuizSeriesCount: (k as any).totalQuizSeriesCount || 0,
                groupTag: (k as any).groupTag || undefined,
                isHighYield: k.isHighYield,
              };
            });
            setAllKeywords(mapped);
          } else {
            setAllKeywords([]);
          }
        }
      } catch (err) {
        console.error("Error loading syllabus keywords:", err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    loadKeywords();
    return () => {
      isMounted = false;
    };
  }, []);

  // 2. Real-time live synchronization for user keyword attendance
  useEffect(() => {
    if (!user?.uid) {
      setUserAttendance({});
      return;
    }
    const unsubscribe = subscribeUserKeywordAttendance(user.uid, (attMap) => {
      setUserAttendance(attMap);
    });
    return () => {
      unsubscribe();
    };
  }, [user?.uid]);

  // Fetch associated questions when modal keyword opens
  useEffect(() => {
    if (!selectedKeyword) {
      setAssociatedQuestions([]);
      return;
    }
    let isMounted = true;
    setLoadingQuestions(true);
    setQuestionFilter("all");
    fetchAssociatedQuestionsForKeyword(selectedKeyword.name, selectedKeyword.topic || selectedKeyword.name)
      .then((items) => {
        if (isMounted) {
          setAssociatedQuestions(items);
          setLoadingQuestions(false);
        }
      })
      .catch((err) => {
        console.error("Error fetching associated questions:", err);
        if (isMounted) setLoadingQuestions(false);
      });
    return () => {
      isMounted = false;
    };
  }, [selectedKeyword]);

  // Toggle group expansion
  const toggleGroup = (groupId: string) => {
    Haptics.selectionAsync();
    setExpandedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  // Filter computation (matches Website 1-to-1)
  const filteredKeywords = useMemo(() => {
    return allKeywords.filter((k) => {
      const stats = userAttendance[k.id];
      const totalSolved = stats
        ? (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
          (stats.aiPrelimsAttended || 0) +
          (stats.quizSeriesAttended || 0) +
          (stats.mainsAttended || 0)
        : 0;
      const avail = k.totalOccurrences || 1;
      const pct = (totalSolved / avail) * 100;

      if (filterCoverage === "covered" && pct < 90) return false;
      if (filterCoverage === "pending" && (totalSolved === 0 || pct >= 90)) return false;
      if (filterCoverage === "unattempted" && totalSolved > 0) return false;

      const matchesCategory = selectedCategory === "All" || k.category === selectedCategory;
      const matchesPaper = selectedPaper === "All" || k.paper === selectedPaper;

      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        k.name.toLowerCase().includes(q) ||
        (k.topic && k.topic.toLowerCase().includes(q)) ||
        (k.category && k.category.toLowerCase().includes(q)) ||
        k.id.includes(q.replace(/\s+/g, "-"));

      return matchesCategory && matchesPaper && matchesSearch;
    });
  }, [allKeywords, searchQuery, selectedPaper, selectedCategory, filterCoverage, userAttendance]);

  // Group keywords into 2-stage Subtopics + Accordion Groups (Exact Website Mirror)
  const groupedKeywords = useMemo(() => {
    // 1. Group raw keywords by Subtopic first
    const topicGroups: Record<string, KeywordItem> = {};

    filteredKeywords.forEach((item: KeywordItem) => {
      const topicName = item.topic || item.name;

      if (!topicGroups[topicName]) {
        topicGroups[topicName] = {
          id: "topic-" + topicName.toLowerCase().replace(/[^a-z0-9]/g, "-"),
          name: topicName,
          keyword: topicName,
          paper: item.paper,
          category: item.category,
          totalOccurrences: 0,
          totalPrelimsCount: 0,
          totalMainsCount: 0,
          totalQuizSeriesCount: 0,
          groupTag: item.groupTag || "#General",
          rawItems: [],
        };
      }

      topicGroups[topicName].totalOccurrences += item.totalOccurrences || 0;
      topicGroups[topicName].totalPrelimsCount += item.totalPrelimsCount || 0;
      topicGroups[topicName].totalMainsCount += item.totalMainsCount || 0;
      topicGroups[topicName].totalQuizSeriesCount =
        (topicGroups[topicName].totalQuizSeriesCount || 0) + (item.totalQuizSeriesCount || 0);
      topicGroups[topicName].rawItems!.push(item);
    });

    // 2. Group these Subtopics into Accordions by groupTag
    const baseGroups: Record<string, KeywordItem[]> = {};

    Object.values(topicGroups).forEach((topicItem: KeywordItem) => {
      let rawTag = topicItem.groupTag || "#General";
      if (rawTag.startsWith("#")) rawTag = rawTag.substring(1);

      // Format CamelCase with spaces
      const formattedName = rawTag.replace(/([a-z])([A-Z])/g, "$1 $2").trim();
      const groupName = "#" + formattedName;

      if (!baseGroups[groupName]) {
        baseGroups[groupName] = [];
      }
      baseGroups[groupName].push(topicItem);
    });

    // 3. Map into clean Accordion groups
    const finalGroups: KeywordGroup[] = [];

    Object.keys(baseGroups).forEach((groupName) => {
      const items = baseGroups[groupName]!;
      let totalSolved = 0;
      let totalAvailable = 0;
      let isAttempted = false;

      items.forEach((topicItem) => {
        let topicSolved = 0;
        topicItem.rawItems!.forEach((rawItem) => {
          const stats = userAttendance[rawItem.id] || { prelimsAttended: 0, quizSeriesAttended: 0 };
          topicSolved +=
            (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
            (stats.aiPrelimsAttended || 0) +
            (stats.quizSeriesAttended || 0) +
            (stats.mainsAttended || 0);
        });
        const available = Math.max(topicSolved, topicItem.totalOccurrences || 1);
        totalSolved += topicSolved;
        totalAvailable += available;
        if (topicSolved > 0) isAttempted = true;
      });

      finalGroups.push({
        id: groupName,
        name: groupName,
        items,
        totalSolved,
        totalAvailable,
        isAttempted,
        paper: items[0]?.paper || "General",
      });
    });

    return finalGroups.sort((a, b) => b.totalAvailable - a.totalAvailable);
  }, [filteredKeywords, userAttendance]);

  // Metrics summary (Covered >=90%, Pending >0 & <90%, Not Attempted == 0)
  const metrics = useMemo(() => {
    let covered = 0;
    let pending = 0;
    let notAttempted = 0;
    let totalQuestionsSolved = 0;
    let totalAvailableInBank = 0;

    allKeywords.forEach((k) => {
      const avail = k.totalOccurrences || 1;
      totalAvailableInBank += avail;
      const stats = userAttendance[k.id];
      const total = stats
        ? (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
          (stats.aiPrelimsAttended || 0) +
          (stats.quizSeriesAttended || 0) +
          (stats.mainsAttended || 0)
        : 0;

      totalQuestionsSolved += total;
      const pct = (total / avail) * 100;
      if (pct >= 90) {
        covered += 1;
      } else if (total > 0) {
        pending += 1;
      } else {
        notAttempted += 1;
      }
    });

    const total = allKeywords.length;
    const coveragePct = total > 0 ? Math.round((covered / total) * 100) : 0;

    return {
      total,
      covered,
      pending,
      notAttempted,
      attempted: covered,
      unattempted: notAttempted,
      totalQuestionsSolved,
      totalAvailableInBank,
      coveragePct,
    };
  }, [allKeywords, userAttendance]);

  // Paper Color details helper
  const getPaperColorDetails = useCallback((paper?: string) => {
    switch (paper) {
      case "GS1":
        return {
          badgeBg: "rgba(244, 63, 94, 0.12)",
          borderColor: "rgba(244, 63, 94, 0.28)",
          textColor: "#fb7185",
          dotColor: "#f43f5e",
          gradient: ["#f43f5e", "#ef4444"],
        };
      case "GS2":
        return {
          badgeBg: "rgba(245, 158, 11, 0.12)",
          borderColor: "rgba(245, 158, 11, 0.28)",
          textColor: "#fbbf24",
          dotColor: "#f59e0b",
          gradient: ["#f59e0b", "#f97316"],
        };
      case "GS3":
        return {
          badgeBg: "rgba(16, 185, 129, 0.12)",
          borderColor: "rgba(16, 185, 129, 0.28)",
          textColor: "#34d399",
          dotColor: "#10b981",
          gradient: ["#10b981", "#14b8a6"],
        };
      case "GS4":
        return {
          badgeBg: "rgba(168, 85, 247, 0.12)",
          borderColor: "rgba(168, 85, 247, 0.28)",
          textColor: "#c084fc",
          dotColor: "#a855f7",
          gradient: ["#a855f7", "#6366f1"],
        };
      default:
        return {
          badgeBg: "rgba(99, 102, 241, 0.12)",
          borderColor: "rgba(99, 102, 241, 0.28)",
          textColor: "#a5b4fc",
          dotColor: "#6366f1",
          gradient: ["#6366f1", "#4f46e5"],
        };
    }
  }, []);

  const getRatioBadgeTheme = useCallback((solved: number, total: number) => {
    const pct = total > 0 ? (solved / total) * 100 : 0;
    if (pct >= 90) {
      return {
        bg: THEME.emeraldBg,
        border: "rgba(16, 185, 129, 0.25)",
        text: THEME.emeraldText,
        dot: THEME.emerald,
      };
    }
    if (solved > 0) {
      return {
        bg: "rgba(239, 68, 68, 0.08)",
        border: "rgba(239, 68, 68, 0.25)",
        text: "#dc2626",
        dot: "#ef4444",
      };
    }
    return {
      bg: "#f1f5f9",
      border: "#cbd5e1",
      text: "#64748b",
      dot: "#94a3b8",
    };
  }, []);

  // Modal metrics computation across raw subtopic items
  const modalData = useMemo(() => {
    if (!selectedKeyword) return null;

    let prelimsBank = 0;
    let aiPrelims = 0;
    let quizSeries = 0;
    let mains = 0;

    if (selectedKeyword.rawItems && selectedKeyword.rawItems.length > 0) {
      selectedKeyword.rawItems.forEach((rawItem) => {
        const stats = userAttendance[rawItem.id] || {};
        prelimsBank += (stats.prelimsUnlimitedAttended ?? stats.prelimsAttended ?? 0);
        aiPrelims += (stats.aiPrelimsAttended ?? 0);
        quizSeries += (stats.quizSeriesAttended ?? 0);
        mains += (stats.mainsAttended ?? 0);
      });
    } else {
      const stats = userAttendance[selectedKeyword.id] || {};
      prelimsBank = stats.prelimsUnlimitedAttended ?? stats.prelimsAttended ?? 0;
      aiPrelims = stats.aiPrelimsAttended ?? 0;
      quizSeries = stats.quizSeriesAttended ?? 0;
      mains = stats.mainsAttended ?? 0;
    }

    const totalSolved = prelimsBank + aiPrelims + quizSeries + mains;
    const totalAvailable = Math.max(
      totalSolved,
      selectedKeyword.totalOccurrences ||
        (selectedKeyword.totalPrelimsCount || 0) +
          (selectedKeyword.totalMainsCount || 0) +
          (selectedKeyword.totalQuizSeriesCount || 0) ||
        1
    );

    const pending = Math.max(0, totalAvailable - totalSolved);
    const completionPct = Math.min(100, Math.round((totalSolved / totalAvailable) * 100));
    const isAttempted = totalSolved > 0;
    const isCovered = completionPct >= 90;
    const isPending = totalSolved > 0 && completionPct < 90;
    const isNotAttempted = totalSolved === 0;

    const maxChartValue = Math.max(prelimsBank, aiPrelims, quizSeries, mains, 1);

    const unlPct = totalSolved > 0 ? Math.round((prelimsBank / totalSolved) * 100) : 0;
    const aiPct = totalSolved > 0 ? Math.round((aiPrelims / totalSolved) * 100) : 0;
    const quizPct = totalSolved > 0 ? Math.round((quizSeries / totalSolved) * 100) : 0;
    const mainsPct = totalSolved > 0 ? Math.round((mains / totalSolved) * 100) : 0;

    const mastery = getMasteryDetails(totalSolved, totalAvailable);
    const colorsScheme = getPaperColorDetails(selectedKeyword.paper);

    return {
      prelimsBank,
      aiPrelims,
      quizSeries,
      mains,
      totalSolved,
      totalAvailable,
      pending,
      completionPct,
      isAttempted,
      isCovered,
      isPending,
      isNotAttempted,
      maxChartValue,
      unlPct,
      aiPct,
      quizPct,
      mainsPct,
      mastery,
      colorsScheme,
    };
  }, [selectedKeyword, userAttendance, getPaperColorDetails]);

  const filteredQuestionsList = useMemo(() => {
    if (questionFilter === "prelims") {
      return associatedQuestions.filter((q) => q.source === "prelims_bank");
    }
    if (questionFilter === "quiz") {
      return associatedQuestions.filter((q) => q.source === "quiz_series");
    }
    if (questionFilter === "mains") {
      return associatedQuestions.filter((q) => q.source === "mains_bank");
    }
    return associatedQuestions;
  }, [associatedQuestions, questionFilter]);

  const isFiltered =
    selectedPaper !== "All" ||
    selectedCategory !== "All" ||
    filterCoverage !== "all" ||
    searchQuery.trim().length > 0;

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.root, { justifyContent: "center", alignItems: "center" }]}>
        <StatusBar barStyle="dark-content" backgroundColor={THEME.bg} />
        <ActivityIndicator size="large" color={THEME.primary} />
        <Text style={styles.loadingText}>Mapping Syllabus Matrix...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <StatusBar barStyle="dark-content" backgroundColor={THEME.bg} />

      {/* Header bar */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync();
            if (navigation?.canGoBack && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate("Tabs", { screen: "Menu" });
            }
          }}
          style={styles.backBtn}
        >
          <Feather name="arrow-left" size={20} color={THEME.textDark} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Syllabus Matrix</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
        {/* 1. HERO BANNER */}
        <View style={styles.heroCard}>
          <View style={styles.heroTitleRow}>
            <View style={styles.heroIconBox}>
              <Feather name="layers" size={22} color={THEME.indigo} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroMainTitle}>Syllabus Matrix</Text>
              <Text style={styles.heroSubText}>
                An interactive diagnostic tool mapping syllabus concepts to database counts with live ratios.
              </Text>
            </View>
          </View>

          {/* 5 Responsive Stat Cards in 2x2 Grid + Bottom Full Width */}
          <View style={styles.statGrid}>
            {/* Row 1 */}
            <View style={styles.statRow}>
              {/* Total Topics */}
              <View style={styles.statCard}>
                <Text style={styles.statCardValue}>{metrics.total}</Text>
                <Text style={styles.statCardLabel}>TOTAL TOPICS</Text>
              </View>

              {/* Covered */}
              <View style={[styles.statCard, { backgroundColor: THEME.emeraldBg, borderColor: "rgba(16, 185, 129, 0.25)" }]}>
                <Text style={[styles.statCardValue, { color: THEME.emeraldText }]}>{metrics.covered}</Text>
                <View style={styles.statCardLabelRow}>
                  <View style={[styles.statusDot, { backgroundColor: THEME.emerald }]} />
                  <Text style={[styles.statCardLabel, { color: THEME.emeraldText }]}>COVERED</Text>
                </View>
              </View>
            </View>

            {/* Row 2 */}
            <View style={styles.statRow}>
              {/* Pending */}
              <View style={[styles.statCard, { backgroundColor: "rgba(239, 68, 68, 0.08)", borderColor: "rgba(239, 68, 68, 0.25)" }]}>
                <Text style={[styles.statCardValue, { color: "#dc2626" }]}>{metrics.pending}</Text>
                <View style={styles.statCardLabelRow}>
                  <View style={[styles.statusDot, { backgroundColor: "#ef4444" }]} />
                  <Text style={[styles.statCardLabel, { color: "#dc2626" }]}>PENDING</Text>
                </View>
              </View>

              {/* Not Attempted */}
              <View style={[styles.statCard, { backgroundColor: "#f1f5f9", borderColor: "#cbd5e1" }]}>
                <Text style={[styles.statCardValue, { color: "#64748b" }]}>{metrics.notAttempted}</Text>
                <View style={styles.statCardLabelRow}>
                  <View style={[styles.statusDot, { backgroundColor: "#94a3b8" }]} />
                  <Text style={[styles.statCardLabel, { color: "#64748b" }]}>NOT ATTEMPTED</Text>
                </View>
              </View>
            </View>

            {/* Row 3: Topic-Wise Questions Full Width */}
            <View style={styles.statCardFull}>
              <Text style={[styles.statCardValue, { color: THEME.textMuted, fontSize: 16 }]}>
                {metrics.totalQuestionsSolved} / {metrics.totalAvailableInBank}
              </Text>
              <View style={styles.statCardLabelRow}>
                <View style={[styles.statusDot, { backgroundColor: THEME.amber }]} />
                <Text style={styles.statCardLabel}>TOPIC-WISE QUESTIONS</Text>
              </View>
            </View>
          </View>
        </View>

        {/* 2. FILTER & SEARCH COMMAND CENTER */}
        <View style={styles.filterSection}>
          {/* Search Input */}
          <View style={styles.searchWrap}>
            <Feather name="search" size={16} color={THEME.textMuted} style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              placeholder="Filter syllabus tags (e.g. basic structure, inflation)..."
              placeholderTextColor={THEME.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery("")} style={styles.searchClearBtn}>
                <Feather name="x" size={14} color={THEME.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          {/* Status Filter Pills */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterPillsRow}>
            {(["all", "covered", "pending", "unattempted"] as const).map((st) => {
              const active = filterCoverage === st;
              const label =
                st === "all"
                  ? `All (${metrics.total})`
                  : st === "covered"
                  ? `Covered (${metrics.covered})`
                  : st === "pending"
                  ? `Pending (${metrics.pending})`
                  : `Not Attempted (${metrics.notAttempted})`;

              return (
                <TouchableOpacity
                  key={st}
                  onPress={() => {
                    Haptics.impactAsync();
                    setFilterCoverage(st);
                  }}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* GS Paper Pills */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterPillsRow}>
            {PAPERS.map((paper) => {
              const active = selectedPaper === paper;
              return (
                <TouchableOpacity
                  key={paper}
                  onPress={() => {
                    Haptics.impactAsync();
                    setSelectedPaper(paper);
                  }}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                    {paper === "All" ? "All Papers" : paper}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Categories Horizontal Scroll */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterPillsRow}>
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  onPress={() => {
                    Haptics.impactAsync();
                    setSelectedCategory(cat);
                  }}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                    {cat === "All" ? "All Subjects" : cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Clear Filters button */}
          {isFiltered && (
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync();
                setSelectedCategory("All");
                setSelectedPaper("All");
                setFilterCoverage("all");
                setSearchQuery("");
              }}
              style={styles.clearFiltersBtn}
            >
              <Feather name="refresh-cw" size={12} color={THEME.amberText} style={{ marginRight: 6 }} />
              <Text style={styles.clearFiltersText}>Clear All Filters</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 3. SYLLABUS CONCEPTS (ACCORDION GROUPS) */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeading}>
            SYLLABUS CONCEPTS ({filteredKeywords.length})
          </Text>
          <Text style={styles.sectionSubHeading}>Attempted / Database Total</Text>
        </View>

        {filteredKeywords.length === 0 ? (
          <View style={styles.emptyCard}>
            <Feather name="hash" size={32} color={THEME.textMuted} />
            <Text style={styles.emptyTitle}>No Concepts Found</Text>
            <Text style={styles.emptySub}>Try clearing your search or filters to locate other syllabus items.</Text>
          </View>
        ) : (
          <View style={styles.groupsContainer}>
            {groupedKeywords.slice(0, visibleCount).map((group) => {
              const isExpanded = !!expandedGroups[group.id];

              return (
                <View key={group.id} style={styles.groupCard}>
                  {/* Group Accordion Header */}
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => toggleGroup(group.id)}
                    style={styles.groupHeader}
                  >
                    <View style={styles.groupHeaderLeft}>
                      <Feather
                        name={isExpanded ? "chevron-up" : "chevron-down"}
                        size={16}
                        color={THEME.textMuted}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={styles.groupName} numberOfLines={1}>
                        {group.name}
                      </Text>
                    </View>
                    {(() => {
                      const badgeTheme = getRatioBadgeTheme(group.totalSolved, group.totalAvailable);
                      return (
                        <View
                          style={[
                            styles.ratioBadge,
                            { backgroundColor: badgeTheme.bg, borderColor: badgeTheme.border },
                          ]}
                        >
                          <Text style={[styles.ratioBadgeText, { color: badgeTheme.text }]}>
                            {group.totalSolved}/{group.totalAvailable}
                          </Text>
                        </View>
                      );
                    })()}
                  </TouchableOpacity>

                  {/* Expanded Subtopics List */}
                  {isExpanded && (
                    <View style={styles.subtopicsList}>
                      {group.items.map((item) => {
                        let totalSolved = 0;
                        if (item.rawItems && item.rawItems.length > 0) {
                          item.rawItems.forEach((rawItem) => {
                            const stats = userAttendance[rawItem.id] || {};
                            totalSolved +=
                              (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
                              (stats.aiPrelimsAttended || 0) +
                              (stats.quizSeriesAttended || 0) +
                              (stats.mainsAttended || 0);
                          });
                        } else {
                          const stats = userAttendance[item.id] || {};
                          totalSolved =
                            (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
                            (stats.aiPrelimsAttended || 0) +
                            (stats.quizSeriesAttended || 0) +
                            (stats.mainsAttended || 0);
                        }

                        const totalAvailable = Math.max(totalSolved, item.totalOccurrences || 1);

                        return (
                          <TouchableOpacity
                            key={item.id}
                            activeOpacity={0.7}
                            onPress={() => {
                              Haptics.impactAsync();
                              setSelectedKeyword(item);
                            }}
                            style={styles.keywordRow}
                          >
                            {(() => {
                              const itemTheme = getRatioBadgeTheme(totalSolved, totalAvailable);
                              return (
                                <>
                                  <View style={styles.keywordRowLeft}>
                                    <View
                                      style={[
                                        styles.statusDotSmall,
                                        { backgroundColor: itemTheme.dot },
                                      ]}
                                    />
                                    <Text style={styles.keywordName} numberOfLines={1}>
                                      {item.name}
                                    </Text>
                                  </View>
                                  <View
                                    style={[
                                      styles.ratioBadgeSmall,
                                      { backgroundColor: itemTheme.bg, borderColor: itemTheme.border },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.ratioBadgeTextSmall,
                                        { color: itemTheme.text },
                                      ]}
                                    >
                                      {totalSolved}/{totalAvailable}
                                    </Text>
                                  </View>
                                </>
                              );
                            })()}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}

            {/* Load More Button */}
            {groupedKeywords.length > visibleCount && (
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync();
                  setVisibleCount((c) => c + 24);
                }}
                style={styles.loadMoreBtn}
              >
                <Text style={styles.loadMoreBtnText}>Load More Topics (+24)</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* 4. GS PAPER COVERAGE MATRIX WIDGET */}
        <View style={styles.gsMatrixCard}>
          <View style={styles.gsMatrixHeader}>
            <View>
              <View style={styles.gsMatrixTitleRow}>
                <Feather name="activity" size={16} color={THEME.emerald} style={{ marginRight: 6 }} />
                <Text style={styles.gsMatrixTitle}>GS Paper Coverage Matrix</Text>
              </View>
              <Text style={styles.gsMatrixSub}>Completed syllabus tags per GS paper</Text>
            </View>
            <View style={styles.gsMatrixPctBadge}>
              <Text style={styles.gsMatrixPctBadgeText}>
                {metrics.covered} / {metrics.total} ({metrics.coveragePct}%)
              </Text>
            </View>
          </View>

          <View style={styles.gsPaperList}>
            {[
              {
                paper: "GS1",
                title: "History, Art & Geography",
                colors: ["#f43f5e", "#ef4444"],
                textColor: "#fb7185",
              },
              {
                paper: "GS2",
                title: "Polity, Governance & IR",
                colors: ["#f59e0b", "#f97316"],
                textColor: "#fbbf24",
              },
              {
                paper: "GS3",
                title: "Economy, Environment & Science",
                colors: ["#10b981", "#14b8a6"],
                textColor: "#34d399",
              },
              {
                paper: "GS4",
                title: "Ethics, Integrity & Aptitude",
                colors: ["#a855f7", "#6366f1"],
                textColor: "#c084fc",
              },
            ].map((p) => {
              const paperKws = allKeywords.filter((k) => k.paper === p.paper);
              let paperAttempted = 0;
              paperKws.forEach((k) => {
                const stats = userAttendance[k.id];
                const solved = stats
                  ? (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
                    (stats.aiPrelimsAttended || 0) +
                    (stats.quizSeriesAttended || 0) +
                    (stats.mainsAttended || 0)
                  : 0;
                const avail = k.totalOccurrences || 1;
                if ((solved / avail) * 100 >= 90) paperAttempted++;
              });
              const paperPct = paperKws.length > 0 ? Math.round((paperAttempted / paperKws.length) * 100) : 0;

              return (
                <View key={p.paper} style={styles.gsPaperItem}>
                  <View style={styles.gsPaperItemHeader}>
                    <View style={styles.gsPaperLabelWrap}>
                      <Text style={[styles.gsPaperCode, { color: p.textColor }]}>{p.paper}</Text>
                      <Text style={styles.gsPaperDesc} numberOfLines={1}>
                        {p.title}
                      </Text>
                    </View>
                    <Text style={styles.gsPaperCount}>
                      {paperAttempted}/{paperKws.length} Topics
                    </Text>
                  </View>

                  <View style={styles.gsProgressBarTrack}>
                    <LinearGradient
                      colors={p.colors}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={[styles.gsProgressBarFill, { width: `${Math.max(paperPct, paperAttempted > 0 ? 5 : 0)}%` }]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* 5. INTERACTIVE DETAIL MODAL */}
      {selectedKeyword && modalData && (
        <Modal
          visible={!!selectedKeyword}
          animationType="slide"
          transparent
          onRequestClose={() => setSelectedKeyword(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              {/* Modal Drag Handle */}
              <View style={styles.modalHandle} />

              {/* Modal Top Header */}
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderLeft}>
                  <View
                    style={[
                      styles.modalPaperBadge,
                      { backgroundColor: modalData.colorsScheme.badgeBg, borderColor: modalData.colorsScheme.borderColor },
                    ]}
                  >
                    <Text style={[styles.modalPaperBadgeText, { color: modalData.colorsScheme.textColor }]}>
                      {selectedKeyword.paper || "GS"} • {selectedKeyword.category || "UPSC Core"}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.modalStatusBadge,
                      modalData.isCovered
                        ? { backgroundColor: THEME.emeraldBg, borderColor: "rgba(16, 185, 129, 0.25)" }
                        : modalData.isPending
                        ? { backgroundColor: "rgba(239, 68, 68, 0.08)", borderColor: "rgba(239, 68, 68, 0.25)" }
                        : { backgroundColor: "#f1f5f9", borderColor: "#cbd5e1" },
                    ]}
                  >
                    <View
                      style={[
                        styles.statusDotSmall,
                        {
                          backgroundColor: modalData.isCovered
                            ? THEME.emerald
                            : modalData.isPending
                            ? "#ef4444"
                            : "#94a3b8",
                        },
                      ]}
                    />
                    <Text
                      style={[
                        styles.modalStatusBadgeText,
                        {
                          color: modalData.isCovered
                            ? THEME.emeraldText
                            : modalData.isPending
                            ? "#dc2626"
                            : "#64748b",
                        },
                      ]}
                    >
                      {modalData.isCovered
                        ? "Topic Covered"
                        : modalData.isPending
                        ? "Pending Practice"
                        : "Not Attempted"}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync();
                    setSelectedKeyword(null);
                  }}
                  style={styles.modalCloseBtn}
                >
                  <Feather name="x" size={18} color={THEME.textDark} />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalTitle}>{selectedKeyword.name}</Text>

              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalScroll}>
                {/* CIRCULAR MASTERY & SUMMARY METRIC CARD */}
                <View style={styles.modalMasteryCard}>
                  {/* Circular Gauge */}
                  <View style={styles.modalCircularWrap}>
                    <Svg width={76} height={76} viewBox="0 0 76 76">
                      <Defs>
                        <SvgGradient id="modalMeterGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <Stop offset="0%" stopColor={modalData.isAttempted ? "#10b981" : "#6366f1"} />
                          <Stop offset="100%" stopColor={modalData.isAttempted ? "#06b6d4" : "#8b5cf6"} />
                        </SvgGradient>
                      </Defs>
                      <Circle cx="38" cy="38" r="31" stroke="#e5e0d8" strokeWidth="6" fill="none" />
                      <Circle
                        cx="38"
                        cy="38"
                        r="31"
                        stroke="url(#modalMeterGrad)"
                        strokeWidth="6"
                        strokeDasharray={2 * Math.PI * 31}
                        strokeDashoffset={2 * Math.PI * 31 - (modalData.completionPct / 100) * (2 * Math.PI * 31)}
                        strokeLinecap="round"
                        fill="none"
                        transform="rotate(-90 38 38)"
                      />
                    </Svg>
                    <View style={styles.modalCircularInner}>
                      <Text style={styles.modalCircularPct}>{modalData.completionPct}%</Text>
                      <Text style={styles.modalCircularLabel}>{modalData.isAttempted ? "Coverage" : "Ready"}</Text>
                    </View>
                  </View>

                  {/* Ratio & Details */}
                  <View style={styles.modalMasteryRight}>
                    <Text style={styles.modalMasteryRatio}>
                      <Text style={{ color: modalData.isAttempted ? THEME.emeraldText : THEME.indigoText }}>
                        {modalData.totalSolved}
                      </Text>
                      <Text style={{ color: THEME.textMuted, fontSize: 16 }}> / {modalData.totalAvailable}</Text>
                    </Text>
                    <Text style={styles.modalMasterySub}>Syllabus Drill Count</Text>
                    <View style={styles.modalBadgesRow}>
                      <View style={styles.modalPendingBadge}>
                        <Text style={styles.modalPendingBadgeText}>{modalData.pending} Pending</Text>
                      </View>
                      <View
                        style={[
                          styles.modalTierBadge,
                          {
                            backgroundColor: modalData.mastery.bgColor,
                            borderColor: modalData.mastery.borderColor,
                          },
                        ]}
                      >
                        <Text style={[styles.modalTierBadgeText, { color: modalData.mastery.textColor }]}>
                          {modalData.isAttempted ? modalData.mastery.tier : "Ready"}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* GRAPHICAL REPRESENTATION: 4-MODE COMPARATIVE PILLARS */}
                <View style={styles.modalChartCard}>
                  <View style={styles.modalChartHeader}>
                    <Text style={styles.modalChartTitle}>PRACTICE DISTRIBUTION</Text>
                    <Text style={styles.modalChartTotal}>{modalData.totalSolved} Total Solved</Text>
                  </View>

                  <View style={styles.modalPillarsRow}>
                    {/* Pillar 1: Bank */}
                    <View style={styles.pillarCol}>
                      <Text style={[styles.pillarVal, { color: THEME.indigoText }]}>{modalData.prelimsBank}</Text>
                      <View style={styles.pillarTrack}>
                        <LinearGradient
                          colors={["#4f46e5", "#6366f1"]}
                          style={[
                            styles.pillarFill,
                            { height: `${Math.max((modalData.prelimsBank / modalData.maxChartValue) * 100, 10)}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.pillarLabel}>Bank</Text>
                    </View>

                    {/* Pillar 2: AI Drill */}
                    <View style={styles.pillarCol}>
                      <Text style={[styles.pillarVal, { color: THEME.amberText }]}>{modalData.aiPrelims}</Text>
                      <View style={styles.pillarTrack}>
                        <LinearGradient
                          colors={["#d97706", "#f59e0b"]}
                          style={[
                            styles.pillarFill,
                            { height: `${Math.max((modalData.aiPrelims / modalData.maxChartValue) * 100, 10)}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.pillarLabel}>AI Drill</Text>
                    </View>

                    {/* Pillar 3: Quiz */}
                    <View style={styles.pillarCol}>
                      <Text style={[styles.pillarVal, { color: THEME.emeraldText }]}>{modalData.quizSeries}</Text>
                      <View style={styles.pillarTrack}>
                        <LinearGradient
                          colors={["#059669", "#10b981"]}
                          style={[
                            styles.pillarFill,
                            { height: `${Math.max((modalData.quizSeries / modalData.maxChartValue) * 100, 10)}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.pillarLabel}>Quiz</Text>
                    </View>

                    {/* Pillar 4: Mains */}
                    <View style={styles.pillarCol}>
                      <Text style={[styles.pillarVal, { color: THEME.cyanText }]}>{modalData.mains}</Text>
                      <View style={styles.pillarTrack}>
                        <LinearGradient
                          colors={["#0891b2", "#06b6d4"]}
                          style={[
                            styles.pillarFill,
                            { height: `${Math.max((modalData.mains / modalData.maxChartValue) * 100, 10)}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.pillarLabel}>Mains</Text>
                    </View>
                  </View>

                  {/* Multi-Track Distribution Bar */}
                  <View style={styles.modalMultiTrackWrap}>
                    <View style={styles.modalMultiTrackHeader}>
                      <Text style={styles.modalMultiTrackLabel}>SOLVED RATIOS</Text>
                      <Text style={styles.modalMultiTrackRatios}>
                        {modalData.unlPct}% / {modalData.aiPct}% / {modalData.quizPct}% / {modalData.mainsPct}%
                      </Text>
                    </View>
                    <View style={styles.modalMultiTrackBar}>
                      <View style={{ width: `${modalData.unlPct}%`, backgroundColor: THEME.indigo }} />
                      <View style={{ width: `${modalData.aiPct}%`, backgroundColor: THEME.amber }} />
                      <View style={{ width: `${modalData.quizPct}%`, backgroundColor: THEME.emerald }} />
                      <View style={{ width: `${modalData.mainsPct}%`, backgroundColor: THEME.cyan }} />
                    </View>
                  </View>
                </View>

                {/* DUAL ACTION CTAS: AI Prelims Drill & Mains Portal */}
                <View style={styles.modalActionsRow}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      Haptics.impactAsync();
                      setSelectedKeyword(null);
                      navigation.navigate("AiPrelims", { topic: selectedKeyword.name });
                    }}
                    style={styles.actionBtnOrange}
                  >
                    <Feather name="play" size={14} color="#fff" style={{ marginRight: 6 }} />
                    <Text style={styles.actionBtnOrangeText}>AI Prelims Drill</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      Haptics.impactAsync();
                      setSelectedKeyword(null);
                      navigation.navigate("EvaluateMains", {
                        topic: selectedKeyword.name,
                        prefillPaper: selectedKeyword.paper || "GS-2",
                      });
                    }}
                    style={styles.actionBtnCyan}
                  >
                    <Feather name="edit-3" size={14} color="#fff" style={{ marginRight: 6 }} />
                    <Text style={styles.actionBtnCyanText}>Mains Portal</Text>
                  </TouchableOpacity>
                </View>

                {/* SPEED PRACTICE SPRINT LAUNCHERS */}
                <View style={styles.speedSprintCard}>
                  <View style={styles.speedSprintHeader}>
                    <Text style={styles.speedSprintTitle}>SPEED PRACTICE MATRIX</Text>
                    <Text style={styles.speedSprintBadge}>1-Click Drill</Text>
                  </View>
                  <View style={styles.speedSprintRow}>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => {
                        Haptics.impactAsync();
                        setSelectedKeyword(null);
                        navigation.navigate("AiPrelims", { topic: selectedKeyword.name, count: 5 });
                      }}
                      style={styles.sprintTile}
                    >
                      <View style={styles.sprintTileTop}>
                        <Feather name="zap" size={12} color={THEME.primary} />
                        <Text style={styles.sprintTileTitle}>5-MCQ Sprint</Text>
                      </View>
                      <Text style={styles.sprintTileDesc}>7-Min evaluation</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => {
                        Haptics.impactAsync();
                        setSelectedKeyword(null);
                        navigation.navigate("AiPrelims", { topic: selectedKeyword.name, count: 10 });
                      }}
                      style={styles.sprintTile}
                    >
                      <View style={styles.sprintTileTop}>
                        <Feather name="target" size={12} color={THEME.indigo} />
                        <Text style={styles.sprintTileTitle}>10-MCQ Exam</Text>
                      </View>
                      <Text style={styles.sprintTileDesc}>Comprehensive drill</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* ASSOCIATED QUESTIONS SECTION */}
                <View style={styles.associatedCard}>
                  <View style={styles.associatedHeader}>
                    <View style={styles.associatedTitleRow}>
                      <Feather name="help-circle" size={14} color={THEME.primary} style={{ marginRight: 6 }} />
                      <Text style={styles.associatedTitle}>Associated Questions</Text>
                    </View>
                    <Text style={styles.associatedCountBadge}>{associatedQuestions.length} Available</Text>
                  </View>

                  {/* Question Filter Tabs */}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.qFilterTabsRow}>
                    {(["all", "prelims", "quiz", "mains"] as const).map((tab) => {
                      const active = questionFilter === tab;
                      const count =
                        tab === "all"
                          ? associatedQuestions.length
                          : tab === "prelims"
                          ? associatedQuestions.filter((q) => q.source === "prelims_bank").length
                          : tab === "quiz"
                          ? associatedQuestions.filter((q) => q.source === "quiz_series").length
                          : associatedQuestions.filter((q) => q.source === "mains_bank").length;

                      const label =
                        tab === "all"
                          ? `All (${count})`
                          : tab === "prelims"
                          ? `Prelims Bank (${count})`
                          : tab === "quiz"
                          ? `Quiz Series (${count})`
                          : `Mains (${count})`;

                      return (
                        <TouchableOpacity
                          key={tab}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setQuestionFilter(tab);
                          }}
                          style={[styles.qFilterTab, active && styles.qFilterTabActive]}
                        >
                          <Text style={[styles.qFilterTabText, active && styles.qFilterTabTextActive]}>{label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {/* Question Cards List */}
                  {loadingQuestions ? (
                    <View style={styles.qLoadingWrap}>
                      <ActivityIndicator size="small" color={THEME.primary} />
                      <Text style={styles.qLoadingText}>Loading syllabus questions...</Text>
                    </View>
                  ) : filteredQuestionsList.length === 0 ? (
                    <View style={styles.qEmptyWrap}>
                      <Text style={styles.qEmptyText}>
                        No questions in this category. Tap 'AI Prelims Drill' above to generate custom MCQs!
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.qListWrap}>
                      {filteredQuestionsList.map((q, idx) => {
                        const isPrelims = q.source === "prelims_bank";
                        const isQuiz = q.source === "quiz_series";
                        const isMains = q.source === "mains_bank";

                        return (
                          <TouchableOpacity
                            key={q.id || `q-${idx}`}
                            activeOpacity={0.7}
                            onPress={() => {
                              Haptics.impactAsync();
                              setSelectedKeyword(null);
                              if (isPrelims) {
                                navigation.navigate("QuestionBank", { initialQuestionId: q.id });
                              } else if (isQuiz) {
                                navigation.navigate("QuizSession", { directQuestion: q });
                              } else {
                                navigation.navigate("EvaluateMains", { prefillQuestion: q.questionText });
                              }
                            }}
                            style={styles.qItemCard}
                          >
                            <View style={styles.qItemHeader}>
                              <View
                                style={[
                                  styles.qSourceBadge,
                                  isPrelims
                                    ? { backgroundColor: THEME.indigoBg, borderColor: "rgba(99, 102, 241, 0.2)" }
                                    : isQuiz
                                    ? { backgroundColor: THEME.emeraldBg, borderColor: "rgba(16, 185, 129, 0.2)" }
                                    : { backgroundColor: "rgba(6, 182, 212, 0.1)", borderColor: "rgba(6, 182, 212, 0.2)" },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.qSourceBadgeText,
                                    isPrelims
                                      ? { color: THEME.indigoText }
                                      : isQuiz
                                      ? { color: THEME.emeraldText }
                                      : { color: THEME.cyanText },
                                  ]}
                                >
                                  {q.sourceLabel}
                                </Text>
                              </View>
                              <Text style={styles.qActionLink}>{isMains ? "Write Answer →" : "Solve MCQ →"}</Text>
                            </View>
                            <Text style={styles.qItemText} numberOfLines={2}>
                              {q.questionText}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

// ─── STYLES (Exact Color Combo & Dashboard Typography) ───────────────
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: THEME.bg,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
    color: THEME.textMuted,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: THEME.bg,
    borderBottomWidth: 1,
    borderBottomColor: THEME.borderLight,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: THEME.card,
    borderWidth: 1,
    borderColor: THEME.border,
    alignItems: "center",
    justifyContent: "center",
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: THEME.textDark,
  },
  scrollContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 100,
    gap: 16,
  },
  // Hero Card
  heroCard: {
    backgroundColor: THEME.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 14,
  },
  heroTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: THEME.indigoBg,
    borderWidth: 1,
    borderColor: "rgba(99, 102, 241, 0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroMainTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: THEME.textDark,
  },
  heroSubText: {
    fontSize: 12,
    lineHeight: 17,
    color: THEME.textMuted,
    marginTop: 2,
  },
  // Stat Grid (2x2 + Full Width Bottom Card)
  statGrid: {
    gap: 8,
    width: "100%",
  },
  statRow: {
    flexDirection: "row",
    gap: 8,
    width: "100%",
  },
  statCard: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: THEME.border,
    alignItems: "center",
    justifyContent: "center",
  },
  statCardFull: {
    width: "100%",
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    alignItems: "center",
    justifyContent: "center",
  },
  statCardValue: {
    fontSize: 20,
    fontWeight: "900",
    color: THEME.textDark,
  },
  statCardLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 2,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusDotSmall: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statCardLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: THEME.textMuted,
  },
  // Filters Section
  filterSection: {
    backgroundColor: THEME.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 10,
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: THEME.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: THEME.textDark,
    paddingVertical: 0,
  },
  searchClearBtn: {
    padding: 4,
  },
  filterPillsRow: {
    flexDirection: "row",
    gap: 6,
    paddingVertical: 2,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: THEME.border,
  },
  filterPillActive: {
    backgroundColor: THEME.primary,
    borderColor: THEME.primary,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: "600",
    color: THEME.textMuted,
  },
  filterPillTextActive: {
    color: "#fff",
    fontWeight: "800",
  },
  clearFiltersBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  clearFiltersText: {
    fontSize: 11,
    fontWeight: "700",
    color: THEME.amberText,
  },
  // Section Headings
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    color: THEME.textMuted,
  },
  sectionSubHeading: {
    fontSize: 10,
    color: THEME.textMuted,
  },
  // Empty State
  emptyCard: {
    backgroundColor: THEME.card,
    borderRadius: 16,
    padding: 32,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: THEME.textDark,
  },
  emptySub: {
    fontSize: 12,
    color: THEME.textMuted,
    textAlign: "center",
    maxWidth: 240,
  },
  // Accordion Groups
  groupsContainer: {
    gap: 8,
  },
  groupCard: {
    backgroundColor: THEME.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    overflow: "hidden",
  },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  groupHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 8,
  },
  groupName: {
    fontSize: 13,
    fontWeight: "800",
    color: THEME.textDark,
    flex: 1,
  },
  ratioBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  ratioBadgeText: {
    fontSize: 11,
    fontWeight: "800",
  },
  // Subtopics List
  subtopicsList: {
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: THEME.borderLight,
    paddingTop: 8,
  },
  keywordRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: THEME.borderLight,
  },
  keywordRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 8,
    marginRight: 8,
  },
  keywordName: {
    fontSize: 12,
    fontWeight: "600",
    color: THEME.textDark,
    flex: 1,
  },
  ratioBadgeSmall: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  ratioBadgeTextSmall: {
    fontSize: 10,
    fontWeight: "700",
  },
  loadMoreBtn: {
    backgroundColor: THEME.card,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: THEME.border,
    marginTop: 4,
  },
  loadMoreBtnText: {
    fontSize: 11,
    fontWeight: "800",
    color: THEME.textMuted,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  // GS Matrix Widget
  gsMatrixCard: {
    backgroundColor: THEME.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 12,
  },
  gsMatrixHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  gsMatrixTitleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  gsMatrixTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: THEME.textDark,
  },
  gsMatrixSub: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 1,
  },
  gsMatrixPctBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: THEME.emeraldBg,
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.2)",
  },
  gsMatrixPctBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: THEME.emeraldText,
  },
  gsPaperList: {
    gap: 8,
  },
  gsPaperItem: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 6,
  },
  gsPaperItemHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  gsPaperLabelWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  gsPaperCode: {
    fontSize: 11,
    fontWeight: "900",
  },
  gsPaperDesc: {
    fontSize: 11,
    color: THEME.textMuted,
    flex: 1,
  },
  gsPaperCount: {
    fontSize: 10,
    fontWeight: "700",
    color: THEME.textDark,
  },
  gsProgressBarTrack: {
    height: 5,
    backgroundColor: THEME.borderLight,
    borderRadius: 3,
    overflow: "hidden",
  },
  gsProgressBarFill: {
    height: "100%",
    borderRadius: 3,
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: THEME.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "90%",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
  },
  modalHandle: {
    width: 40,
    height: 4,
    backgroundColor: THEME.border,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 10,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  modalHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  modalPaperBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  modalPaperBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  modalStatusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  modalStatusBadgeText: {
    fontSize: 9,
    fontWeight: "800",
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: THEME.card,
    borderWidth: 1,
    borderColor: THEME.border,
    alignItems: "center",
    justifyContent: "center",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: THEME.textDark,
    marginBottom: 12,
  },
  modalScroll: {
    gap: 12,
    paddingBottom: 20,
  },
  // Modal Mastery Card
  modalMasteryCard: {
    backgroundColor: THEME.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  modalCircularWrap: {
    position: "relative",
    width: 76,
    height: 76,
    alignItems: "center",
    justifyContent: "center",
  },
  modalCircularInner: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCircularPct: {
    fontSize: 16,
    fontWeight: "900",
    color: THEME.textDark,
  },
  modalCircularLabel: {
    fontSize: 8,
    fontWeight: "800",
    color: THEME.textMuted,
    textTransform: "uppercase",
  },
  modalMasteryRight: {
    flex: 1,
    gap: 3,
  },
  modalMasteryRatio: {
    fontSize: 22,
    fontWeight: "900",
  },
  modalMasterySub: {
    fontSize: 9,
    fontWeight: "700",
    color: THEME.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  modalBadgesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  modalPendingBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: THEME.amberBg,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.2)",
  },
  modalPendingBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: THEME.amberText,
  },
  modalTierBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  modalTierBadgeText: {
    fontSize: 9,
    fontWeight: "800",
  },
  // Modal Chart Card
  modalChartCard: {
    backgroundColor: THEME.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 10,
  },
  modalChartHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalChartTitle: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: THEME.textMuted,
  },
  modalChartTotal: {
    fontSize: 10,
    fontWeight: "800",
    color: THEME.emeraldText,
  },
  modalPillarsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    height: 90,
    alignItems: "flex-end",
    paddingTop: 6,
    borderBottomWidth: 1,
    borderBottomColor: THEME.borderLight,
    paddingBottom: 6,
  },
  pillarCol: {
    alignItems: "center",
    height: "100%",
    justifyContent: "flex-end",
    gap: 3,
    flex: 1,
  },
  pillarVal: {
    fontSize: 11,
    fontWeight: "800",
  },
  pillarTrack: {
    width: 24,
    height: 48,
    backgroundColor: THEME.borderLight,
    borderRadius: 6,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  pillarFill: {
    width: "100%",
    borderRadius: 6,
  },
  pillarLabel: {
    fontSize: 9,
    fontWeight: "700",
    color: THEME.textMuted,
  },
  modalMultiTrackWrap: {
    gap: 4,
  },
  modalMultiTrackHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalMultiTrackLabel: {
    fontSize: 8,
    fontWeight: "800",
    color: THEME.textMuted,
    letterSpacing: 0.5,
  },
  modalMultiTrackRatios: {
    fontSize: 9,
    fontWeight: "700",
    color: THEME.textMuted,
  },
  modalMultiTrackBar: {
    height: 6,
    backgroundColor: "#fff",
    borderRadius: 3,
    overflow: "hidden",
    flexDirection: "row",
    borderWidth: 1,
    borderColor: THEME.borderLight,
  },
  // Modal Action Buttons
  modalActionsRow: {
    flexDirection: "row",
    gap: 8,
  },
  actionBtnOrange: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: THEME.primary,
    paddingVertical: 12,
    borderRadius: 12,
  },
  actionBtnOrangeText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  actionBtnCyan: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: THEME.cyan,
    paddingVertical: 12,
    borderRadius: 12,
  },
  actionBtnCyanText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  // Speed Sprint Card
  speedSprintCard: {
    backgroundColor: THEME.card,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
  },
  speedSprintHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  speedSprintTitle: {
    fontSize: 10,
    fontWeight: "800",
    color: THEME.textMuted,
    letterSpacing: 0.8,
  },
  speedSprintBadge: {
    fontSize: 9,
    fontWeight: "800",
    color: THEME.primary,
  },
  speedSprintRow: {
    flexDirection: "row",
    gap: 8,
  },
  sprintTile: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 2,
  },
  sprintTileTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  sprintTileTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: THEME.textDark,
  },
  sprintTileDesc: {
    fontSize: 9,
    color: THEME.textMuted,
  },
  // Associated Questions Section
  associatedCard: {
    backgroundColor: THEME.card,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
  },
  associatedHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  associatedTitleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  associatedTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: THEME.textDark,
  },
  associatedCountBadge: {
    fontSize: 9,
    fontWeight: "800",
    color: THEME.primary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: THEME.primaryLight,
  },
  qFilterTabsRow: {
    flexDirection: "row",
    gap: 6,
    paddingVertical: 2,
  },
  qFilterTab: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: THEME.border,
  },
  qFilterTabActive: {
    backgroundColor: THEME.primary,
    borderColor: THEME.primary,
  },
  qFilterTabText: {
    fontSize: 10,
    fontWeight: "600",
    color: THEME.textMuted,
  },
  qFilterTabTextActive: {
    color: "#fff",
    fontWeight: "800",
  },
  qLoadingWrap: {
    paddingVertical: 16,
    alignItems: "center",
    gap: 6,
  },
  qLoadingText: {
    fontSize: 11,
    color: THEME.textMuted,
  },
  qEmptyWrap: {
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  qEmptyText: {
    fontSize: 11,
    color: THEME.textMuted,
    textAlign: "center",
  },
  qListWrap: {
    gap: 6,
  },
  qItemCard: {
    backgroundColor: "#fff",
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 4,
  },
  qItemHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  qSourceBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  qSourceBadgeText: {
    fontSize: 8,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  qActionLink: {
    fontSize: 10,
    fontWeight: "800",
    color: THEME.primary,
  },
  qItemText: {
    fontSize: 11,
    lineHeight: 16,
    color: THEME.textDark,
  },
});
