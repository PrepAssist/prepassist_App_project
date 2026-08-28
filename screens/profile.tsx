import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import Feather from 'react-native-vector-icons/Feather';
import { auth, db } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { useNavigation } from '@react-navigation/native';

import { useAuth } from "@/contexts/AuthContext";

export default function ProfileScreen() {
  const colors = useColors();
  const navigation = useNavigation<any>();
  const { signOut } = useAuth();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchUser = async () => {
      const user = auth.currentUser;
      if (user) {
        const docSnap = await getDoc(doc(db, "users", user.uid));
        setProfile({
          name: (docSnap.exists() && docSnap.data().fullName) ? docSnap.data().fullName : (user.displayName || "Explorer"),
          email: user.email,
          credits: docSnap.exists() ? docSnap.data().credits : 0,
          tier: docSnap.exists() ? docSnap.data().tier : "free",
        });
      }
      setLoading(false);
    };
    fetchUser();
  }, []);

  const handleLogout = async () => {
    try {
      await signOut();
      // router.dismissAll() equivalent for bare React Navigation is handled by replace
      navigation.replace("Login");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  if (loading) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={["top"]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.foreground }]}>Profile Coordinates</Text>
        <TouchableOpacity
          onPress={() => {
            if (navigation?.canGoBack && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Tabs');
            }
          }}
          style={[styles.closeBtn, { backgroundColor: colors.card }]}
        >
          <Feather name="x" size={20} color={colors.foreground} />
        </TouchableOpacity>
      </View>
      <View style={styles.content}>
        
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
           <Text style={[styles.label, { color: colors.mutedForeground }]}>DISPLAY IDENTIFICATION</Text>
           <Text style={[styles.value, { color: colors.foreground }]}>{profile?.name}</Text>
        </View>

        <View style={[styles.creditCard, { backgroundColor: "rgba(99, 102, 241, 0.05)", borderColor: "rgba(99, 102, 241, 0.2)" }]}>
           <View style={styles.iconWrap}>
             <Feather name="zap" size={24} color="#818CF8" />
           </View>
           <Text style={[styles.label, { color: "#818CF8", marginTop: 16 }]}>AVAILABLE INTELLIGENCE CACHE</Text>
           <Text style={[styles.creditsValue, { color: colors.foreground }]}>{profile?.credits}</Text>
           
           <View style={styles.divider} />
           
           <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
             <Text style={{ fontSize: 13, color: colors.mutedForeground }}>Current Plan</Text>
             <View style={styles.tierBadge}>
               <Text style={styles.tierText}>{String(profile?.tier).toUpperCase()} TIER</Text>
             </View>
           </View>

           <TouchableOpacity 
             style={{ marginTop: 24, paddingVertical: 12, paddingHorizontal: 20, backgroundColor: "rgba(99, 102, 241, 0.1)", borderRadius: 12, borderWidth: 1, borderColor: "rgba(99, 102, 241, 0.2)", flexDirection: "row", alignItems: "center", gap: 8 }}
             onPress={() => navigation.navigate("CreditLedger")}
           >
             <Feather name="list" size={16} color="#818CF8" />
             <Text style={{ fontSize: 12, color: "#818CF8", letterSpacing: 0.5 }}>VIEW EXECUTION LEDGER</Text>
           </TouchableOpacity>
        </View>

        <View style={styles.actionsContainer}>
          <TouchableOpacity 
            style={[styles.actionBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => {
              if (navigation.canGoBack()) {
                navigation.goBack();
              }
              setTimeout(() => {
                navigation.navigate("Tabs", { screen: "More" });
              }, 100);
            }}
          >
            <Feather name="shield" size={18} color={colors.foreground} />
            <Text style={[styles.actionBtnText, { color: colors.foreground }]}>Account Details</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.actionBtn, { backgroundColor: "rgba(239, 68, 68, 0.05)", borderColor: "rgba(239, 68, 68, 0.2)" }]}
            onPress={handleLogout}
          >
            <Feather name="log-out" size={18} color="#EF4444" />
            <Text style={[styles.actionBtnText, { color: "#EF4444" }]}>Logout</Text>
          </TouchableOpacity>
        </View>

      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: "rgba(150,150,150,0.1)", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 24, },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  content: { flex: 1, padding: 20, gap: 16 },
  card: { padding: 20, borderRadius: 24, borderWidth: 1 },
  label: { fontSize: 10, letterSpacing: 1 },
  value: { fontSize: 18, marginTop: 8 },
  creditCard: { padding: 32, borderRadius: 32, borderWidth: 1, alignItems: "center" },
  iconWrap: { width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(99, 102, 241, 0.1)", borderWidth: 1, borderColor: "rgba(99, 102, 241, 0.3)", alignItems: "center", justifyContent: "center" },
  creditsValue: { fontSize: 64, marginTop: 8, letterSpacing: -2 },
  divider: { height: 1, backgroundColor: "rgba(150,150,150,0.2)", width: "100%", marginVertical: 20 },
  tierBadge: { backgroundColor: "rgba(251, 191, 36, 0.1)", borderWidth: 1, borderColor: "rgba(251, 191, 36, 0.3)", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  tierText: { color: "#FBBF24", fontSize: 11, letterSpacing: 1 },
  actionsContainer: { flexDirection: "row", marginTop: 8, gap: 12 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", padding: 14, borderRadius: 16, borderWidth: 1, gap: 8 },
  actionBtnText: { fontSize: 14, }
});
