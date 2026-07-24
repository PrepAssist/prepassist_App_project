import React, { useState, useEffect } from "react";
import {  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";
import Feather from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { sendEmailVerification } from "firebase/auth";
import { auth } from "@/lib/firebase";

export default function VerifyEmailScreen() {
  const colors = useColors();
  const { user, signOut } = useAuth();
  const navigation = useNavigation<any>();
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (user && user.emailVerified) {
      navigation.replace("Tabs" as any);
    }
  }, [user]);

  const handleResend = async () => {
    setLoading(true);
    try {
      if (auth.currentUser) {
        await sendEmailVerification(auth.currentUser);
        Alert.alert("Success", "Verification email sent! Please check your inbox and spam folder.");
      }
    } catch (error: any) {
      Alert.alert("Error", error.message || "Failed to send email. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  const handleCheckStatus = async () => {
    setChecking(true);
    try {
      if (auth.currentUser) {
        await auth.currentUser.reload();
        if (auth.currentUser.emailVerified) {
          Alert.alert("Success", "Email verified successfully!");
          navigation.replace("Tabs" as any);
        } else {
          Alert.alert("Not Verified", "Your email is not verified yet. Please click the link in your email.");
        }
      }
    } catch (error: any) {
      Alert.alert("Error", "Failed to check status. Please try again.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={["top", "bottom"]}>
      <View style={styles.container}>
        <View style={[styles.iconContainer, { backgroundColor: colors.primary + "15" }]}>
          <Feather name="shield" size={64} color={colors.primary} />
        </View>

        <Text style={[styles.title, { color: colors.foreground }]}>
          Verify Your Identity
        </Text>

        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
          To secure your account, we require email verification. We sent a link to:
        </Text>
        <Text style={[styles.emailText, { color: colors.foreground }]}>
          {user?.email}
        </Text>

        <TouchableOpacity 
          style={[styles.primaryButton, { backgroundColor: colors.primary }]}
          onPress={handleCheckStatus}
          disabled={checking || loading}
          activeOpacity={0.8}
        >
          {checking ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={styles.primaryButtonText}>I have verified my email</Text>
              <Feather name="refresh-ccw" size={18} color="#fff" style={{ marginLeft: 8 }} />
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.secondaryButton, { borderColor: colors.border }]}
          onPress={handleResend}
          disabled={loading || checking}
          activeOpacity={0.7}
        >
          {loading ? (
            <ActivityIndicator color={colors.foreground} />
          ) : (
            <>
              <Text style={[styles.secondaryButtonText, { color: colors.foreground }]}>Resend Link</Text>
              <Feather name="mail" size={18} color={colors.foreground} style={{ marginLeft: 8 }} />
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity 
          style={styles.logoutButton}
          onPress={async () => {
            await signOut();
            // router.dismissAll() equivalent for bare React Navigation is handled by replace
            navigation.replace("Login");
          }}
        >
          <Text style={[styles.logoutText, { color: colors.primary }]}>LOG OUT</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: {
    flex: 1,
    padding: 32,
    justifyContent: "center",
    alignItems: "center",
  },
  iconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 32,
  },
  title: {
    fontFamily: "Inter_800ExtraBold",
    fontSize: 28,
    marginBottom: 16,
    textAlign: "center",
  },
  subtitle: {
    fontFamily: "Inter_500Medium",
    fontSize: 15,
    textAlign: "center",
    lineHeight: 24,
    marginBottom: 8,
  },
  emailText: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    textAlign: "center",
    marginBottom: 48,
  },
  primaryButton: {
    width: "100%",
    paddingVertical: 16,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryButtonText: {
    color: "#ffffff",
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  secondaryButton: {
    width: "100%",
    paddingVertical: 16,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    marginBottom: 32,
  },
  secondaryButtonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  logoutButton: {
    padding: 16,
  },
  logoutText: {
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    letterSpacing: 1.5,
  }
});
