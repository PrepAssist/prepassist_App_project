import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight'), notificationAsync: () => ReactNativeHapticFeedback.trigger('notificationSuccess'), selectionAsync: () => ReactNativeHapticFeedback.trigger('selection') };
import { LinearGradient } from 'react-native-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useColorScheme,
  View,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';
import { auth } from '@/lib/firebase';
import AsyncStorage from '@/lib/safeStorage';

import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { appleAuth, AppleButton } from '@invertase/react-native-apple-authentication';

if (Platform.OS !== 'web') {
  GoogleSignin.configure({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '848376794933-kufnkpjn5orb5p3sinl4l1s8snflkr0v.apps.googleusercontent.com',
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '848376794933-mi9qaheeafnn35c1rcb8dbl91fatcha1.apps.googleusercontent.com',
  });
}

export interface UserFriendlyError {
  title: string;
  message: string;
  action?: 'forgot' | 'retry' | 'email';
}

function toUserFriendlyError(raw: string): UserFriendlyError {
  const lower = raw.toLowerCase();

  if (
    lower.includes('missing id_token') ||
    lower.includes('sign_in_error') ||
    lower.includes('developer_error') ||
    lower.includes('code: 10') ||
    lower.includes('missing token')
  ) {
    return {
      title: 'Google Sign-In Unavailable',
      message: "We couldn't connect with your Google Account right now. Please log in using your email and password below.",
      action: 'email',
    };
  }

  if (lower.includes('network') || lower.includes('connection') || lower.includes('offline')) {
    return {
      title: 'Connection Problem',
      message: 'Unable to reach PrepAssist. Please check your internet connection and try again.',
      action: 'retry',
    };
  }

  if (lower.includes('play services')) {
    return {
      title: 'Google Play Services Required',
      message: 'Please update Google Play Services on your device to continue with Google Sign-In.',
    };
  }

  if (
    lower.includes('wrong-password') ||
    lower.includes('invalid-credential') ||
    lower.includes('incorrect email or password') ||
    lower.includes('incorrect password') ||
    lower.includes('user-not-found')
  ) {
    return {
      title: 'Incorrect Credentials',
      message: "The email or password you entered didn't match our records. Please verify your details or reset your password.",
      action: 'forgot',
    };
  }

  if (lower.includes('already in use') || lower.includes('already-in-use') || lower.includes('already registered')) {
    return {
      title: 'Account Already Exists',
      message: 'An account is already registered with this email address. Please switch to Sign In.',
    };
  }

  if (lower.includes('too-many-requests') || lower.includes('too many')) {
    return {
      title: 'Too Many Attempts',
      message: "For your account's protection, access is temporarily locked. Please wait a few moments before trying again.",
    };
  }

  if (lower.includes('apple sign-in is only supported') || lower.includes('apple sign-in requires')) {
    return {
      title: 'Apple Sign-In Notice',
      message: 'Apple Sign-In is only available on physical iOS devices.',
    };
  }

  if (lower.includes('not configured')) {
    return {
      title: 'Sign-In Method Unavailable',
      message: 'This sign-in option is currently unavailable. Please sign in with your email and password.',
    };
  }

  if (lower.includes('valid email') || lower.includes('badly formatted')) {
    return {
      title: 'Invalid Email Address',
      message: 'Please enter a valid email address (e.g. name@example.com).',
    };
  }

  if (lower.includes('password') && (lower.includes('character') || lower.includes('uppercase') || lower.includes('match'))) {
    return {
      title: 'Password Requirements',
      message: raw,
    };
  }

  const cleanMsg = raw
    .replace(/^Code:\s*[^|]+\|\s*Msg:\s*/i, '')
    .replace(/Firebase:\s*Error\s*\(.*?\)\.?/i, '')
    .replace(/auth\/[a-z-]+/i, '')
    .trim();

  return {
    title: 'Sign In Assistance',
    message: cleanMsg.length > 5 ? cleanMsg : "We couldn't sign you in. Please check your credentials or try again.",
  };
}

export default function LoginScreen() {
  const colors = useColors();
  const systemScheme = useColorScheme();
  const { user, loading: authLoading, signIn, signUp, signInWithGoogleIdToken, signInWithApple, resetPassword } = useAuth();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const hasPendingShare = !!route?.params?.pendingShare;

  React.useEffect(() => {
    const activeUser = user || auth.currentUser;
    if (activeUser && !authLoading) {
      AsyncStorage.setItem('hasCompletedOnboarding', 'true').catch(() => {});
      if (!activeUser.emailVerified && activeUser.providerData.some((p: any) => p.providerId === 'password')) {
        navigation.replace('VerifyEmail');
      } else {
        navigation.replace('Tabs' as any);
      }
    }
  }, [user, authLoading, navigation]);

  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState<UserFriendlyError | null>(null);

  const setError = (err: string | UserFriendlyError | null) => {
    if (!err) {
      setErrorState(null);
      return;
    }
    if (typeof err === 'object') {
      setErrorState(err);
      return;
    }
    if (typeof err === 'string') {
      if (!err.trim()) {
        setErrorState(null);
        return;
      }
      setErrorState(toUserFriendlyError(err));
    }
  };
  const [signedUpOk, setSignedUpOk] = useState(false);



  const handleGoogleSignIn = async () => {
    if (!GoogleSignin) {
      setError({
        title: 'Google Sign-In Unavailable',
        message: 'Google Sign-In is not supported on this device. Please sign in with your email and password.',
        action: 'email',
      });
      return;
    }
    try {
      setLoading(true);
      setError('');
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const userInfo: any = await GoogleSignin.signIn();
      let idToken = userInfo?.data?.idToken || userInfo?.idToken;

      // Fallback: If idToken is not in the primary sign-in payload, retrieve from getTokens()
      if (!idToken) {
        try {
          const tokens = await GoogleSignin.getTokens();
          idToken = tokens?.idToken;
        } catch (tokenErr) {
          console.warn('Could not retrieve tokens from GoogleSignin.getTokens:', tokenErr);
        }
      }

      if (idToken) {
        const err = await signInWithGoogleIdToken(idToken);
        if (err) {
          setError(err);
        } else {
          navigation.replace('Tabs' as any);
        }
      } else {
        setError({
          title: 'Google Sign-In Issue',
          message: "We couldn't connect with your Google Account right now. Please try again or log in with your email and password below.",
          action: 'email',
        });
      }
    } catch (error: any) {
      if (
        error?.code === statusCodes.SIGN_IN_CANCELLED ||
        error?.code === '12501' ||
        error?.code === statusCodes.IN_PROGRESS
      ) {
        console.log('Google Sign-In cancelled by user or in progress');
      } else if (error?.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        setError({
          title: 'Google Play Services Required',
          message: 'Please ensure Google Play Services is up-to-date on your device to sign in with Google.',
        });
      } else {
        setError({
          title: 'Google Sign-In Issue',
          message: 'Unable to complete Google Sign-In at this moment. Please try again or use your email and password below.',
          action: 'email',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAppleSignIn = async () => {
    try {
      setLoading(true);
      setError('');

      if (Platform.OS !== 'ios' || !appleAuth.isSupported) {
        setError({ title: 'Apple Sign-In Notice', message: 'Apple Sign-In is only available on Apple iOS devices.', action: 'email' });
        return;
      }

      const appleAuthRequestResponse = await appleAuth.performRequest({
        requestedOperation: appleAuth.Operation.LOGIN,
        requestedScopes: [appleAuth.Scope.EMAIL, appleAuth.Scope.FULL_NAME],
      });

      const credentialState = await appleAuth.getCredentialStateForUser(
        appleAuthRequestResponse.user
      );

      if (credentialState === appleAuth.State.AUTHORIZED) {
        const { identityToken, nonce, fullName } = appleAuthRequestResponse;

        if (!identityToken) {
          throw new Error('Apple Sign-In error: No identity token returned from Apple.');
        }

        let fullNameStr: string | undefined;
        if (fullName?.givenName || fullName?.familyName) {
          fullNameStr = `${fullName.givenName || ''} ${fullName.familyName || ''}`.trim();
        }

        const err = await signInWithApple(identityToken, nonce || '', fullNameStr);
        if (err) {
          setError(err);
        } else {
          navigation.replace('Tabs' as any);
        }
      } else {
        setError({ title: 'Apple Sign-In Failed', message: 'We were unable to verify your Apple credentials. Please try again.', action: 'retry' });
      }
    } catch (error: any) {
      if (error?.code === appleAuth.Error.CANCELED) {
        console.log('User canceled Apple Sign-In');
      } else if (error?.code === 1000 || error?.message?.includes('1000')) {
        setError({ title: 'Device Requirement', message: 'Apple Sign-In requires a physical iPhone device.', action: 'email' });
      } else {
        setError({ title: 'Apple Sign-In Issue', message: 'Unable to complete Apple Sign-In at this time. Please try again or use your email.', action: 'email' });
      }
    } finally {
      setLoading(false);
    }
  };

  async function handleSubmit() {
    setError('');
    const emailStr = email.trim();
    const passStr = password.trim();

    if (!emailStr || (mode !== 'forgot' && !passStr)) {
      setError(mode === 'forgot' ? 'Please enter your email.' : 'Please enter your email and password.');
      return;
    }

    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailStr)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode !== 'forgot') {
      if (passStr.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }

      if (mode === 'signup') {
        const hasUpperCase = /[A-Z]/.test(passStr);
        const hasLowerCase = /[a-z]/.test(passStr);
        const hasNumbers = /\d/.test(passStr);
        const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(passStr);

        if (!hasUpperCase || !hasLowerCase || !hasNumbers || !hasSpecialChar) {
          setError('Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character.');
          return;
        }
      }
    }

    if (mode === 'signup') {
      const nameStr = name.trim();
      if (!nameStr || nameStr.length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      const phoneClean = phone.trim().replace(/\D/g, '');
      if (phoneClean.length !== 10) {
        setError('Please enter a valid 10-digit phone number.');
        return;
      }
      if (passStr !== confirmPassword.trim()) {
        setError('Passwords do not match.');
        return;
      }
    }
    setLoading(true);
    Haptics.impactAsync();

    if (mode === 'forgot') {
      const err = await resetPassword(email.trim());
      if (err) {
        setError(err);
      } else {
        Alert.alert('Check your email', 'A password reset link has been sent to your email address.');
        setMode('signin');
      }
    } else if (mode === 'signin') {
      const err = await signIn(email.trim(), password);
      if (err) {
        setError(err);
      } else {
        const currentUser = auth.currentUser;
        if (currentUser && !currentUser.emailVerified && currentUser.providerData.some(p => p.providerId === 'password')) {
           navigation.replace('VerifyEmail');
        } else {
           navigation.replace('Tabs' as any);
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
      <View style={[s.root, { backgroundColor: colors.background }]}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, paddingTop: Math.max(insets.top, 32), backgroundColor: colors.background }}>
          <View style={[s.successIcon, { backgroundColor: '#10B981' + '12', marginBottom: 32, width: 120, height: 120, borderRadius: 60 }]}>
            <Feather name="check" size={56} color="#10B981" />
          </View>
          <Text style={[s.successTitle, { color: colors.foreground, fontSize: 28, marginBottom: 16, textAlign: 'center' }]}>
            Account Created
          </Text>
          <Text style={[s.successSub, { color: colors.mutedForeground, fontSize: 16, marginBottom: 40, lineHeight: 26, paddingHorizontal: 16 }]}>
            We've sent a confirmation link to your email. Please verify your address to continue.
          </Text>
          <TouchableOpacity
            style={[s.btn, { backgroundColor: colors.primary, width: '100%', height: 60, borderRadius: 16 }]}
            onPress={() => { setSignedUpOk(false); setMode('signin'); }}
          >
            <Text style={[s.btnText, { fontSize: 17 }]}>Sign In to Continue</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[s.root, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      {/* Hero */}
      <View style={{ width: '100%', paddingTop: Math.max(insets.top, 20) + 32, paddingBottom: 72, alignItems: 'center', paddingHorizontal: 28 }}>
        <LinearGradient
          colors={['#4F39F6', '#5B8DEF', '#06B6D4']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <Image
          source={require('@/assets/images/brand-logo-new.png')}
          style={{ width: 48, height: 48, resizeMode: 'contain', marginBottom: 8 }}
        />
        <Text style={s.brand}>PrepAssist</Text>
        <Text style={s.heroSub}>UPSC Preparation Platform</Text>
      </View>

      <View style={s.card}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ padding: 24, gap: 12, paddingBottom: 40, backgroundColor: colors.card }}
          style={{ backgroundColor: colors.card }}
        >
          {/* Mode toggle */}
          {mode !== 'forgot' && (
            <View style={[s.modeRow, { backgroundColor: colors.muted }]}>
              {(['signin', 'signup'] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[
                    s.modeBtn,
                    m === mode && { backgroundColor: colors.background },
                  ]}
                  onPress={() => { setMode(m); setError(''); }}
                >
                  <Text
                    style={[
                      s.modeBtnText,
                      { color: m === mode ? colors.foreground : colors.mutedForeground },
                    ]}
                  >
                    {m === 'signin' ? 'Sign In' : 'Create Account'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {hasPendingShare && (
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              backgroundColor: 'rgba(234, 88, 12, 0.1)',
              borderColor: 'rgba(234, 88, 12, 0.25)',
              borderWidth: 1,
              borderRadius: 12,
              padding: 10,
              marginBottom: 16,
            }}>
              <Feather name="share-2" size={16} color="#EA580C" />
              <Text style={{ flex: 1, fontSize: 12, color: colors.foreground, fontFamily: 'Outfit-Medium' }}>
                Shared item received. Sign in to choose where to upload and analyze it.
              </Text>
            </View>
          )}

          <Text style={[s.title, { color: colors.foreground }]}>
            {mode === 'signin' ? 'Welcome back' : mode === 'signup' ? 'Join PrepAssist' : 'Reset Password'}
          </Text>
          <Text style={[s.sub, { color: colors.mutedForeground }]}>
            {mode === 'signin'
              ? 'Your notes sync across all your devices.'
              : mode === 'signup'
              ? 'Create an account to sync notes on web & app.'
              : 'Enter your email to receive a reset link.'}
          </Text>

          {/* Signup Details */}
          {mode === 'signup' && (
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
                  onChangeText={(val) => setPhone(val.replace(/\D/g, ''))}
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
          {mode !== 'forgot' && (
            <View style={[s.inputWrap, { borderColor: colors.border, backgroundColor: colors.background }]}>
              <Feather name="lock" size={16} color={colors.mutedForeground} style={s.inputIcon} />
              <TextInput
                style={[s.input, { color: colors.foreground, flex: 1 }]}
                placeholder="Password"
                placeholderTextColor={colors.mutedForeground}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              />
              <TouchableOpacity onPress={() => setShowPassword((v) => !v)} style={s.eyeBtn}>
                <Feather name={showPassword ? 'eye-off' : 'eye'} size={16} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
          )}

          {mode === 'signin' && (
            <TouchableOpacity onPress={() => { setMode('forgot'); setError(''); }} style={{ alignSelf: 'flex-end', marginTop: 4 }}>
              <Text style={{ color: colors.primary, fontSize: 13 }}>Forgot Password?</Text>
            </TouchableOpacity>
          )}

          {mode === 'forgot' && (
            <TouchableOpacity onPress={() => { setMode('signin'); setError(''); }} style={{ alignSelf: 'flex-end', marginTop: 4 }}>
              <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Back to Sign In</Text>
            </TouchableOpacity>
          )}

          {/* Confirm Password */}
          {mode === 'signup' && (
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
                <Feather name={showConfirmPassword ? 'eye-off' : 'eye'} size={16} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
          )}

          {/* User-Perspective Error Representation Card */}
          {errorState ? (
            <View style={s.userErrorCard}>
              <View style={s.userErrorTop}>
                <View style={s.userErrorIconCircle}>
                  <Feather name="alert-circle" size={15} color="#DC2626" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.userErrorTitle}>{errorState.title}</Text>
                  <Text style={s.userErrorMessage}>{errorState.message}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setErrorState(null)}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={s.userErrorCloseBtn}
                >
                  <Feather name="x" size={13} color="#991B1B" />
                </TouchableOpacity>
              </View>

              {errorState.action === 'forgot' && (
                <TouchableOpacity
                  style={s.userErrorActionBtn}
                  onPress={() => {
                    setErrorState(null);
                    setMode('forgot');
                  }}
                >
                  <Text style={s.userErrorActionText}>Reset your password →</Text>
                </TouchableOpacity>
              )}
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
                {mode === 'signin' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Reset Password'}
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
              Haptics.impactAsync();
              handleGoogleSignIn();
            }}
            disabled={loading}
          >
            <Feather name="globe" size={18} color={colors.foreground} style={s.googleIcon} />
            <Text style={[s.googleBtnText, { color: colors.foreground }]}>Continue with Google</Text>
          </TouchableOpacity>

          {/* Apple Sign In */}
          {Platform.OS === 'ios' && appleAuth.isSupported && AppleButton && (
            <AppleButton
              buttonStyle={systemScheme === 'dark' ? AppleButton.Style.WHITE : AppleButton.Style.BLACK}
              buttonType={AppleButton.Type.CONTINUE}
              style={{
                width: '100%',
                height: 52,
                borderRadius: 16,
                marginTop: 12,
              }}
              onPress={() => {
                Haptics.impactAsync();
                handleAppleSignIn();
              }}
            />
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  hero: {
    width: '100%',
    paddingHorizontal: 28,
    alignItems: 'center',
  },
  brand: {
    fontSize: 32,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -0.5,
  },
  heroSub: {
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.75)',
    marginTop: 4,
  },
  card: {
    flex: 1,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -20,
    overflow: 'hidden',
  },
  modeRow: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  modeBtnText: { fontSize: 13 },
  title: { fontSize: 22, marginTop: 4 },
  sub: { fontSize: 13, lineHeight: 19, marginBottom: 4 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 50,
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontSize: 15 },
  eyeBtn: { padding: 4 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    padding: 10,
  },
  errorText: { fontSize: 13, color: '#DC2626', flex: 1 },
  userErrorCard: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginVertical: 4,
  },
  userErrorTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  userErrorIconCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  userErrorTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#991B1B',
    marginBottom: 2,
  },
  userErrorMessage: {
    fontSize: 12,
    color: '#B91C1C',
    lineHeight: 18,
  },
  userErrorCloseBtn: {
    padding: 4,
    borderRadius: 6,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userErrorActionBtn: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#FECACA',
    alignSelf: 'flex-start',
  },
  userErrorActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  btn: {
    height: 56,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  btnText: { color: '#fff', fontSize: 16 },
  dividerWrap: { flexDirection: 'row', alignItems: 'center', marginVertical: 8 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { marginHorizontal: 12, fontSize: 12, paddingHorizontal: 4 },
  googleBtn: {
    height: 56,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleIcon: { marginRight: 8 },
  googleBtnText: { fontSize: 16 },
  skipBtn: { alignItems: 'center', paddingVertical: 10 },
  skipText: { fontSize: 13 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  successIcon: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  successTitle: { fontSize: 22 },
  successSub: { fontSize: 14, textAlign: 'center', lineHeight: 22 },
});
