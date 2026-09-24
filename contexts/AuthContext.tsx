import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  User,
  updateProfile,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  sendPasswordResetEmail,
  sendEmailVerification,
} from 'firebase/auth';
import {
  doc, onSnapshot, setDoc, getDoc } from 'firebase/firestore';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

import { Platform } from 'react-native';
import { GoogleSignin } from '@react-native-google-signin/google-signin';

import { auth, db } from '@/lib/firebase';



import AsyncStorage from '@/lib/safeStorage';
import {
  setSingularCustomUserId,
  unsetSingularCustomUserId,
  setSingularUserDetails,
  clearSingularUserDetails,
  trackSingularEvent,
  SingularEvents,
} from '@/services/singular';

const ensureUserProfile = async (user: User, name?: string, phone?: string) => {
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        userId: user.uid,
        email: user.email || '',
        fullName: name || user.displayName || '',
        phoneNumber: phone || '',
        credits: 10,
        tier: 'free',
        role: 'student',
        createdAt: new Date().toISOString(),
      });

      // Dispatch automated welcome email only for brand new mobile signups
      if (user.email) {
        fetch('https://prepassist.in/api/email/welcome', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: user.email,
            userName: name || user.displayName || user.email.split('@')[0] || '',
            userId: user.uid,
          }),
        }).catch((err) => console.warn('[SMTP] Welcome email error on mobile signup:', err));
      }
    }
  } catch (error) {
    console.error('Failed to ensure user profile:', error);
  }
};

type AuthState = {
  user: User | null;
  profile: { credits: number; tier: string; storageLimitBytes?: number; hasCloudNotes?: boolean; isUnlimitedStorage?: boolean; storageUsedBytes?: number; fullName?: string; phoneNumber?: string } | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string, name: string, phone: string) => Promise<string | null>;
  signInWithGoogleIdToken: (idToken: string) => Promise<string | null>;
  signInWithApple: (idToken: string, rawNonce: string, name?: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<string | null>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [profile, setProfile] = useState<{ credits: number; tier: string; storageLimitBytes?: number; hasCloudNotes?: boolean; isUnlimitedStorage?: boolean; storageUsedBytes?: number; fullName?: string; phoneNumber?: string } | null>(null);
  const [loading, setLoading] = useState(() => !auth.currentUser);

  useEffect(() => {
    let unsubscribeProfile: (() => void) | undefined;

    // Safety timeout: give Firebase ample time (10s) on cold start / heavy device load
    // so we never prematurely declare an authenticated user as logged-out.
    const safetyTimer = setTimeout(() => {
      setLoading(false);
    }, 10000);

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      clearTimeout(safetyTimer);
      setUser(currentUser);
      setLoading(false); // Instantly unblock app loading state

      if (currentUser) {
        // Synchronize authenticated user with Singular
        setSingularCustomUserId(currentUser.uid);
        if (currentUser.email || currentUser.phoneNumber) {
          setSingularUserDetails(currentUser.email || undefined, currentUser.phoneNumber || undefined);
        }

        // Authenticated user: guarantee onboarding is marked done so they NEVER see onboarding slides
        AsyncStorage.setItem('hasCompletedOnboarding', 'true').catch(() => {});
        unsubscribeProfile = onSnapshot(doc(db, 'users', currentUser.uid), (docSnap: any) => {
          setProfile({
            credits: docSnap.exists() ? docSnap.data().credits ?? 0 : 0,
            tier: docSnap.exists() ? docSnap.data().tier ?? 'free' : 'free',
            storageLimitBytes: docSnap.exists() ? docSnap.data().storageLimitBytes : undefined,
            hasCloudNotes: docSnap.exists() ? docSnap.data().hasCloudNotes : false,
            isUnlimitedStorage: docSnap.exists() ? docSnap.data().isUnlimitedStorage : false,
            storageUsedBytes: docSnap.exists() ? docSnap.data().storageUsedBytes : 0,
            fullName: docSnap.exists() ? docSnap.data().fullName : undefined,
            phoneNumber: docSnap.exists() ? docSnap.data().phoneNumber : undefined,
          });
        }, (error: any) => {
          console.error('Failed to sync profile:', error);
        });
      } else {
        unsetSingularCustomUserId();
        clearSingularUserDetails();
        setProfile(null);
      }
    });

    return () => {
      clearTimeout(safetyTimer);
      unsubscribeAuth();
      if (unsubscribeProfile) {unsubscribeProfile();}
    };
  }, []);

  const getFriendlyErrorMessage = (error: any): string => {
    const code = error?.code || '';
    switch (code) {
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/user-not-found':
        return 'No account found matching this email. Please check your address or sign up.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
        return 'Incorrect email or password. Please verify your details or reset your password.';
      case 'auth/email-already-in-use':
        return 'An account is already registered with this email address. Please sign in instead.';
      case 'auth/network-request-failed':
        return 'Unable to connect to PrepAssist. Please check your internet connection and try again.';
      case 'auth/too-many-requests':
        return 'Too many unsuccessful attempts. For your security, please wait a few moments before trying again.';
      case 'auth/user-disabled':
        return 'This account has been deactivated. Please contact support@prepassist.com.';
      default: {
        const msg = error?.message ?? '';
        if (msg.includes('auth/network-request-failed')) {
          return 'Unable to connect to PrepAssist. Please check your internet connection and try again.';
        }
        if (msg.includes('auth/')) {
          return "We couldn't sign you in with those credentials. Please check your details and try again.";
        }
        if (msg.includes('Firebase:')) {
          const cleaned = msg.replace(/Firebase:\s*Error\s*\(.*?\)\.?/i, '').trim();
          return cleaned || "We couldn't sign you in right now. Please try again.";
        }
        return msg || "We couldn't sign you in right now. Please try again.";
      }
    }
  };

  const signIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
      AsyncStorage.setItem('hasCompletedOnboarding', 'true').catch(() => {});
      trackSingularEvent(SingularEvents.sngLogin, { method: 'email' });
      return null;
    } catch (err: any) {
      return getFriendlyErrorMessage(err);
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string, name: string, phone: string): Promise<string | null> => {
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      AsyncStorage.setItem('hasCompletedOnboarding', 'true').catch(() => {});
      if (userCredential.user) {
        await updateProfile(userCredential.user, { displayName: name });
        await ensureUserProfile(userCredential.user, name, phone);
        await sendEmailVerification(userCredential.user);
        trackSingularEvent(SingularEvents.sngCompleteRegistration, { method: 'email' });
      }
      return null;
    } catch (err: any) {
      return getFriendlyErrorMessage(err);
    }
  }, []);

  const signInWithGoogleIdToken = useCallback(async (idToken: string): Promise<string | null> => {
    try {
      const credential = GoogleAuthProvider.credential(idToken);
      const userCredential = await signInWithCredential(auth, credential);
      AsyncStorage.setItem('hasCompletedOnboarding', 'true').catch(() => {});
      if (userCredential.user) {
        await ensureUserProfile(userCredential.user);
        trackSingularEvent(SingularEvents.sngLogin, { method: 'google' });
      }
      return null;
    } catch (err: any) {
      return getFriendlyErrorMessage(err);
    }
  }, []);

  const signInWithApple = useCallback(async (idToken: string, rawNonce: string, name?: string): Promise<string | null> => {
    try {
      const provider = new OAuthProvider('apple.com');
      const credential = provider.credential(
        rawNonce ? { idToken, rawNonce } : { idToken }
      );
      const userCredential = await signInWithCredential(auth, credential);
      AsyncStorage.setItem('hasCompletedOnboarding', 'true').catch(() => {});

      // Update profile with name if provided (Apple only provides it on the first login)
      if (name && userCredential.user) {
         await updateProfile(userCredential.user, { displayName: name });
      }
      if (userCredential.user) {
         await ensureUserProfile(userCredential.user, name);
         trackSingularEvent(SingularEvents.sngLogin, { method: 'apple' });
      }
      return null;
    } catch (err: any) {
      return getFriendlyErrorMessage(err);
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (Platform.OS !== 'web') {
        try {
          if (GoogleSignin) {
            await GoogleSignin.signOut();
          }
        } catch (e) {
          // Ignore error if not signed in with Google
        }
      }
      unsetSingularCustomUserId();
      clearSingularUserDetails();
      await firebaseSignOut(auth);
    } catch (err) {
      console.error('Sign out error', err);
    }
  }, []);

  const resetPassword = useCallback(async (email: string): Promise<string | null> => {
    try {
      await sendPasswordResetEmail(auth, email, {
        url: 'https://prepassist.in/login',
      });
      return null;
    } catch (err: any) {
      return err?.message ?? 'An error occurred while sending the reset email.';
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        signIn,
        signUp,
        signInWithGoogleIdToken,
        signInWithApple,
        signOut,
        resetPassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {throw new Error('useAuth must be used within AuthProvider');}
  return ctx;
}
