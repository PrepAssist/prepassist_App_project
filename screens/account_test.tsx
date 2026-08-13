import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Alert, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import Feather from 'react-native-vector-icons/Feather';
import { auth, db } from "@/lib/firebase";
import { doc, getDoc, deleteDoc, updateDoc } from "firebase/firestore";
import { useNavigation } from '@react-navigation/native';
import { useAuth } from "@/contexts/AuthContext";

export default function AccountScreen() {
  const colors = useColors();
  const navigation = useNavigation<any>();
  const { signOut, profile, loading: authLoading } = useAuth();
  
  const loading = authLoading;

  const [isEditing, setIsEditing] = useState(false);
  const [fullName, setFullName] = useState(profile?.fullName || "");
  const [phoneNumber, setPhoneNumber] = useState(profile?.phoneNumber || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName || "");
      setPhoneNumber(profile.phoneNumber || "");
    }
  }, [profile]);

  const handleSaveProfile = async () => {
    if (!fullName.trim() || phoneNumber.length < 10) {
      Alert.alert("Invalid Data", "Full name and a 10-digit phone number are required.");
      return;
    }
    setSaving(true);
    try {
      if (auth.currentUser) {
        await updateDoc(doc(db, "users", auth.currentUser.uid), {
          fullName: fullName.trim(),
          phoneNumber: phoneNumber.trim()
        });
      }
      setIsEditing(false);
    } catch (e: any) {
      Alert.alert("Error", "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      // router.dismissAll() equivalent for bare React Navigation is handled by replace
      navigation.replace("Login");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account",
      "Are you sure you want to permanently delete your account? This action cannot be undone and all your synced notes will be lost.",
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Delete", 
          style: "destructive", 
          onPress: async () => {
            try {
              if (auth.currentUser) {
                // Delete user document in Firestore
                await deleteDoc(doc(db, "users", auth.currentUser.uid));
                // Delete auth user
                await auth.currentUser.delete();
                // Logout to clear state
                await signOut();
                // router.dismissAll() equivalent for bare React Navigation is handled by replace
                navigation.replace("Login");
              }
            } catch (error: any) {
              console.error("Account deletion failed:", error);
              if (error.code === 'auth/requires-recent-login') {
                 Alert.alert("Action Required", "For security reasons, please log out and log back in before deleting your account.");
              } else {
                 Alert.alert("Error", error.message);
              }
            }
          }
        }
      ]
    );
  };

  if (loading) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{ color: colors.mutedForeground, marginTop: 16, }}>Decrypting Identity Vector...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={["top"]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.foreground }]}>Account Security Array</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.closeBtn, { backgroundColor: colors.card }]}>
          <Feather name="x" size={20} color={colors.foreground} />
        </TouchableOpacity>
      </View>
      <View style={styles.content}>n      </View>n    </SafeAreaView>n  );n}
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: "rgba(150,150,150,0.1)", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 24, },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  content: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, gap: 16 },
  card: { padding: 20, borderRadius: 24, borderWidth: 1 },
  label: { fontSize: 10, letterSpacing: 1 },
  value: { fontSize: 16, marginTop: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  desc: { fontSize: 13, },
  lockedBtn: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, marginTop: 12, gap: 6 },
  lockedText: { fontSize: 12, letterSpacing: 0.5 },
  logoutBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 12, padding: 16, borderRadius: 16, borderWidth: 1, backgroundColor: "rgba(239, 68, 68, 0.05)" },
  logoutText: { fontSize: 16, color: "#EF4444" }
});
