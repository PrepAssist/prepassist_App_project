import React, { useState, useEffect, useRef } from "react";
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  ActivityIndicator, 
  Platform 
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import useColors from "@/hooks/useColors";
import Feather from 'react-native-vector-icons/Feather';
import { auth } from "@/lib/firebase";
import { WebView } from "react-native-webview";
import ReactNativeHapticFeedback from "react-native-haptic-feedback";

const Haptics = {
  impactAsync: () => {
    try {
      ReactNativeHapticFeedback.trigger("impactLight");
    } catch (e) {}
  }
};

export default function CoursesScreen() {
  const colors = useColors();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const targetUrl = route.params?.targetUrl;
  const customTitle = route.params?.title;

  const webViewRef = useRef<any>(null);
  const hasNavigatedToTarget = useRef(false);

  const [loadingToken, setLoadingToken] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchToken = async () => {
      try {
        setLoadingToken(true);
        setError(null);
        
        const user = auth.currentUser;
        if (!user) {
          throw new Error("No authenticated user session found. Please log in.");
        }

        const idToken = await user.getIdToken(true);
        if (!idToken) {
          throw new Error("Failed to retrieve authentication token.");
        }

        setToken(idToken);
        Haptics.impactAsync();
        setLoadingToken(false);
      } catch (err: any) {
        console.error("SSO Token Fetch Error:", err);
        setError(err.message || "Failed to initiate session.");
        setLoadingToken(false);
      }
    };

    fetchToken();
  }, []);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={["top", "left", "right"]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.card }]}>
        {Platform.OS !== 'ios' && (
        <TouchableOpacity 
          style={[styles.headerButton, { backgroundColor: colors.muted }]} 
          onPress={() => {
            if (navigation?.canGoBack && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Tabs');
            }
          }}
        >
          <Feather name="arrow-left" size={20} color={colors.foreground} />
        </TouchableOpacity>
        )}
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>{customTitle || "Learning Hub"}</Text>
        <TouchableOpacity 
          style={[styles.headerButton, { backgroundColor: colors.muted }]} 
          onPress={() => {
            if (token) {
              const temp = token;
              setToken(null);
              hasNavigatedToTarget.current = false;
              setTimeout(() => setToken(temp), 50);
            }
          }}
        >
          <Feather name="rotate-cw" size={16} color={colors.foreground} />
        </TouchableOpacity>
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {loadingToken ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.statusText, { color: colors.mutedForeground }]}>
              Securing courses session...
            </Text>
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Feather name="alert-circle" size={48} color={colors.destructive} />
            <Text style={[styles.errorTitle, { color: colors.foreground }]}>SSO Failed</Text>
            <Text style={[styles.errorText, { color: colors.mutedForeground }]}>{error}</Text>
            <TouchableOpacity 
              style={[styles.button, { backgroundColor: colors.primary }]}
              onPress={() => {
                setLoadingToken(true);
                const user = auth.currentUser;
                user?.getIdToken(true)
                  .then(t => {
                    setToken(t);
                    setError(null);
                    setLoadingToken(false);
                  })
                  .catch(e => {
                    setError(e.message);
                    setLoadingToken(false);
                  });
              }}
            >
              <Text style={styles.buttonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          token && (
            <WebView
              ref={webViewRef}
              source={{
                uri: "https://learn.prepassist.in/sso/login",
                method: "POST",
                headers: {
                  "Content-Type": "application/x-www-form-urlencoded",
                },
                body: `firebase_token=${encodeURIComponent(token)}${targetUrl ? `&redirect=${encodeURIComponent(targetUrl)}&redirect_to=${encodeURIComponent(targetUrl)}&return_to=${encodeURIComponent(targetUrl)}` : ''}`,
              }}
              style={{ flex: 1, backgroundColor: colors.background }}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              startInLoadingState={true}
              onNavigationStateChange={(navState) => {
                if (targetUrl && navState.url && navState.url.includes('learn.prepassist.in') && !hasNavigatedToTarget.current) {
                  if (!navState.url.includes('sso/login') && !navState.url.includes(targetUrl.replace('https://learn.prepassist.in', ''))) {
                    hasNavigatedToTarget.current = true;
                    webViewRef.current?.injectJavaScript(`window.location.href = "${targetUrl}"; true;`);
                  }
                }
              }}
              renderLoading={() => (
                <View style={[StyleSheet.absoluteFill, styles.webViewLoader, { backgroundColor: colors.background }]}>
                  <ActivityIndicator size="large" color={colors.primary} />
                  <Text style={[styles.statusText, { color: colors.mutedForeground, marginTop: 12 }]}>
                    Loading {customTitle || "Learning Hub"}...
                  </Text>
                </View>
              )}
            />
          )
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    height: 56,
    borderBottomWidth: 1,
  },
  headerButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  content: {
    flex: 1,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  statusText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    marginTop: 16,
    textAlign: "center",
  },
  errorTitle: {
    fontSize: 18,
    fontFamily: "Inter_700Bold",
    marginTop: 16,
    marginBottom: 8,
  },
  errorText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    marginBottom: 20,
    lineHeight: 20,
  },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  webViewLoader: {
    justifyContent: "center",
    alignItems: "center",
  }
});
