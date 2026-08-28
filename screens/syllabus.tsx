import React, { useEffect, useState, useMemo } from "react";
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
import { SafeAreaView } from "react-native-safe-area-context";
import Feather from "react-native-vector-icons/Feather";
import { LinearGradient } from "react-native-linear-gradient";
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from "react-native-svg";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/contexts/AuthContext";
import {
  fetchAllUpscKeywords,
  fetchUserKeywordAttendanceMap,
  getMasteryDetails,
  UPSCKeyword,
  UserKeywordAttendance,
} from "@/lib/keywords";
import ReactNativeHapticFeedback from "react-native-haptic-feedback";

const Haptics = {
  impactAsync: () => ReactNativeHapticFeedback.trigger("impactLight"),
  notificationAsync: () => ReactNativeHapticFeedback.trigger("selection"),
};

const { width, height } = Dimensions.get("window");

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

export default function SyllabusScreen({ navigation }: any) {
  const baseColors = useColors();
  const colors = {
    ...baseColors,
    background: "#fff9f2",
    card: "#f9f7f4",
    border: "#e5e0d8",
    text: "#333333",
    mutedForeground: "#8b5a2b",
    primary: "#f97316",
    tint: "#f97316"
  };
  const { user } = useAuth();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // Data states
  const [allKeywords, setAllKeywords] = useState<UPSCKeyword[]>([]);
  const [userAttendance, setUserAttendance] = useState<Record<string, UserKeywordAttendance>>({});
  const [isLoading, setIsLoading] = useState(true);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPaper, setSelectedPaper] = useState<string>("All");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [filterCoverage, setFilterCoverage] = useState<"all" | "attempted" | "unattempted">("all");
  const [visibleCount, setVisibleCount] = useState(24);

  // Selected Detail Modal state
  const [selectedKeyword, setSelectedKeyword] = useState<UPSCKeyword | null>(null);

  // Fetch keywords and user attendance
  useEffect(() => {
    async function loadData() {
      try {
        setIsLoading(true);
        const [kws, attMap] = await Promise.all([
          fetchAllUpscKeywords(),
          user ? fetchUserKeywordAttendanceMap(user.uid) : Promise.resolve({}),
        ]);

        // Sort keywords alphabetically
        kws.sort((a, b) => a.keyword.localeCompare(b.keyword));
        setAllKeywords(kws);
        setUserAttendance(attMap);
      } catch (err) {
        console.error("Error loading syllabus data:", err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, [user]);

  // Reset pagination on filter change
  useEffect(() => {
    setVisibleCount(24);
  }, [searchQuery, selectedPaper, selectedCategory, filterCoverage]);

  // Filter computation
  const filteredKeywords = useMemo(() => {
    return allKeywords.filter((k) => {
      const stats = userAttendance[k.id];
      const totalSolved = stats
        ? (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
          (stats.aiPrelimsAttended || 0) +
          (stats.quizSeriesAttended || 0) +
          (stats.mainsAttended || 0)
        : 0;
      const isAttempted = totalSolved > 0;

      if (filterCoverage === "attempted" && !isAttempted) return false;
      if (filterCoverage === "unattempted" && isAttempted) return false;

      const matchesPaper = selectedPaper === "All" || k.paper === selectedPaper;
      const matchesCategory = selectedCategory === "All" || k.category === selectedCategory;

      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        k.keyword.toLowerCase().includes(q) ||
        (k.category && k.category.toLowerCase().includes(q)) ||
        k.id.includes(q.replace(/\s+/g, "-"));

      return matchesPaper && matchesCategory && matchesSearch;
    });
  }, [allKeywords, searchQuery, selectedPaper, selectedCategory, filterCoverage, userAttendance]);

  // Total metrics
  const metrics = useMemo(() => {
    let attempted = 0;
    let unattempted = 0;
    let totalSolvedCount = 0;

    allKeywords.forEach((k) => {
      const stats = userAttendance[k.id];
      const total = stats
        ? (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
          (stats.aiPrelimsAttended || 0) +
          (stats.quizSeriesAttended || 0) +
          (stats.mainsAttended || 0)
        : 0;

      if (total > 0) {
        attempted += 1;
        totalSolvedCount += total;
      } else {
        unattempted += 1;
      }
    });

    const total = allKeywords.length;
    const coveragePct = total > 0 ? Math.round((attempted / total) * 100) : 0;

    return { total, attempted, unattempted, totalSolvedCount, coveragePct };
  }, [allKeywords, userAttendance]);

  // Color helper for GS Paper badges
  const getPaperColorDetails = (paper?: string) => {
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
          gradient: ["#6366f1", "#3b82f6"],
        };
    }
  };

  // Selected Detail Modal Metrics
  const modalData = useMemo(() => {
    if (!selectedKeyword) return null;

    const stats = userAttendance[selectedKeyword.id] || {
      keywordId: selectedKeyword.id,
      prelimsAttended: 0,
      prelimsUnlimitedAttended: 0,
      aiPrelimsAttended: 0,
      quizSeriesAttended: 0,
      mainsAttended: 0,
    };

    const prelimsBank = stats.prelimsUnlimitedAttended ?? stats.prelimsAttended ?? 0;
    const aiPrelims = stats.aiPrelimsAttended ?? 0;
    const quizSeries = stats.quizSeriesAttended ?? 0;
    const mains = stats.mainsAttended ?? 0;

    const totalSolved = prelimsBank + aiPrelims + quizSeries + mains;
    const totalAvailable = Math.max(
      totalSolved,
      selectedKeyword.totalOccurrences ||
        (selectedKeyword.totalPrelimsCount || 0) + (selectedKeyword.totalMainsCount || 0) ||
        1
    );

    const pending = Math.max(0, totalAvailable - totalSolved);
    const completionPct = Math.min(100, Math.round((totalSolved / totalAvailable) * 100));
    const isAttempted = totalSolved > 0;

    const maxChartValue = Math.max(prelimsBank, aiPrelims, quizSeries, mains, 1);

    // Distribution percentages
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
      maxChartValue,
      unlPct,
      aiPct,
      quizPct,
      mainsPct,
      mastery,
      colorsScheme,
    };
  }, [selectedKeyword, userAttendance]);

  // Related keywords in same category/paper
  const relatedKeywords = useMemo(() => {
    if (!selectedKeyword) return [];
    return allKeywords
      .filter(
        (k) =>
          (k.category === selectedKeyword.category || k.paper === selectedKeyword.paper) &&
          k.id !== selectedKeyword.id
      )
      .slice(0, 6);
  }, [allKeywords, selectedKeyword]);

  const isFiltered =
    selectedPaper !== "All" ||
    selectedCategory !== "All" ||
    filterCoverage !== "all" ||
    searchQuery.trim().length > 0;

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }]}>
        <StatusBar barStyle="dark-content" backgroundColor="#030712" />
        <ActivityIndicator size="large" color="#6366f1" />
        <Text style={styles.loadingText}>Mapping Syllabus Matrix...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={["top"]}>
      <StatusBar barStyle="dark-content" backgroundColor="#030712" />

      {/* Dynamic Background Glow Spotlights */}
      <View style={styles.glowIndigo} pointerEvents="none" />
      <View style={styles.glowFuchsia} pointerEvents="none" />
      <View style={styles.glowEmerald} pointerEvents="none" />

      {/* Header bar */}
      <View style={styles.header}>
        {Platform.OS !== "ios" ? (
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync();
              navigation.goBack();
            }}
            style={styles.backBtn}
          >
            <Feather name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Syllabus Matrix</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Top Header & Syllabus Mastery Banner */}
        <View style={styles.heroCard}>
          {/* Top subtle border glow */}
          <LinearGradient
            colors={["transparent", "rgba(99, 102, 241, 0.4)", "transparent"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.heroTopLine}
          />


          {/* Title and Icon */}
          <View style={styles.heroTitleRow}>
            <View style={styles.heroIconBox}>
              <Feather name="layers" size={22} color="#818cf8" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroMainTitle}>Syllabus Matrix</Text>
              <Text style={styles.heroSubText}>
                Interactive diagnostic tool mapping syllabus concepts to database counts with live ratios.
              </Text>
            </View>
          </View>

          {/* Trio Stat Cards */}
          <View style={styles.statCardsRow}>
            {/* Total */}
            <View style={styles.statCard}>
              <Text style={styles.statCardValue}>{metrics.total}</Text>
              <Text style={styles.statCardLabel}>Total Topics</Text>
            </View>

            {/* Covered */}
            <View style={[styles.statCard, styles.statCardCovered]}>
              <Text style={[styles.statCardValue, { color: "#34d399" }]}>{metrics.attempted}</Text>
              <View style={styles.statCardLabelRow}>
                <View style={[styles.statusDot, { backgroundColor: "#34d399" }]} />
                <Text style={[styles.statCardLabel, { color: "rgba(52, 211, 153, 0.9)" }]}>Covered</Text>
              </View>
            </View>

            {/* Pending */}
            <View style={[styles.statCard, styles.statCardPending]}>
              <Text style={[styles.statCardValue, { color: "#fb7185" }]}>{metrics.unattempted}</Text>
              <View style={styles.statCardLabelRow}>
                <View style={[styles.statusDot, { backgroundColor: "#fb7185" }]} />
                <Text style={[styles.statCardLabel, { color: "rgba(251, 113, 133, 0.9)" }]}>Pending</Text>
              </View>
            </View>
          </View>

          {/* Overall Circular Coverage Meter Bar */}
          <View style={styles.macroProgressRow}>
            <View style={styles.macroCircularWrap}>
              <Svg width={56} height={56} viewBox="0 0 56 56">
                <Defs>
                  <SvgGradient id="heroMeterGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <Stop offset="0%" stopColor="#6366f1" />
                    <Stop offset="100%" stopColor="#10b981" />
                  </SvgGradient>
                </Defs>
                <Circle cx="28" cy="28" r="23" stroke="rgba(255, 255, 255, 0.08)" strokeWidth="5" fill="none" />
                <Circle
                  cx="28"
                  cy="28"
                  r="23"
                  stroke="url(#heroMeterGrad)"
                  strokeWidth="5"
                  strokeDasharray={2 * Math.PI * 23}
                  strokeDashoffset={2 * Math.PI * 23 - (metrics.coveragePct / 100) * (2 * Math.PI * 23)}
                  strokeLinecap="round"
                  fill="none"
                  transform="rotate(-90 28 28)"
                />
              </Svg>
              <View style={styles.macroCircularInner}>
                <Text style={styles.macroCircularPct}>{metrics.coveragePct}%</Text>
              </View>
            </View>

            <View style={styles.macroProgressInfo}>
              <Text style={styles.macroProgressTitle}>Mastery Diagnostic Coverage</Text>
              <Text style={styles.macroProgressSub}>
                {metrics.attempted} of {metrics.total} syllabus tags practiced across question banks.
              </Text>
            </View>
          </View>
        </View>

        {/* 2. GS Paper Coverage Matrix (Macro Breakdown Widget) */}
        <View style={styles.gsMatrixCard}>
          <View style={styles.gsMatrixHeader}>
            <View>
              <View style={styles.gsMatrixTitleRow}>
                <Feather name="activity" size={16} color="#34d399" style={{ marginRight: 6 }} />
                <Text style={styles.gsMatrixTitle}>GS Paper Coverage Matrix</Text>
              </View>
              <Text style={styles.gsMatrixSub}>Completed syllabus tags per GS paper</Text>
            </View>
            <View style={styles.gsMatrixPctBadge}>
              <Text style={styles.gsMatrixPctBadgeText}>
                {metrics.attempted} / {metrics.total} ({metrics.coveragePct}%)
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
                if (solved > 0) paperAttempted++;
              });
              const paperPct =
                paperKws.length > 0 ? Math.round((paperAttempted / paperKws.length) * 100) : 0;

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
                      style={[
                        styles.gsProgressBarFill,
                        { width: `${Math.max(paperPct, paperAttempted > 0 ? 5 : 0)}%` },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* 3. Filter & Search Matrix Command Center */}
        <View style={styles.filterCommandCenter}>
          {/* Search Input */}
          <View style={styles.searchInputWrap}>
            <Feather name="search" size={16} color="#64748b" style={{ marginRight: 10 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Filter syllabus tags (e.g. basic structure, inflation)..."
              placeholderTextColor="#64748b"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync();
                  setSearchQuery("");
                }}
                style={{ padding: 4 }}
              >
                <Feather name="x" size={16} color="#94a3b8" />
              </TouchableOpacity>
            )}
          </View>

          {/* Segmented Status Pill Control */}
          <View style={styles.statusSegmentWrap}>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync();
                setFilterCoverage("all");
              }}
              style={[
                styles.statusSegmentBtn,
                filterCoverage === "all" && styles.statusSegmentBtnActiveAll,
              ]}
            >
              <Text
                style={[
                  styles.statusSegmentText,
                  filterCoverage === "all" && styles.statusSegmentTextActive,
                ]}
              >
                All ({metrics.total})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync();
                setFilterCoverage("attempted");
              }}
              style={[
                styles.statusSegmentBtn,
                filterCoverage === "attempted" && styles.statusSegmentBtnActiveCovered,
              ]}
            >
              <View style={[styles.statusDotSmall, { backgroundColor: filterCoverage === "attempted" ? "#030712" : "#34d399" }]} />
              <Text
                style={[
                  styles.statusSegmentText,
                  filterCoverage === "attempted"
                    ? styles.statusSegmentTextActiveDark
                    : { color: "#34d399" },
                ]}
              >
                Covered ({metrics.attempted})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync();
                setFilterCoverage("unattempted");
              }}
              style={[
                styles.statusSegmentBtn,
                filterCoverage === "unattempted" && styles.statusSegmentBtnActivePending,
              ]}
            >
              <View style={[styles.statusDotSmall, { backgroundColor: filterCoverage === "unattempted" ? "#fff" : "#fb7185" }]} />
              <Text
                style={[
                  styles.statusSegmentText,
                  filterCoverage === "unattempted"
                    ? styles.statusSegmentTextActive
                    : { color: "#fb7185" },
                ]}
              >
                Pending ({metrics.unattempted})
              </Text>
            </TouchableOpacity>
          </View>

          {/* Horizontal GS Papers Selector */}
          <View style={styles.filterSectionRow}>
            <Text style={styles.filterSectionLabel}>PAPERS</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalPills}
            >
              {PAPERS.map((paper) => {
                const active = selectedPaper === paper;
                return (
                  <TouchableOpacity
                    key={paper}
                    onPress={() => {
                      Haptics.impactAsync();
                      setSelectedPaper(paper);
                    }}
                    style={[styles.paperPill, active && styles.paperPillActive]}
                  >
                    <Text style={[styles.paperPillText, active && styles.paperPillTextActive]}>
                      {paper === "All" ? "All Papers" : paper}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Horizontal Subject Category Pills */}
          <View style={styles.filterSectionRow}>
            <Text style={styles.filterSectionLabel}>SUBJECTS</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalPills}
            >
              {CATEGORIES.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    onPress={() => {
                      Haptics.impactAsync();
                      setSelectedCategory(cat);
                    }}
                    style={[styles.categoryPill, active && styles.categoryPillActive]}
                  >
                    <Text style={[styles.categoryPillText, active && styles.categoryPillTextActive]}>
                      {cat === "All" ? "All Subjects" : cat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Reset Action */}
          {isFiltered && (
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync();
                setSelectedPaper("All");
                setSelectedCategory("All");
                setFilterCoverage("all");
                setSearchQuery("");
              }}
              style={styles.clearFiltersBtn}
            >
              <Feather name="rotate-ccw" size={12} color="#fbbf24" style={{ marginRight: 6 }} />
              <Text style={styles.clearFiltersText}>Clear Filters</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 4. Concepts Grid / List Section */}
        <View style={styles.listSection}>
          <View style={styles.listSectionHeader}>
            <View style={styles.listSectionTitleWrap}>
              <Feather name="compass" size={16} color="#818cf8" style={{ marginRight: 6 }} />
              <Text style={styles.listSectionTitle}>
                Syllabus Concepts ({filteredKeywords.length})
              </Text>
            </View>
            <Text style={styles.listSectionSub}>Attempted / Total</Text>
          </View>

          {filteredKeywords.length === 0 ? (
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconCircle}>
                <Feather name="hash" size={28} color="#6366f1" />
              </View>
              <Text style={styles.emptyTitle}>No Concepts Found</Text>
              <Text style={styles.emptySub}>
                Try clearing your search or filter tags to locate other syllabus items.
              </Text>
            </View>
          ) : (
            <View style={styles.conceptsContainer}>
              {filteredKeywords.slice(0, visibleCount).map((item) => {
                const stats = userAttendance[item.id];
                const solved = stats
                  ? (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
                    (stats.aiPrelimsAttended || 0) +
                    (stats.quizSeriesAttended || 0) +
                    (stats.mainsAttended || 0)
                  : 0;

                const available = Math.max(
                  solved,
                  item.totalOccurrences ||
                    (item.totalPrelimsCount || 0) + (item.totalMainsCount || 0) ||
                    1
                );
                const isAttempted = solved > 0;
                const pct = Math.min(100, Math.round((solved / available) * 100));
                const paperColors = getPaperColorDetails(item.paper);

                return (
                  <TouchableOpacity
                    key={item.id}
                    onPress={() => {
                      Haptics.impactAsync();
                      setSelectedKeyword(item);
                    }}
                    activeOpacity={0.7}
                    style={[
                      styles.conceptCard,
                      {
                        borderLeftColor: paperColors.dotColor,
                        borderLeftWidth: 3,
                      },
                    ]}
                  >
                    {/* Top Row: Concept Name & Ratio Badge */}
                    <View style={styles.conceptCardHeader}>
                      <Text style={styles.conceptTitle} numberOfLines={2}>
                        {item.keyword}
                      </Text>
                      <View
                        style={[
                          styles.ratioBadge,
                          isAttempted ? styles.ratioBadgeCovered : styles.ratioBadgeDefault,
                        ]}
                      >
                        <Text
                          style={[
                            styles.ratioBadgeText,
                            isAttempted && { color: "#34d399" },
                          ]}
                        >
                          {solved}/{available}
                        </Text>
                      </View>
                    </View>

                    {/* Progress Bar visualizer */}
                    <View style={styles.conceptProgressBarTrack}>
                      <LinearGradient
                        colors={
                          isAttempted
                            ? ["#10b981", "#14b8a6"]
                            : ["#475569", "#334155"]
                        }
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[
                          styles.conceptProgressBarFill,
                          {
                            width: `${Math.max(pct, isAttempted ? 6 : 0)}%`,
                          },
                        ]}
                      />
                    </View>

                    {/* Footer Row: Category & Status tag */}
                    <View style={styles.conceptCardFooter}>
                      <View style={styles.conceptMetaRow}>

                        <Text style={styles.conceptCategoryText} numberOfLines={1}>
                          {item.category || "General"}
                        </Text>
                      </View>

                      {isAttempted && (
                        <View style={styles.coveredPill}>
                          <View style={[styles.statusDotSmall, { backgroundColor: "#34d399" }]} />
                          <Text style={styles.coveredPillText}>COVERED</Text>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}

              {filteredKeywords.length > visibleCount && (
                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync();
                    setVisibleCount((prev) => prev + 24);
                  }}
                  style={styles.loadMoreBtn}
                >
                  <Text style={styles.loadMoreText}>Load More Topics (+24)</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* 5. Selected Concept Detail Bottom-Sheet Modal */}
      {selectedKeyword && modalData && (
        <Modal
          visible={!!selectedKeyword}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setSelectedKeyword(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              {/* Drag Handle Bar */}
              <View style={styles.modalDragHandle} />

              {/* Close button */}
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync();
                  setSelectedKeyword(null);
                }}
                style={styles.modalCloseBtn}
              >
                <Feather name="x" size={18} color="#cbd5e1" />
              </TouchableOpacity>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.modalScrollContainer}
              >
                {/* Meta Row: Paper Badge + Status Badge */}
                <View style={styles.modalMetaRow}>
                  <View
                    style={[
                      styles.modalPaperBadge,
                      {
                        backgroundColor: modalData.colorsScheme.badgeBg,
                        borderColor: modalData.colorsScheme.borderColor,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modalPaperBadgeText,
                        { color: modalData.colorsScheme.textColor },
                      ]}
                    >
                      {selectedKeyword.paper || "GS"} • {selectedKeyword.category || "UPSC Core"}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.modalStatusBadge,
                      modalData.isAttempted
                        ? styles.modalStatusCovered
                        : styles.modalStatusReady,
                    ]}
                  >
                    <View
                      style={[
                        styles.statusDotSmall,
                        {
                          backgroundColor: modalData.isAttempted ? "#34d399" : "#818cf8",
                        },
                      ]}
                    />
                    <Text
                      style={[
                        styles.modalStatusBadgeText,
                        { color: modalData.isAttempted ? "#34d399" : "#a5b4fc" },
                      ]}
                    >
                      {modalData.isAttempted ? "Topic Covered" : "Ready to Practice"}
                    </Text>
                  </View>
                </View>

                {/* Full Topic Title */}
                <Text style={styles.modalTopicTitle}>{selectedKeyword.keyword}</Text>

                {/* Hero Summary Row: Circular Mastery Gauge & Count */}
                <View style={styles.modalHeroRow}>
                  {/* Circular Mastery Meter */}
                  <View style={styles.modalGaugeContainer}>
                    <Svg width={84} height={84} viewBox="0 0 84 84">
                      <Defs>
                        <SvgGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <Stop
                            offset="0%"
                            stopColor={modalData.isAttempted ? "#10b981" : "#6366f1"}
                          />
                          <Stop
                            offset="100%"
                            stopColor={modalData.isAttempted ? "#06b6d4" : "#8b5cf6"}
                          />
                        </SvgGradient>
                      </Defs>
                      <Circle
                        cx="42"
                        cy="42"
                        r="34"
                        stroke="rgba(255, 255, 255, 0.08)"
                        strokeWidth="7"
                        fill="none"
                      />
                      <Circle
                        cx="42"
                        cy="42"
                        r="34"
                        stroke="url(#gaugeGrad)"
                        strokeWidth="7"
                        strokeDasharray={2 * Math.PI * 34}
                        strokeDashoffset={
                          2 * Math.PI * 34 - (modalData.completionPct / 100) * (2 * Math.PI * 34)
                        }
                        strokeLinecap="round"
                        fill="none"
                        transform="rotate(-90 42 42)"
                      />
                    </Svg>
                    <View style={styles.modalGaugeInner}>
                      <Text style={styles.modalGaugePct}>{modalData.completionPct}%</Text>
                      <Text style={styles.modalGaugeSub}>
                        {modalData.isAttempted ? "Coverage" : "Ready"}
                      </Text>
                    </View>
                  </View>

                  {/* Summary Breakdown */}
                  <View style={styles.modalHeroStats}>
                    <Text style={styles.modalHeroValue}>
                      <Text
                        style={{
                          color: modalData.isAttempted ? "#34d399" : "#a5b4fc",
                        }}
                      >
                        {modalData.totalSolved}
                      </Text>{" "}
                      / {modalData.totalAvailable}
                    </Text>
                    <Text style={styles.modalHeroLabel}>Syllabus Drill Count</Text>

                    <View style={styles.modalPillRow}>
                      <View style={styles.modalPendingPill}>
                        <Text style={styles.modalPendingPillText}>
                          {modalData.pending} Pending Questions
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.modalMasteryPill,
                          {
                            backgroundColor: modalData.mastery.bgColor,
                            borderColor: modalData.mastery.borderColor,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.modalMasteryPillText,
                            { color: modalData.mastery.textColor },
                          ]}
                        >
                          {modalData.mastery.tier}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* GRAPHICAL REPRESENTATION: ATTEMPTED VS UNATTEMPTED */}
                <View style={styles.modalChartCard}>
                  {modalData.isAttempted ? (
                    /* ATTEMPTED: 4-MODE DISTRIBUTION COLUMNS */
                    <View style={styles.chartInner}>
                      <View style={styles.chartHeader}>
                        <View style={styles.chartHeaderLeft}>
                          <Feather name="bar-chart-2" size={14} color="#34d399" style={{ marginRight: 6 }} />
                          <Text style={styles.chartHeaderTitle}>PRACTICE DISTRIBUTION</Text>
                        </View>
                        <Text style={styles.chartHeaderCount}>
                          {modalData.totalSolved} Total Solved
                        </Text>
                      </View>

                      {/* 4 Vertical Columns */}
                      <View style={styles.chartColumnsRow}>
                        <ChartColumn
                          label="Bank"
                          value={modalData.prelimsBank}
                          maxValue={modalData.maxChartValue}
                          colors={["#6366f1", "#4f46e5"]}
                        />
                        <ChartColumn
                          label="AI Drill"
                          value={modalData.aiPrelims}
                          maxValue={modalData.maxChartValue}
                          colors={["#f59e0b", "#d97706"]}
                        />
                        <ChartColumn
                          label="Quiz"
                          value={modalData.quizSeries}
                          maxValue={modalData.maxChartValue}
                          colors={["#10b981", "#059669"]}
                        />
                        <ChartColumn
                          label="Mains"
                          value={modalData.mains}
                          maxValue={modalData.maxChartValue}
                          colors={["#06b6d4", "#0284c7"]}
                        />
                      </View>

                      {/* Multi-Track Distribution Bar */}
                      <View style={styles.multiTrackWrap}>
                        <View style={styles.multiTrackHeader}>
                          <Text style={styles.multiTrackLabel}>Solved Ratios</Text>
                          <Text style={styles.multiTrackValues}>
                            {modalData.unlPct}% / {modalData.aiPct}% / {modalData.quizPct}% /{" "}
                            {modalData.mainsPct}%
                          </Text>
                        </View>
                        <View style={styles.multiTrackBar}>
                          <View
                            style={[
                              styles.multiTrackSegment,
                              { width: `${modalData.unlPct}%`, backgroundColor: "#6366f1" },
                            ]}
                          />
                          <View
                            style={[
                              styles.multiTrackSegment,
                              { width: `${modalData.aiPct}%`, backgroundColor: "#f59e0b" },
                            ]}
                          />
                          <View
                            style={[
                              styles.multiTrackSegment,
                              { width: `${modalData.quizPct}%`, backgroundColor: "#10b981" },
                            ]}
                          />
                          <View
                            style={[
                              styles.multiTrackSegment,
                              { width: `${modalData.mainsPct}%`, backgroundColor: "#06b6d4" },
                            ]}
                          />
                        </View>
                      </View>
                    </View>
                  ) : (
                    /* UNATTEMPTED: 4 INVENTORY TILES */
                    <View style={styles.chartInner}>
                      <View style={styles.chartHeader}>
                        <View style={styles.chartHeaderLeft}>
                          <Feather name="layers" size={14} color="#818cf8" style={{ marginRight: 6 }} />
                          <Text style={styles.chartHeaderTitle}>DATABASE BREAKDOWN</Text>
                        </View>
                        <Text style={[styles.chartHeaderCount, { color: "#fbbf24" }]}>
                          {modalData.totalAvailable} Available
                        </Text>
                      </View>

                      <View style={styles.inventoryGrid}>
                        <View style={styles.inventoryTile}>
                          <Text style={[styles.inventoryValue, { color: "#a5b4fc" }]}>
                            {selectedKeyword.totalPrelimsCount || 20}
                          </Text>
                          <Text style={styles.inventoryLabel}>Prelims</Text>
                        </View>

                        <View style={styles.inventoryTile}>
                          <Text style={[styles.inventoryValue, { color: "#fbbf24" }]}>Active</Text>
                          <Text style={styles.inventoryLabel}>AI Drill</Text>
                        </View>

                        <View style={styles.inventoryTile}>
                          <Text style={[styles.inventoryValue, { color: "#34d399" }]}>Daily</Text>
                          <Text style={styles.inventoryLabel}>Quiz</Text>
                        </View>

                        <View style={styles.inventoryTile}>
                          <Text style={[styles.inventoryValue, { color: "#67e8f9" }]}>
                            {selectedKeyword.totalMainsCount || 5}
                          </Text>
                          <Text style={styles.inventoryLabel}>Mains</Text>
                        </View>
                      </View>

                      <View style={styles.targetBanner}>
                        <View style={styles.targetBannerLeft}>
                          <Feather name="target" size={14} color="#818cf8" style={{ marginRight: 8 }} />
                          <Text style={styles.targetBannerText}>
                            Complete <Text style={{ fontWeight: "bold", color: colors.text }}>3 drills</Text> to trigger Tier II Rank
                          </Text>
                        </View>
                        <Text style={styles.targetBenchmark}>Target: 85%</Text>
                      </View>
                    </View>
                  )}
                </View>

                {/* SPEED PRACTICE MATRIX (1-Click Launchers) */}
                <View style={styles.speedMatrixCard}>
                  <View style={styles.speedMatrixHeader}>
                    <View style={styles.speedMatrixTitleRow}>
                      <Feather name="zap" size={14} color="#fbbf24" style={{ marginRight: 6 }} />
                      <Text style={styles.speedMatrixTitle}>SPEED PRACTICE MATRIX</Text>
                    </View>
                    <Text style={styles.speedMatrixTag}>1-Click Drill</Text>
                  </View>

                  <View style={styles.speedButtonsRow}>
                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync();
                        setSelectedKeyword(null);
                        navigation.navigate("AiPrelims", {
                          topic: selectedKeyword.keyword,
                          count: 5,
                        });
                      }}
                      style={styles.speedBtn}
                    >
                      <View style={styles.speedBtnTop}>
                        <View style={styles.speedBtnTitleRow}>
                          <Feather name="zap" size={14} color="#fb923c" style={{ marginRight: 6 }} />
                          <Text style={styles.speedBtnTitle}>5-MCQ Sprint</Text>
                        </View>
                        <Feather name="chevron-right" size={14} color="#64748b" />
                      </View>
                      <Text style={styles.speedBtnSub}>7-Min quick evaluation</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync();
                        setSelectedKeyword(null);
                        navigation.navigate("AiPrelims", {
                          topic: selectedKeyword.keyword,
                          count: 10,
                        });
                      }}
                      style={styles.speedBtn}
                    >
                      <View style={styles.speedBtnTop}>
                        <View style={styles.speedBtnTitleRow}>
                          <Feather name="target" size={14} color="#818cf8" style={{ marginRight: 6 }} />
                          <Text style={styles.speedBtnTitle}>10-MCQ Exam</Text>
                        </View>
                        <Feather name="chevron-right" size={14} color="#64748b" />
                      </View>
                      <Text style={styles.speedBtnSub}>Comprehensive concept drill</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* DUAL ACTION MAIN CTAS */}
                <View style={styles.mainCtaRow}>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync();
                      setSelectedKeyword(null);
                      navigation.navigate("AiPrelims", {
                        topic: selectedKeyword.keyword,
                      });
                    }}
                    style={{ flex: 1 }}
                  >
                    <LinearGradient
                      colors={["#f59e0b", "#ea580c"]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.mainCtaBtn}
                    >
                      <Feather name="play" size={16} color="#030712" style={{ marginRight: 6 }} />
                      <Text style={styles.mainCtaText}>AI Prelims Drill</Text>
                    </LinearGradient>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync();
                      setSelectedKeyword(null);
                      navigation.navigate("EvaluateMains", {
                        topic: selectedKeyword.keyword,
                        prefillQuestion: `Analyze the key issues and strategic significance of ${selectedKeyword.keyword} in modern Indian governance and development.`,
                      });
                    }}
                    style={{ flex: 1 }}
                  >
                    <LinearGradient
                      colors={["#06b6d4", "#2563eb"]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.mainCtaBtn}
                    >
                      <Feather name="edit-3" size={16} color="#030712" style={{ marginRight: 6 }} />
                      <Text style={styles.mainCtaText}>Mains Portal</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                </View>

                {/* RELATED SYLLABUS ITEMS */}
                {relatedKeywords.length > 0 && (
                  <View style={styles.relatedCard}>
                    <View style={styles.relatedHeader}>
                      <View style={styles.relatedTitleRow}>
                        <Feather name="compass" size={14} color="#c084fc" style={{ marginRight: 6 }} />
                        <Text style={styles.relatedTitle}>RELATED SYLLABUS ITEMS</Text>
                      </View>
                      <Text style={styles.relatedTag}>Category View</Text>
                    </View>

                    <View style={styles.relatedGrid}>
                      {relatedKeywords.map((rel) => {
                        const relStats = userAttendance[rel.id];
                        const relSolved = relStats
                          ? (relStats.prelimsUnlimitedAttended || relStats.prelimsAttended || 0) +
                            (relStats.aiPrelimsAttended || 0) +
                            (relStats.quizSeriesAttended || 0) +
                            (relStats.mainsAttended || 0)
                          : 0;
                        const relTotal = rel.totalOccurrences || 25;
                        const relAttempted = relSolved > 0;

                        return (
                          <TouchableOpacity
                            key={rel.id}
                            onPress={() => {
                              Haptics.impactAsync();
                              setSelectedKeyword(rel);
                            }}
                            style={[
                              styles.relatedItem,
                              relAttempted && styles.relatedItemAttempted,
                            ]}
                          >
                            <View style={styles.relatedItemLeft}>
                              <View
                                style={[
                                  styles.statusDotSmall,
                                  {
                                    backgroundColor: relAttempted ? "#34d399" : "#475569",
                                  },
                                ]}
                              />
                              <Text
                                style={[
                                  styles.relatedItemName,
                                  relAttempted && { color: "#34d399" },
                                ]}
                                numberOfLines={1}
                              >
                                {rel.keyword}
                              </Text>
                            </View>
                            <Text style={styles.relatedItemRatio}>
                              {relSolved}/{relTotal}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

// Subcomponent: Animated Chart Column
function ChartColumn({
  label,
  value,
  maxValue,
  colors: gradientColors,
}: {
  label: string;
  value: number;
  maxValue: number;
  colors: string[];
}) {
  const baseColors = useColors();
  const themeColors = {
    ...baseColors,
    background: "#fff9f2",
    card: "#f9f7f4",
    border: "#e5e0d8",
    text: "#333333",
    mutedForeground: "#8b5a2b",
    primary: "#f97316",
    tint: "#f97316"
  };
  const styles = useMemo(() => makeStyles(themeColors), [themeColors]);
  const heightPct = maxValue > 0 ? Math.min(100, Math.max(12, (value / maxValue) * 100)) : 12;

  return (
    <View style={styles.chartColWrap}>
      <Text style={styles.chartColValue}>{value}</Text>
      <View style={styles.chartColTrack}>
        <LinearGradient
          colors={gradientColors}
          start={{ x: 0, y: 1 }}
          end={{ x: 0, y: 0 }}
          style={[styles.chartColFill, { height: `${heightPct}%` }]}
        />
      </View>
      <Text style={styles.chartColLabel}>{label}</Text>
    </View>
  );
}

function makeStyles(colors: any) {
  return StyleSheet.create({
  root: { flex: 1 },
  loadingText: {
    color: colors.mutedForeground,
    fontSize: 13,
    fontFamily: "Outfit-Medium",
    marginTop: 14,
    letterSpacing: 0.5,
  },
  glowIndigo: {
    position: "absolute",
    top: -120,
    left: -80,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: "rgba(99, 102, 241, 0.12)",
  },
  glowFuchsia: {
    position: "absolute",
    top: 240,
    right: -100,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: "rgba(192, 132, 252, 0.08)",
  },
  glowEmerald: {
    position: "absolute",
    bottom: -100,
    left: 40,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: "rgba(16, 185, 129, 0.06)",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerCenter: {
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
    letterSpacing: -0.3,
  },
  scrollContainer: {
    padding: 16,
    paddingBottom: 48,
    gap: 16,
  },
  // Hero Card
  heroCard: {
    backgroundColor: "rgba(17, 24, 39, 0.8)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 24,
    padding: 20,
    position: "relative",
    overflow: "hidden",
  },
  heroTopLine: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 2,
  },
  engineBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: "rgba(99, 102, 241, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(99, 102, 241, 0.25)",
    marginBottom: 12,
  },
  engineBadgeText: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: "#a5b4fc",
    letterSpacing: 1,
  },
  heroTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 18,
  },
  heroIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "rgba(99, 102, 241, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(99, 102, 241, 0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroMainTitle: {
    fontSize: 22,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
    letterSpacing: -0.5,
  },
  heroSubText: {
    fontSize: 11,
    fontFamily: "Outfit-Medium",
    color: colors.mutedForeground,
    lineHeight: 16,
    marginTop: 2,
  },
  statCardsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: "rgba(11, 15, 25, 0.8)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 16,
    padding: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  statCardCovered: {
    backgroundColor: "rgba(6, 78, 59, 0.15)",
    borderColor: "rgba(16, 185, 129, 0.25)",
  },
  statCardPending: {
    backgroundColor: "rgba(136, 19, 55, 0.15)",
    borderColor: "rgba(244, 63, 94, 0.25)",
  },
  statCardValue: {
    fontSize: 22,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
  },
  statCardLabel: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 2,
  },
  statCardLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusDotSmall: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  macroProgressRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(3, 7, 18, 0.6)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 16,
    padding: 12,
    gap: 14,
  },
  macroCircularWrap: {
    position: "relative",
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  macroCircularInner: {
    position: "absolute",
    alignItems: "center",
  },
  macroCircularPct: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
  },
  macroProgressInfo: {
    flex: 1,
  },
  macroProgressTitle: {
    fontSize: 13,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
  },
  macroProgressSub: {
    fontSize: 10,
    fontFamily: "Outfit-Medium",
    color: colors.mutedForeground,
    marginTop: 2,
    lineHeight: 14,
  },
  // GS Matrix Macro Breakdown
  gsMatrixCard: {
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 24,
    padding: 18,
  },
  gsMatrixHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 14,
  },
  gsMatrixTitleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  gsMatrixTitle: {
    fontSize: 14,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
  },
  gsMatrixSub: {
    fontSize: 10,
    fontFamily: "Outfit-Medium",
    color: colors.mutedForeground,
    marginTop: 2,
  },
  gsMatrixPctBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.25)",
  },
  gsMatrixPctBadgeText: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: "#34d399",
  },
  gsPaperList: {
    gap: 10,
  },
  gsPaperItem: {
    backgroundColor: "rgba(3, 7, 18, 0.5)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  gsPaperItemHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  gsPaperLabelWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
    paddingRight: 10,
  },
  gsPaperCode: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    letterSpacing: 0.5,
  },
  gsPaperDesc: {
    fontSize: 11,
    fontFamily: "Outfit-Medium",
    color: colors.mutedForeground,
    flex: 1,
  },
  gsPaperCount: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
  },
  gsProgressBarTrack: {
    height: 5,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 3,
    overflow: "hidden",
  },
  gsProgressBarFill: {
    height: "100%",
    borderRadius: 3,
  },
  // Filter & Search Center
  filterCommandCenter: {
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 24,
    padding: 16,
    gap: 14,
  },
  searchInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(11, 15, 25, 0.9)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 48,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Outfit-Medium",
    color: colors.text,
    paddingVertical: 0,
  },
  statusSegmentWrap: {
    flexDirection: "row",
    backgroundColor: "rgba(11, 15, 25, 0.8)",
    borderRadius: 14,
    padding: 4,
    gap: 4,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
  },
  statusSegmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: 10,
    gap: 4,
  },
  statusSegmentBtnActiveAll: {
    backgroundColor: "#6366f1",
  },
  statusSegmentBtnActiveCovered: {
    backgroundColor: "#34d399",
  },
  statusSegmentBtnActivePending: {
    backgroundColor: "#f43f5e",
  },
  statusSegmentText: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
  },
  statusSegmentTextActive: {
    color: colors.text,
  },
  statusSegmentTextActiveDark: {
    color: "#030712",
  },
  filterSectionRow: {
    gap: 8,
  },
  filterSectionLabel: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    letterSpacing: 1,
    marginLeft: 4,
  },
  horizontalPills: {
    gap: 8,
    paddingBottom: 2,
  },
  paperPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(11, 15, 25, 0.8)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  paperPillActive: {
    backgroundColor: "rgba(99, 102, 241, 0.25)",
    borderColor: "#6366f1",
  },
  paperPillText: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
  },
  paperPillTextActive: {
    color: colors.text,
  },
  categoryPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(11, 15, 25, 0.8)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  categoryPillActive: {
    backgroundColor: "#6366f1",
    borderColor: "#818cf8",
  },
  categoryPillText: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
  },
  categoryPillTextActive: {
    color: colors.text,
  },
  clearFiltersBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    alignSelf: "flex-end",
  },
  clearFiltersText: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: "#fbbf24",
  },
  // Concepts List
  listSection: {
    gap: 12,
  },
  listSectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 4,
  },
  listSectionTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
  },
  listSectionTitle: {
    fontSize: 14,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
  },
  listSectionSub: {
    fontSize: 10,
    fontFamily: "Outfit-Medium",
    color: colors.mutedForeground,
  },
  emptyBox: {
    padding: 32,
    borderRadius: 20,
    backgroundColor: "rgba(15, 23, 42, 0.4)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(99, 102, 241, 0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 12,
    fontFamily: "Outfit-Medium",
    color: colors.mutedForeground,
    textAlign: "center",
    maxWidth: 240,
  },
  conceptsContainer: {
    gap: 10,
  },
  conceptCard: {
    backgroundColor: "rgba(15, 23, 42, 0.7)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  conceptCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  conceptTitle: {
    flex: 1,
    fontSize: 14,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
    lineHeight: 19,
  },
  ratioBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  ratioBadgeDefault: {
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  ratioBadgeCovered: {
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    borderColor: "rgba(16, 185, 129, 0.25)",
  },
  ratioBadgeText: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
  },
  conceptProgressBarTrack: {
    height: 3.5,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 2,
    overflow: "hidden",
  },
  conceptProgressBarFill: {
    height: "100%",
    borderRadius: 2,
  },
  conceptCardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  conceptMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  paperMicroBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  paperMicroText: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  conceptCategoryText: {
    fontSize: 10,
    fontFamily: "Outfit-Medium",
    color: colors.mutedForeground,
    flex: 1,
  },
  coveredPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: "rgba(16, 185, 129, 0.12)",
  },
  coveredPillText: {
    fontSize: 8,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: "#34d399",
    letterSpacing: 0.5,
  },
  loadMoreBtn: {
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: "rgba(15, 23, 42, 0.8)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  loadMoreText: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: "#a5b4fc",
    letterSpacing: 0.5,
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(3, 7, 18, 0.85)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#0b0f19",
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    borderBottomWidth: 0,
    paddingTop: 14,
    paddingHorizontal: 20,
    maxHeight: height * 0.88,
  },
  modalDragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    alignSelf: "center",
    marginBottom: 14,
  },
  modalCloseBtn: {
    position: "absolute",
    top: 14,
    right: 18,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },
  modalScrollContainer: {
    paddingBottom: 40,
    gap: 16,
  },
  modalMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingRight: 40,
  },
  modalPaperBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  modalPaperBadgeText: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  modalStatusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  modalStatusCovered: {
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    borderColor: "rgba(16, 185, 129, 0.25)",
  },
  modalStatusReady: {
    backgroundColor: "rgba(99, 102, 241, 0.12)",
    borderColor: "rgba(99, 102, 241, 0.25)",
  },
  modalStatusBadgeText: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    textTransform: "uppercase",
  },
  modalTopicTitle: {
    fontSize: 20,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
    lineHeight: 26,
    letterSpacing: -0.3,
  },
  modalHeroRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(3, 7, 18, 0.7)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 20,
    padding: 16,
    gap: 16,
  },
  modalGaugeContainer: {
    position: "relative",
    width: 84,
    height: 84,
    alignItems: "center",
    justifyContent: "center",
  },
  modalGaugeInner: {
    position: "absolute",
    alignItems: "center",
  },
  modalGaugePct: {
    fontSize: 16,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
  },
  modalGaugeSub: {
    fontSize: 8,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    textTransform: "uppercase",
    marginTop: 1,
  },
  modalHeroStats: {
    flex: 1,
  },
  modalHeroValue: {
    fontSize: 24,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
    lineHeight: 28,
  },
  modalHeroLabel: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 2,
    marginBottom: 8,
  },
  modalPillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  modalPendingPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.25)",
  },
  modalPendingPillText: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: "#fbbf24",
  },
  modalMasteryPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  modalMasteryPillText: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  // Modal Chart Card
  modalChartCard: {
    backgroundColor: "rgba(3, 7, 18, 0.5)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 20,
    padding: 16,
  },
  chartInner: {
    gap: 12,
  },
  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  chartHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  chartHeaderTitle: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    letterSpacing: 1,
  },
  chartHeaderCount: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: "#34d399",
  },
  chartColumnsRow: {
    flexDirection: "row",
    height: 100,
    alignItems: "flex-end",
    justifyContent: "space-around",
    paddingTop: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
    paddingBottom: 8,
  },
  chartColWrap: {
    alignItems: "center",
    width: 55,
  },
  chartColValue: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
    marginBottom: 4,
  },
  chartColTrack: {
    width: 22,
    height: 60,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderRadius: 6,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  chartColFill: {
    width: "100%",
    borderRadius: 6,
  },
  chartColLabel: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    marginTop: 6,
  },
  multiTrackWrap: {
    gap: 6,
    paddingTop: 4,
  },
  multiTrackHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  multiTrackLabel: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    textTransform: "uppercase",
  },
  multiTrackValues: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
  },
  multiTrackBar: {
    height: 6,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderRadius: 3,
    flexDirection: "row",
    overflow: "hidden",
  },
  multiTrackSegment: {
    height: "100%",
  },
  inventoryGrid: {
    flexDirection: "row",
    gap: 8,
  },
  inventoryTile: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 12,
    padding: 10,
    alignItems: "center",
  },
  inventoryValue: {
    fontSize: 16,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  inventoryLabel: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    marginTop: 2,
    textTransform: "uppercase",
  },
  targetBanner: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "rgba(99, 102, 241, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(99, 102, 241, 0.2)",
    borderRadius: 12,
    padding: 10,
  },
  targetBannerLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    paddingRight: 8,
  },
  targetBannerText: {
    fontSize: 10,
    fontFamily: "Outfit-Medium",
    color: colors.mutedForeground,
  },
  targetBenchmark: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: "#818cf8",
  },
  // Speed Matrix Card
  speedMatrixCard: {
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  speedMatrixHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  speedMatrixTitleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  speedMatrixTitle: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    letterSpacing: 1,
  },
  speedMatrixTag: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: "#fbbf24",
    textTransform: "uppercase",
  },
  speedButtonsRow: {
    flexDirection: "row",
    gap: 10,
  },
  speedBtn: {
    flex: 1,
    backgroundColor: "rgba(3, 7, 18, 0.7)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  speedBtnTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  speedBtnTitleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  speedBtnTitle: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.text,
  },
  speedBtnSub: {
    fontSize: 9,
    fontFamily: "Outfit-Medium",
    color: colors.mutedForeground,
  },
  // Dual CTAs
  mainCtaRow: {
    flexDirection: "row",
    gap: 12,
  },
  mainCtaBtn: {
    height: 48,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  mainCtaText: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: "#030712",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  // Related Items
  relatedCard: {
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  relatedHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  relatedTitleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  relatedTitle: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    letterSpacing: 1,
  },
  relatedTag: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
  },
  relatedGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  relatedItem: {
    width: (width - 80) / 2,
    backgroundColor: "rgba(3, 7, 18, 0.6)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 12,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  relatedItemAttempted: {
    backgroundColor: "rgba(6, 78, 59, 0.15)",
    borderColor: "rgba(16, 185, 129, 0.2)",
  },
  relatedItemLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  relatedItemName: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
    flex: 1,
  },
  relatedItemRatio: {
    fontSize: 9,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: colors.mutedForeground,
  },
});
}
