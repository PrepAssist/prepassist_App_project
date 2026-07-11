import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useState, useEffect } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Alert } from "react-native";

import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";
import { auth } from "@/lib/firebase";
import * as Google from "expo-auth-session/providers/google";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
let GoogleSignin: any = null;
try {
  GoogleSignin = require('@react-native-google-signin/google-signin').GoogleSignin;
  if (Platform.OS !== "web" && GoogleSignin) {
    GoogleSignin.configure({
      webClientId: "848376794933-kufnkpjn5orb5p3sinl4l1s8snflkr0v.apps.googleusercontent.com",
    });
  }
} catch (e) {
  // Gracefully fail in Expo Go
}

export default function LoginScreen() {
  const colors = useColors();
  const systemScheme = useColorScheme();
  const { signIn, signUp, signInWithGoogleIdToken, signInWithApple, resetPassword } = useAuth();
  const router = useRouter();

  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [signedUpOk, setSignedUpOk] = useState(false);

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    clientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "YOUR_WEB_CLIENT_ID",
  });

  const handleGoogleSignIn = async () => {
    if (Platform.OS === "web" || !GoogleSignin) {
      promptAsync();
    } else {
      try {
        setLoading(true);
        await GoogleSignin.hasPlayServices();
        const userInfo = await GoogleSignin.signIn();
        const idToken = userInfo.data?.idToken;
        if (idToken) {
          const err = await signInWithGoogleIdToken(idToken);
          if (err) {
            setError(err);
          } else {
            router.replace("/(tabs)/" as any);
          }
        } else {
          setError("Google Sign-In Error: Missing id_token");
        }
      } catch (error: any) {
        setError(`Code: ${error.code} | Msg: ${error.message}`);
      } finally {
        setLoading(false);
      }
    }
  };

  const handleAppleSignIn = async () => {
    try {
      setLoading(true);
      const rawNonce = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawNonce
      );

      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });

      const { identityToken, fullName } = credential;
      if (identityToken) {
        const name = fullName?.givenName ? `${fullName.givenName} ${fullName.familyName || ""}`.trim() : undefined;
        // Pass the RAW nonce to Firebase so it can hash it and verify against the token's hashed nonce
        const err = await signInWithApple(identityToken, rawNonce, name);
        if (err) {
          setError(err);
        } else {
          router.replace("/(tabs)/" as any);
        }
      } else {
        setError("Apple Sign-In Error: Missing identity token");
      }
    } catch (e: any) {
      if (e.code === "ERR_REQUEST_CANCELED") {
        // user cancelled
      } else {
        setError(`Apple Sign-In Error: ${e.message}`);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (response?.type === "success") {
      const { id_token } = response.params;
      if (id_token) {
        setLoading(true);
        signInWithGoogleIdToken(id_token).then((err) => {
          if (err) setError(err);
          setLoading(false);
        });
      }
    } else if (response?.type === "error") {
      setError(response.error?.message ?? "Google Sign-In Error");
    }
  }, [response]);

  async function handleSubmit() {
    setError("");
    const emailStr = email.trim();
    const passStr = password.trim();

    if (!emailStr || (mode !== "forgot" && !passStr)) {
      setError(mode === "forgot" ? "Please enter your email." : "Please enter your email and password.");
      return;
    }
    
    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailStr)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (mode !== "forgot") {
      if (passStr.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }
      
      if (mode === "signup") {
        const hasUpperCase = /[A-Z]/.test(passStr);
        const hasLowerCase = /[a-z]/.test(passStr);
        const hasNumbers = /\d/.test(passStr);
        const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(passStr);
        
        if (!hasUpperCase || !hasLowerCase || !hasNumbers || !hasSpecialChar) {
          setError("Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character.");
          return;
        }
      }
    }

    if (mode === "signup") {
      const nameStr = name.trim();
      if (!nameStr || nameStr.length < 2) {
        setError("Please enter your full name (at least 2 characters).");
        return;
      }
      const phoneClean = phone.trim().replace(/\D/g, "");
      if (phoneClean.length !== 10) {
        setError("Please enter a valid 10-digit phone number.");
        return;
      }
      if (passStr !== confirmPassword.trim()) {
        setError("Passwords do not match.");
        return;
      }
    }
    setLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (mode === "forgot") {
      const err = await resetPassword(email.trim());
      if (err) {
        setError(err);
      } else {
        Alert.alert("Check your email", "A password reset link has been sent to your email address.");
        setMode("signin");
      }
    } else if (mode === "signin") {
      const err = await signIn(email.trim(), password);
      if (err) {
        setError(err);
      } else {
        const currentUser = auth.currentUser;
        if (currentUser && !currentUser.emailVerified && currentUser.providerData.some(p => p.providerId === 'password')) {
           router.replace("/verify-email");
        } else {
           router.replace("/(tabs)/" as any);
        }
      }
    } else {
      const err = await signUp(email.trim(), password, name.trim(), phone.trim());
      if (err) {
        setError(err);
      } else {
        setSignedUpOk(true);
      }
    }
    setLoading(false);
  }

  if (signedUpOk) {
    return (
      <SafeAreaView style={[s.root, { backgroundColor: colors.background }]} edges={["top", "bottom"]}>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 32, backgroundColor: colors.background }}>
          <View style={[s.successIcon, { backgroundColor: "#10B981" + "12", marginBottom: 32, width: 120, height: 120, borderRadius: 60 }]}>
            <Feather name="check" size={56} color="#10B981" />
          </View>
          <Text style={[s.successTitle, { color: colors.foreground, fontSize: 28, marginBottom: 16, textAlign: "center" }]}>
            Account Created
          </Text>
          <Text style={[s.successSub, { color: colors.mutedForeground, fontSize: 16, marginBottom: 40, lineHeight: 26, paddingHorizontal: 16 }]}>
            We've sent a confirmation link to your email. Please verify your address to continue.
          </Text>
          <TouchableOpacity
            style={[s.btn, { backgroundColor: colors.primary, width: "100%", height: 60, borderRadius: 16 }]}
            onPress={() => { setSignedUpOk(false); setMode("signin"); }}
          >
            <Text style={[s.btnText, { fontSize: 17 }]}>Sign In to Continue</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[s.root, { backgroundColor: colors.background }]} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {/* Hero */}
        <LinearGradient
          colors={["#4F39F6", "#5B8DEF", "#06B6D4"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.hero}
        >
          <Text style={s.brand}>PrepAssist</Text>
          <Text style={s.heroSub}>UPSC Preparation Platform</Text>
        </LinearGradient>

        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <ScrollView 
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ padding: 24, gap: 12, paddingBottom: 40 }}
          >
            {/* Mode toggle */}
          {mode !== "forgot" && (
            <View style={[s.modeRow, { backgroundColor: colors.muted }]}>
              {(["signin", "signup"] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[
                    s.modeBtn,
                    m === mode && { backgroundColor: colors.background },
                  ]}
                  onPress={() => { setMode(m); setError(""); }}
                >
                  <Text
                    style={[
                      s.modeBtnText,
                      { color: m === mode ? colors.foreground : colors.mutedForeground },
                    ]}
                  >
                    {m === "signin" ? "Sign In" : "Create Account"}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <Text style={[s.title, { color: colors.foreground }]}>
            {mode === "signin" ? "Welcome back" : mode === "signup" ? "Join PrepAssist" : "Reset Password"}
          </Text>
          <Text style={[s.sub, { color: colors.mutedForeground }]}>
            {mode === "signin"
              ? "Your notes sync across all your devices."
              : mode === "signup"
              ? "Create an account to sync notes on web & app."
              : "Enter your email to receive a reset link."}
          </Text>

          {/* Signup Details */}
          {mode === "signup" && (
            <>
              <View style={[s.inputWrap, { borderColor: colors.border, backgroundColor: colors.background }]}>
                <Feather name="user" size={16} color={colors.mutedForeground} style={s.inputIcon} />
                <TextInput
                  style={[s.input, { color: colors.foreground }]}
                  placeholder="Full name"
                  placeholderTextColor={colors.mutedForeground}
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                />
              </View>
              <View style={[s.inputWrap, { borderColor: colors.border, backgroundColor: colors.background }]}>
                <Feather name="phone" size={16} color={colors.mutedForeground} style={s.inputIcon} />
                <TextInput
                  style={[s.input, { color: colors.foreground }]}
                  placeholder="Phone number"
                  placeholderTextColor={colors.mutedForeground}
                  value={phone}
                  onChangeText={(val) => setPhone(val.replace(/\D/g, ""))}
                  keyboardType="number-pad"
                  maxLength={10}
                />
              </View>
            </>
          )}

          {/* Email */}
          <View style={[s.inputWrap, { borderColor: colors.border, backgroundColor: colors.background }]}>
            <Feather name="mail" size={16} color={colors.mutedForeground} style={s.inputIcon} />
            <TextInput
              style={[s.input, { color: colors.foreground }]}
              placeholder="Email address"
              placeholderTextColor={colors.mutedForeground}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
            />
          </View>

          {/* Password */}
          {mode !== "forgot" && (
            <View style={[s.inputWrap, { borderColor: colors.border, backgroundColor: colors.background }]}>
              <Feather name="lock" size={16} color={colors.mutedForeground} style={s.inputIcon} />
              <TextInput
                style={[s.input, { color: colors.foreground, flex: 1 }]}
                placeholder="Password"
                placeholderTextColor={colors.mutedForeground}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
              />
              <TouchableOpacity onPress={() => setShowPassword((v) => !v)} style={s.eyeBtn}>
                <Feather name={showPassword ? "eye-off" : "eye"} size={16} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
          )}

          {mode === "signin" && (
            <TouchableOpacity onPress={() => { setMode("forgot"); setError(""); }} style={{ alignSelf: "flex-end", marginTop: 4 }}>
              <Text style={{ color: colors.primary, fontSize: 13, fontFamily: "Inter_600SemiBold" }}>Forgot Password?</Text>
            </TouchableOpacity>
          )}

          {mode === "forgot" && (
            <TouchableOpacity onPress={() => { setMode("signin"); setError(""); }} style={{ alignSelf: "flex-end", marginTop: 4 }}>
              <Text style={{ color: colors.mutedForeground, fontSize: 13, fontFamily: "Inter_600SemiBold" }}>Back to Sign In</Text>
            </TouchableOpacity>
          )}

          {/* Confirm Password */}
          {mode === "signup" && (
            <View style={[s.inputWrap, { borderColor: colors.border, backgroundColor: colors.background }]}>
              <Feather name="lock" size={16} color={colors.mutedForeground} style={s.inputIcon} />
              <TextInput
                style={[s.input, { color: colors.foreground, flex: 1 }]}
                placeholder="Confirm Password"
                placeholderTextColor={colors.mutedForeground}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showConfirmPassword}
                autoComplete="new-password"
              />
              <TouchableOpacity onPress={() => setShowConfirmPassword((v) => !v)} style={s.eyeBtn}>
                <Feather name={showConfirmPassword ? "eye-off" : "eye"} size={16} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
          )}

          {/* Error */}
          {error ? (
            <View style={[s.errorBox, { backgroundColor: "#DC2626" + "12" }]}>
              <Feather name="alert-circle" size={14} color="#DC2626" />
              <Text style={s.errorText}>{error}</Text>
            </View>
          ) : null}

          {/* Submit */}
          <TouchableOpacity
            style={[s.btn, { backgroundColor: colors.primary }]}
            onPress={handleSubmit}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={s.btnText}>
                {mode === "signin" ? "Sign In" : mode === "signup" ? "Create Account" : "Reset Password"}
              </Text>
            )}
          </TouchableOpacity>

          <View style={s.dividerWrap}>
            <View style={[s.dividerLine, { backgroundColor: colors.border }]} />
            <Text style={[s.dividerText, { color: colors.mutedForeground, backgroundColor: colors.background }]}>OR</Text>
            <View style={[s.dividerLine, { backgroundColor: colors.border }]} />
          </View>

          {/* Google Sign In */}
          <TouchableOpacity
            style={[s.googleBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
            onPress={async () => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              handleGoogleSignIn();
            }}
            disabled={!request || loading}
          >
            <Feather name="globe" size={18} color={colors.foreground} style={s.googleIcon} />
            <Text style={[s.googleBtnText, { color: colors.foreground }]}>Continue with Google</Text>
          </TouchableOpacity>

          {/* Apple Sign In */}
          {Platform.OS === "ios" && (
            <View style={{ width: "100%", height: 56, marginTop: 16, marginBottom: 20 }}>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={
                  systemScheme === "dark"
                    ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                    : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                }
                cornerRadius={14}
                style={{ width: "100%", height: "100%" }}
                onPress={async () => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  handleAppleSignIn();
                }}
              />
            </View>
          )}

          {/* Spacer to push Apple button up away from bottom device bezel */}
          <View style={{ height: 40 }} />

          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  hero: {
    paddingHorizontal: 28,
    paddingTop: 48,
    paddingBottom: 48,
    alignItems: "center",
  },
  brand: {
    fontSize: 32,
    fontFamily: "Inter_800ExtraBold",
    color: "#fff",
    letterSpacing: -0.5,
  },
  heroSub: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    color: "rgba(255,255,255,0.75)",
    marginTop: 4,
  },
  card: {
    flex: 1,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -20,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  modeRow: {
    flexDirection: "row",
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: "center",
  },
  modeBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  title: { fontSize: 22, fontFamily: "Inter_700Bold", marginTop: 4 },
  sub: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19, marginBottom: 4 },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 50,
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontFamily: "Inter_400Regular", fontSize: 15 },
  eyeBtn: { padding: 4 },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    padding: 10,
  },
  errorText: { fontSize: 13, fontFamily: "Inter_500Medium", color: "#DC2626", flex: 1 },
  btn: {
    height: 56,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  btnText: { color: "#fff", fontSize: 16, fontFamily: "Inter_700Bold" },
  dividerWrap: { flexDirection: "row", alignItems: "center", marginVertical: 8 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { marginHorizontal: 12, fontSize: 12, fontFamily: "Inter_600SemiBold", paddingHorizontal: 4 },
  googleBtn: {
    height: 56,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  googleIcon: { marginRight: 8 },
  googleBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  skipBtn: { alignItems: "center", paddingVertical: 10 },
  skipText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 12 },
  successIcon: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  successTitle: { fontSize: 22, fontFamily: "Inter_700Bold" },
  successSub: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 22 },
});
