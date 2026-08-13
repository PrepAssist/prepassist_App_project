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
  sendEmailVerification
} from "firebase/auth";
import {
  doc, onSnapshot, setDoc, getDoc } from "firebase/firestore";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import { Platform } from "react-native";
import { GoogleSignin } from "@react-native-google-signin/google-signin";

import { auth, db } from "@/lib/firebase";



const ensureUserProfile = async (user: User, name?: string, phone?: string) => {
  try {
    const userRef = doc(db, "users", user.uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        userId: user.uid,
        email: user.email || "",
        fullName: name || user.displayName || "",
        phoneNumber: phone || "",
        credits: 10,
        tier: "free",
        role: "student",
        createdAt: new Date().toISOString()
      });
    }
  } catch (error) {
    console.error("Failed to ensure user profile:", error);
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
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<{ credits: number; tier: string; storageLimitBytes?: number; hasCloudNotes?: boolean; isUnlimitedStorage?: boolean; storageUsedBytes?: number; fullName?: string; phoneNumber?: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unsubscribeProfile: (() => void) | undefined;

    // Safety timeout: ensure loading state unblocks within 1.5s even if Firebase listener stalls
    const safetyTimer = setTimeout(() => {
      setLoading(false);
    }, 1500);

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      clearTimeout(safetyTimer);
      setUser(currentUser);
      setLoading(false); // Instantly unblock app loading state

      if (currentUser) {
        unsubscribeProfile = onSnapshot(doc(db, "users", currentUser.uid), (docSnap: any) => {
          setProfile({
            credits: docSnap.exists() ? docSnap.data().credits ?? 0 : 0,
            tier: docSnap.exists() ? docSnap.data().tier ?? "free" : "free",
            storageLimitBytes: docSnap.exists() ? docSnap.data().storageLimitBytes : undefined,
            hasCloudNotes: docSnap.exists() ? docSnap.data().hasCloudNotes : false,
            isUnlimitedStorage: docSnap.exists() ? docSnap.data().isUnlimitedStorage : false,
            storageUsedBytes: docSnap.exists() ? docSnap.data().storageUsedBytes : 0,
            fullName: docSnap.exists() ? docSnap.data().fullName : undefined,
            phoneNumber: docSnap.exists() ? docSnap.data().phoneNumber : undefined,
          });
        }, (error: any) => {
          console.error("Failed to sync profile:", error);
        });
      } else {
        setProfile(null);
      }
    });

    return () => {
      clearTimeout(safetyTimer);
      unsubscribeAuth();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, []);

  const getFriendlyErrorMessage = (error: any): string => {
    const code = error?.code || "";
    switch (code) {
      case "auth/invalid-email":
        return "The email address is badly formatted.";
      case "auth/user-not-found":
      case "auth/invalid-credential":
      case "auth/wrong-password":
        return "Incorrect email or password. Please try again.";
      case "auth/email-already-in-use":
        return "An account already exists with this email address.";
      case "auth/network-request-failed":
        return `Network error (${error?.code || 'auth/network-request-failed'}): ${error?.message || 'Check connection'}`;
      case "auth/too-many-requests":
        return "Too many failed login attempts. Please try again later.";
      default: {
        const msg = error?.message ?? "An unexpected authentication error occurred.";
        if (msg.includes("auth/")) {
            return "Authentication failed. Please check your credentials and try again.";
        }
        if (msg.includes("Firebase:")) {
            return msg.replace(/Firebase:\s*Error\s*\(.*?\)\.?/i, "").trim() || "An unexpected error occurred.";
        }
        return msg;
      }
    }
  };

  const signIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
      return null;
    } catch (err: any) {
      return getFriendlyErrorMessage(err);
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string, name: string, phone: string): Promise<string | null> => {
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      if (userCredential.user) {
        await updateProfile(userCredential.user, { displayName: name });
        await ensureUserProfile(userCredential.user, name, phone);
        await sendEmailVerification(userCredential.user);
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
      if (userCredential.user) {
        await ensureUserProfile(userCredential.user);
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
      
      // Update profile with name if provided (Apple only provides it on the first login)
      if (name && userCredential.user) {
         await updateProfile(userCredential.user, { displayName: name });
      }
      if (userCredential.user) {
         await ensureUserProfile(userCredential.user, name);
      }
      return null;
    } catch (err: any) {
      return getFriendlyErrorMessage(err);
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (Platform.OS !== "web") {
        try {
          if (GoogleSignin) {
            await GoogleSignin.signOut();
          }
        } catch (e) {
          // Ignore error if not signed in with Google
        }
      }
      await firebaseSignOut(auth);
    } catch (err) {
      console.error("Sign out error", err);
    }
  }, []);

  const resetPassword = useCallback(async (email: string): Promise<string | null> => {
    try {
      await sendPasswordResetEmail(auth, email, {
        url: "https://prepassist.in/login"
      });
      return null;
    } catch (err: any) {
      return err?.message ?? "An error occurred while sending the reset email.";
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
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
