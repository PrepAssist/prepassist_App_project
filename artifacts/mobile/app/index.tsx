import { Redirect } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import { View, ActivityIndicator, Image } from "react-native";
import { useColors } from "@/hooks/useColors";
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function IndexRoute() {
  const { user, loading: authLoading } = useAuth();
  const colors = useColors();
  const [isOnboardingChecked, setIsOnboardingChecked] = useState(false);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);

  useEffect(() => {
    async function checkOnboarding() {
      try {
        const completed = await AsyncStorage.getItem("hasCompletedOnboarding");
        setHasCompletedOnboarding(completed === "true");
      } catch (e) {
        console.error("Failed to load onboarding status:", e);
      } finally {
        setIsOnboardingChecked(true);
      }
    }
    checkOnboarding();
  }, []);

  if (authLoading || !isOnboardingChecked) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center', gap: 16 }}>
        <Image 
           source={require('@/assets/images/brand-logo-new.png')} 
           style={{ width: 120, height: 120, resizeMode: 'contain' }} 
        />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!user) {
    if (!hasCompletedOnboarding) {
      return <Redirect href="/onboarding" />;
    }
    return <Redirect href="/login" />;
  }

  // Verification Wall: Block unverified users who signed up with Email/Password
  if (!user.emailVerified && user.providerData.some(p => p.providerId === 'password')) {
     return <Redirect href="/verify-email" />;
  }

  return <Redirect href="/(tabs)" />;
}
