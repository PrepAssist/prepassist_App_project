// Firebase Auth network polyfill - must be first line before any imports
// Fixes auth/network-request-failed when using Firebase JS SDK in Expo React Native
if (typeof window !== "undefined" && !window.navigator.userAgent) {
  (window.navigator as any).userAgent = "ReactNative";
} else if (typeof global !== "undefined" && !global.navigator) {
  (global as any).navigator = { userAgent: "ReactNative" };
}
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { LogBox } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { usePushNotifications } from "@/hooks/usePushNotifications";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppProvider, useApp } from "@/contexts/AppContext";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";

function titleFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const slug = u.pathname.replace(/\/$/, "").split("/").pop() ?? "";
    const readable = slug.replace(/[-_]/g, " ").replace(/\.\w+$/, "").trim();
    return readable || u.hostname;
  } catch {
    return url.slice(0, 60);
  }
}

function ShareHandler() {
  const { addSavedArticle } = useApp();

  function ingest(raw: string) {
    const match = raw.match(/https?:\/\/[^\s"'>)]+/);
    if (!match) return;
    const url = match[0].replace(/[.,;!?)]+$/, "");
    addSavedArticle({ url, title: titleFromUrl(url) });
  }

  useEffect(() => {
    Linking.getInitialURL().then((url) => {
      if (url) ingest(url);
    });
    const sub = Linking.addEventListener("url", ({ url }) => ingest(url));
    return () => sub.remove();
  }, []);

  return null;
}

SplashScreen.preventAutoHideAsync().catch(() => { });

LogBox.ignoreLogs(['A props object containing a "key" prop is being spread into JSX']);

const queryClient = new QueryClient();

function RootLayoutNav() {
  return (
    <Stack screenOptions={{
      headerBackTitle: "Back",
      gestureEnabled: true,
      fullScreenGestureEnabled: false,
      headerShown: false
    }}>
      <Stack.Screen name="login" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen
        name="vault-chat/[id]"
        options={{
          headerShown: true,
          headerTitle: "",
          headerBackTitle: "Vault",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: "#F8FAFC" },
        }}
      />
      <Stack.Screen
        name="mains-result/[id]"
        options={{
          headerShown: true,
          headerTitle: "Evaluation",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: "#F8FAFC" },
        }}
      />
      <Stack.Screen
        name="quiz-session"
        options={{
          headerShown: false,
          presentation: "modal",
        }}
      />
      <Stack.Screen
        name="profile"
        options={{
          headerShown: false,
          presentation: "modal",
        }}
      />
      <Stack.Screen
        name="verify-email"
        options={{
          headerShown: false,
          presentation: "modal",
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="pricing"
        options={{
          headerShown: false,
          presentation: "modal",
        }}
      />
      <Stack.Screen
        name="credit-ledger"
        options={{
          headerShown: false,
          presentation: "modal",
        }}
      />
      <Stack.Screen
        name="weak-areas"
        options={{
          headerShown: true,
          headerTitle: "Weak Areas",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: "#F8FAFC" },
          headerTitleStyle: {
            fontFamily: "Inter_700Bold",
            fontSize: 17,
          },
        }}
      />
      <Stack.Screen
        name="evaluate-mains"
        options={{
          headerShown: true,
          headerTitle: "Mains AI",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: "#0F172A" },
          headerTintColor: "#fff",
          headerTitleStyle: {
            fontFamily: "Inter_700Bold",
            fontSize: 17,
          },
        }}
      />
      <Stack.Screen
        name="pdf-quiz"
        options={{
          headerShown: false,
          presentation: "card",
        }}
      />
    </Stack>
  );
}

function PushNotificationProviderWrapper({ children }: { children: React.ReactNode }) {
  usePushNotifications();
  return <>{children}</>;
}

function SplashHider({ fontsLoaded, fontError }: { fontsLoaded: boolean, fontError: Error | null }) {
  const { loading: authLoading } = useAuth();

  useEffect(() => {
    if ((fontsLoaded || fontError) && !authLoading) {
      SplashScreen.hideAsync().catch(() => { });
    }
  }, [fontsLoaded, fontError, authLoading]);

  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardProvider>
              <AuthProvider>
                <PushNotificationProviderWrapper>
                  <AppProvider>
                    <SplashHider fontsLoaded={fontsLoaded} fontError={fontError} />
                    <ShareHandler />
                    <StatusBar style="dark" />
                    <RootLayoutNav />
                  </AppProvider>
                </PushNotificationProviderWrapper>
              </AuthProvider>
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
