import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  TextInput,
  FlatList,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Feather from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';

import { useColors } from "@/hooks/useColors";

import { useAuth } from "@/contexts/AuthContext";
import { fetchCreditUsageHistory, CreditUsageRecord } from "@/lib/sync";

export default function CreditLedgerScreen() {
  const navigation = useNavigation<any>();
  const colors = useColors();
  const { user, profile } = useAuth();
  const [history, setHistory] = useState<CreditUsageRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (user) {
      fetchCreditUsageHistory(user.uid)
        .then((data) => {
          setHistory(data);
          setIsLoading(false);
        })
        .catch((err) => {
          console.error(err);
          setIsLoading(false);
        });
    } else {
      setIsLoading(false);
    }
  }, [user]);

  const filteredHistory = history.filter((h) =>
    h.featureName.toLowerCase().includes(search.toLowerCase())
  );

  const currentBalance = profile?.credits !== undefined ? profile.credits : 0;

  const renderItem = ({ item }: { item: CreditUsageRecord }) => {
    const isDeduction = item.cost > 0;
    const displayAmount = Math.abs(item.cost).toFixed(1);

    let dateObj = new Date();
    if (item.createdAt) {
      const ca = item.createdAt as any;
      if (ca.toDate) dateObj = ca.toDate();
      else if (ca.seconds) dateObj = new Date(ca.seconds * 1000);
      else dateObj = new Date(ca);
    }

    const dateStr = dateObj.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    return (
      <View style={[styles.recordCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.recordLeft}>
          <View
            style={[
              styles.recordIconBox,
              isDeduction
                ? { backgroundColor: "rgba(239, 68, 68, 0.1)", borderColor: "rgba(239, 68, 68, 0.2)" }
                : { backgroundColor: "rgba(16, 185, 129, 0.1)", borderColor: "rgba(16, 185, 129, 0.2)" },
            ]}
          >
            <Feather
              name={isDeduction ? "arrow-down-right" : "arrow-up-right"}
              size={18}
              color={isDeduction ? "#EF4444" : "#10B981"}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.recordTitle, { color: colors.foreground }]} numberOfLines={1}>
              {item.featureName}
            </Text>
            <View style={styles.recordTimeWrap}>
              <Feather name="clock" size={10} color={colors.mutedForeground} />
              <Text style={[styles.recordTime, { color: colors.mutedForeground }]}>{dateStr}</Text>
            </View>
          </View>
        </View>
        <View style={styles.recordRight}>
          <Text
            style={[
              styles.recordAmount,
              { color: isDeduction ? "#EF4444" : "#10B981" },
            ]}
          >
            {isDeduction ? "-" : "+"}
            {displayAmount}
          </Text>
          <Text style={[styles.recordCr, { color: isDeduction ? "#EF4444" : "#10B981" }]}>CR</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={["top", "bottom"]}>
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.background }]}>
          <View style={styles.headerLeft}>
            <View style={[styles.zapIconBox, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
              <Feather name="zap" size={24} color="#F59E0B" />
            </View>
            <View>
              <Text style={[styles.headerTitle, { color: colors.foreground }]}>AI Compute Ledger</Text>
              <Text style={[styles.headerSubtitle, { color: colors.mutedForeground }]}>Absolute Execution History</Text>
            </View>
          </View>
          <View style={styles.headerRight}>
            <View style={styles.balanceBox}>
              <Text style={[styles.balanceLabel, { color: colors.mutedForeground }]}>Current Balance</Text>
              <Text style={styles.balanceValue}>{currentBalance.toFixed(1)} Cr</Text>
            </View>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={[styles.closeBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Feather name="x" size={20} color={colors.foreground} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Search */}
        <View style={[styles.searchContainer, { borderBottomColor: colors.border, backgroundColor: colors.background }]}>
          <Feather name="search" size={16} color={colors.mutedForeground} style={styles.searchIcon} />
          <TextInput
            style={[styles.searchInput, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Search execution traces..."
            placeholderTextColor={colors.mutedForeground}
            value={search}
            onChangeText={setSearch}
          />
        </View>

        {/* List */}
        <View style={styles.listContainer}>
          {isLoading ? (
            <View style={styles.centerWrap}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>Syncing Matrices...</Text>
            </View>
          ) : filteredHistory.length === 0 ? (
            <View style={styles.centerWrap}>
              <View style={[styles.emptyIconBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Feather name="zap" size={32} color={colors.mutedForeground} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No execution records found.</Text>
              <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>Your ledger is completely clean.</Text>
            </View>
          ) : (
            <FlatList
              data={filteredHistory}
              keyExtractor={(item, idx) => item.id || idx.toString()}
              renderItem={renderItem}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
            />
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safeArea: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.05)",
    backgroundColor: "rgba(255,255,255,0.02)",
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  zapIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "rgba(249, 115, 22, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(249, 115, 22, 0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 16,
    fontFamily: "Inter_800ExtraBold",
    color: "#fff",
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 9,
    fontFamily: "Inter_700Bold",
    color: "rgba(165, 180, 252, 0.6)",
    textTransform: "uppercase",
    letterSpacing: 1.5,
    marginTop: 2,
  },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 12 },
  balanceBox: { alignItems: "flex-end", display: "flex" }, 
  balanceLabel: {
    fontSize: 8,
    fontFamily: "Inter_800ExtraBold",
    color: "rgba(255,255,255,0.4)",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  balanceValue: {
    fontSize: 14,
    fontFamily: "Inter_800ExtraBold",
    color: "#FB923C",
    marginTop: 1,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.05)",
    alignItems: "center",
    justifyContent: "center",
  },
  searchContainer: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.05)",
    backgroundColor: "rgba(0,0,0,0.2)",
  },
  searchIcon: { position: "absolute", left: 32, top: 29, zIndex: 1 },
  searchInput: {
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 12,
    paddingVertical: 12,
    paddingLeft: 42,
    paddingRight: 16,
    color: "#fff",
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  listContainer: { flex: 1 },
  listContent: { padding: 16, gap: 12 },
  centerWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 40 },
  loadingText: {
    fontSize: 10,
    fontFamily: "Inter_800ExtraBold",
    color: "rgba(255,255,255,0.4)",
    textTransform: "uppercase",
    letterSpacing: 1.5,
    marginTop: 16,
  },
  emptyIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.05)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
    color: "rgba(255,255,255,0.6)",
  },
  emptySubtitle: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    marginTop: 4,
  },
  recordCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  recordLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  recordIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  recordTitle: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
    color: "rgba(255,255,255,0.9)",
  },
  recordTimeWrap: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  recordTime: {
    fontSize: 9,
    fontFamily: "Inter_600SemiBold",
    color: "rgba(255,255,255,0.4)",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  recordRight: { alignItems: "flex-end" },
  recordAmount: {
    fontSize: 18,
    fontFamily: "Inter_800ExtraBold",
  },
  recordCr: {
    fontSize: 8,
    fontFamily: "Inter_800ExtraBold",
    textTransform: "uppercase",
    letterSpacing: 1.5,
    opacity: 0.7,
  },
});
