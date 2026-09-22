import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeFirestore, getFirestore, memoryLocalCache } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import * as authModule from 'firebase/auth';
import ReactNativeAsyncStorage from './safeStorage';
import { Platform } from 'react-native';

const { getAuth, initializeAuth } = authModule;
const getReactNativePersistence = (authModule as any).getReactNativePersistence;

declare const window: any;

// CRITICAL: Firebase JS SDK auth module checks navigator.userAgent to determine
// whether to use XMLHttpRequest or fetch. Without this, it fails with
// auth/network-request-failed in Expo React Native environments.
if (typeof window !== 'undefined') {
  if (!window.navigator) {window.navigator = {};}
  if (!window.navigator.userAgent) {
    window.navigator.userAgent = 'ReactNative';
  }
  if (!window.location) {
    window.location = { href: 'http://localhost', origin: 'http://localhost', protocol: 'http:' };
  }
}
if (typeof global !== 'undefined') {
  if (!(global as any).navigator) {(global as any).navigator = {};}
  if (!(global as any).navigator.userAgent) {
    (global as any).navigator.userAgent = 'ReactNative';
  }
  if (!(global as any).location) {
    (global as any).location = { href: 'http://localhost', origin: 'http://localhost', protocol: 'http:' };
  }
}

// Your Firebase configuration
const firebaseConfig = {
  apiKey: 'AIzaSyCi5nA-ZtNLgVDM0UIJj7cWrPQhulEPy70',
  authDomain: 'prepassist-v2.firebaseapp.com',
  databaseURL: 'https://prepassist-v2-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'prepassist-v2',
  storageBucket: 'prepassist-v2.firebasestorage.app',
  messagingSenderId: '848376794933',
  appId: '1:848376794933:web:6f10da60d65ccdc470067c',
};

import rnfirebase from '@react-native-firebase/app';

if (Platform.OS !== 'web') {
  try {
    if (!rnfirebase.apps || !rnfirebase.apps.length) {
      rnfirebase.initializeApp(firebaseConfig).catch(() => {});
    }
  } catch (e) {
    // Auto-initialized via google-services.json if present
  }
}

// Initialize Firebase safely (prevents duplicate app error during hot-reloading)
let app;
let isNewApp = false;
if (!getApps().length) {
  app = initializeApp(firebaseConfig);
  isNewApp = true;
} else {
  app = getApp();
}

// Initialize Firebase services with high-speed persistent offline local caching
let dbInstance;
if (isNewApp) {
  dbInstance = initializeFirestore(app, {
    localCache: memoryLocalCache(),
  });
} else {
  dbInstance = getFirestore(app);
}
export const db = dbInstance;
export const storage = getStorage(app);

// Initialize Firebase Auth with AsyncStorage for persistence on mobile
let authInstance;
if (isNewApp) {
  if (Platform.OS === 'web') {
    // Web browsers handle persistence automatically natively
    authInstance = getAuth(app);
  } else {
    // Statically imported initializeAuth is required for Firebase v10+ in Expo
    authInstance = initializeAuth(app, {
      persistence: getReactNativePersistence(ReactNativeAsyncStorage),
    });
  }
} else {
  authInstance = getAuth(app);
}
export const auth = authInstance;
