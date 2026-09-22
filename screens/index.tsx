import { useAuth } from '@/contexts/AuthContext';
import { View, ActivityIndicator, Image, StyleSheet } from 'react-native';
import { useEffect, useState } from 'react';
import AsyncStorage from '@/lib/safeStorage';
import { useNavigation, CommonActions } from '@react-navigation/native';
import { auth } from '@/lib/firebase';

import { getPendingShareDestination, clearPendingShareDestination } from '@/services/shareIntent';

export default function IndexRoute() {
  const { user, loading: authLoading } = useAuth();
  const navigation = useNavigation<any>();
  const [isOnboardingChecked, setIsOnboardingChecked] = useState(false);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);

  useEffect(() => {
    async function checkOnboarding() {
      try {
        const completed = await AsyncStorage.getItem('hasCompletedOnboarding');
        if (completed === 'true') {
          setHasCompletedOnboarding(true);
        } else {
          // Check if there is already a saved Firebase user session on this device
          const allKeys = await AsyncStorage.getAllKeys();
          const hasSavedSession = allKeys.some((k: string) => {
            const lower = k.toLowerCase();
            return (lower.includes('firebase') && (lower.includes('auth') || lower.includes('user'))) || lower.includes('authuser');
          });
          if (hasSavedSession) {
            await AsyncStorage.setItem('hasCompletedOnboarding', 'true').catch(() => {});
            setHasCompletedOnboarding(true);
          } else {
            setHasCompletedOnboarding(false);
          }
        }
      } catch (e) {
        console.error('Failed to load onboarding status:', e);
      } finally {
        setIsOnboardingChecked(true);
      }
    }
    checkOnboarding();
  }, []);

  useEffect(() => {
    if (authLoading || !isOnboardingChecked) {return;}

    const activeUser = user || auth.currentUser;

    // 1. Check if a share intent destination was selected during startup
    const pendingDest = getPendingShareDestination();
    if (pendingDest) {
      clearPendingShareDestination();
      if (!activeUser) {
        navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Login', params: { pendingShare: true } }] }));
      } else {
        navigation.dispatch(
          CommonActions.reset({
            index: 1,
            routes: [
              { name: 'Tabs' },
              { name: pendingDest.routeName, params: pendingDest.params },
            ],
          })
        );
      }
      return;
    }

    // 2. Guard: If the navigator has already navigated to a destination screen, do not wipe it!
    const state = navigation.getState();
    const currentRoute = state?.routes ? state.routes[state.routes.length - 1]?.name : null;
    if (currentRoute && currentRoute !== 'Index') {
      return;
    }

    if (!activeUser) {
      // Genuine unauthenticated user — route to Onboarding (first-time only) or Login
      if (!hasCompletedOnboarding) {
        navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Onboarding' }] }));
      } else {
        navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Login' }] }));
      }
      return;
    }

    // User is authenticated — permanently mark onboarding as done
    if (!hasCompletedOnboarding) {
      AsyncStorage.setItem('hasCompletedOnboarding', 'true').catch(() => {});
      setHasCompletedOnboarding(true);
    }

    // Verification Wall: Block unverified users who signed up with Email/Password
    if (!activeUser.emailVerified && activeUser.providerData.some(p => p.providerId === 'password')) {
       navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'VerifyEmail' }] }));
       return;
    }

    // Default route for authenticated users
    navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Tabs' }] }));

  }, [user, authLoading, isOnboardingChecked, hasCompletedOnboarding, navigation]);

  return (
    <View style={s.container}>
      <Image
        source={require('@/assets/images/logoBR.png')}
        style={s.logo}
      />
      <ActivityIndicator size="large" color="#4F39F6" style={{ marginTop: 28 }} />
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  logo: {
    width: 280,
    height: 110,
    resizeMode: 'contain',
  },
});
