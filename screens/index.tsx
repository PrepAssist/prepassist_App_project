import { useAuth } from "@/contexts/AuthContext";
import { View, ActivityIndicator, Image, StyleSheet } from "react-native";
import { useEffect, useState } from "react";
import AsyncStorage from "@/lib/safeStorage";
import { useNavigation, CommonActions } from "@react-navigation/native";

export default function IndexRoute() {
  const { user, loading: authLoading } = useAuth();
  const navigation = useNavigation<any>();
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

  useEffect(() => {
    if (authLoading || !isOnboardingChecked) return;

    if (!user) {
      if (!hasCompletedOnboarding) {
        navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: "Onboarding" }] }));
      } else {
        navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: "Login" }] }));
      }
      return;
    }

    // Verification Wall: Block unverified users who signed up with Email/Password
    if (!user.emailVerified && user.providerData.some(p => p.providerId === 'password')) {
       navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: "VerifyEmail" }] }));
       return;
    }

    // Default route for authenticated users
    navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: "Tabs" }] }));
    
  }, [user, authLoading, isOnboardingChecked, hasCompletedOnboarding, navigation]);

  return (
    <View style={s.container}>
      <Image
        source={require("@/assets/images/logoBR.png")}
        style={s.logo}
      />
      <ActivityIndicator size="large" color="#4F39F6" style={{ marginTop: 28 }} />
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  logo: {
    width: 280,
    height: 110,
    resizeMode: "contain",
  },
});
