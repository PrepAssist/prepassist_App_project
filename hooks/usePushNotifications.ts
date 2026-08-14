import { useEffect } from 'react';
import { Platform } from 'react-native';
import { doc, setDoc, arrayUnion } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigation } from '@react-navigation/native';
import firebase from '@react-native-firebase/app';
import messaging from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, EventType } from '@notifee/react-native';

function isFirebaseReady(): boolean {
  if (Platform.OS === 'web') return false;
  try {
    return !!(firebase && firebase.apps && firebase.apps.length > 0);
  } catch (e) {
    return false;
  }
}

const VALID_SCREENS = new Set([
  "Index", "Login", "Onboarding", "VerifyEmail", "Tabs", "Account", "AiMentor",
  "Articles", "Calendar", "CloudVault", "CreditLedger", "CurrentAffairs",
  "EvaluateMains", "MainsBank", "Mindmaps", "Notes", "PaymentSuccess", "Payments",
  "PdfQuiz", "Pricing", "PrivacyPolicy", "Profile", "Progress", "QuestionBank",
  "QuizSession", "RagNotes", "RawNotes", "Settings", "Telemetry",
  "TermsAndConditions", "Transmissions", "Upgrade", "Version", "WeakAreas",
  "Xray", "VaultChatSession", "MainsResultDetail"
]);

function normalizeRoute(route: any): string | null {
  if (!route || typeof route !== 'string') return null;
  let cleanRoute = route.trim();
  
  if (cleanRoute.startsWith('http://') || cleanRoute.startsWith('https://') || cleanRoute.toLowerCase().includes('prepassist.in')) {
    const url = cleanRoute.startsWith('http') ? cleanRoute : `https://${cleanRoute}`;
    const { Linking } = require('react-native');
    Linking.openURL(url).catch(() => {});
    return null;
  }

  if (cleanRoute.startsWith('/')) {
    cleanRoute = cleanRoute.substring(1);
  }

  if (cleanRoute === 'current-affairs' || cleanRoute === 'currentaffairs') return 'CurrentAffairs';
  if (cleanRoute === 'pdf-quiz' || cleanRoute === 'pdfquiz') return 'PdfQuiz';
  if (cleanRoute === 'evaluate-mains') return 'EvaluateMains';
  if (cleanRoute === 'ai-mentor' || cleanRoute === 'aimentor') return 'AiMentor';
  if (cleanRoute === 'cloud-vault' || cleanRoute === 'cloudvault') return 'CloudVault';
  if (cleanRoute === 'mains-bank' || cleanRoute === 'mainsbank') return 'MainsBank';
  if (cleanRoute === 'question-bank' || cleanRoute === 'questionbank') return 'QuestionBank';
  if (cleanRoute === 'pricing' || cleanRoute === 'upgrade') return 'Pricing';
  if (cleanRoute === 'articles') return 'Articles';
  if (cleanRoute === 'notes') return 'Notes';
  if (cleanRoute === 'progress') return 'Progress';
  if (cleanRoute === 'calendar') return 'Calendar';

  const candidate = cleanRoute.length > 0 ? cleanRoute.charAt(0).toUpperCase() + cleanRoute.slice(1) : null;
  if (candidate && VALID_SCREENS.has(candidate)) {
    return candidate;
  }
  
  console.warn(`[Push Notification] Unrecognized target screen route: '${route}'. Ignoring navigation to prevent crash.`);
  return null;
}

async function registerForPushNotificationsAsync() {
  let deviceToken;

  if (!isFirebaseReady()) return { deviceToken: undefined };

  try {
    if (Platform.OS === 'android') {
      try {
        await notifee.createChannel({
          id: 'prepassist_v4',
          name: 'PrepAssist Notifications',
          importance: AndroidImportance.HIGH,
          vibration: true,
        });
      } catch (err) {
        console.log('notifee channel error:', err);
      }
    }

    let authStatus = -1;
    try {
      authStatus = await Promise.race([
        messaging().requestPermission(),
        new Promise<number>((res) => setTimeout(() => res(-1), 2500))
      ]);
      await notifee.requestPermission();
    } catch (err) {
      console.log('Firebase requestPermission error:', err);
    }
    
    const enabled =
      authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
      authStatus === messaging.AuthorizationStatus.PROVISIONAL;

    if (!enabled) {
      console.log('Push notification permission denied by user.');
    }

    try {
      if (Platform.OS === 'ios') {
        if (!messaging().isDeviceRegisteredForRemoteMessages) {
          try {
            await messaging().registerDeviceForRemoteMessages();
          } catch (regErr) {
            // iOS simulator cannot register for APNs remote messages
            console.log('[Push] APNs registration skipped (expected on iOS simulator)');
          }
        }
      }
      deviceToken = await Promise.race([
        messaging().getToken(),
        new Promise<string | undefined>((res) => setTimeout(() => res(undefined), 3000))
      ]);
      if (deviceToken) {
        console.log('True FCM Token:', deviceToken);
      }
    } catch (e: any) {
      if (e?.code === 'messaging/unregistered' || e?.message?.includes('unregistered')) {
        console.log('[Push] APNs token unavailable on iOS Simulator (requires physical iPhone with APNs profile).');
      } else {
        console.log('Error getting push token:', e?.message || String(e));
      }
    }
  } catch (err) {
    console.warn('registerForPushNotificationsAsync error:', err);
  }

  return { deviceToken };
}

export function usePushNotifications() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();

  useEffect(() => {
    if (!user || Platform.OS === 'web' || !isFirebaseReady()) return;

    // Delay registration slightly to avoid RCTEventEmitter race condition on cold start
    const startupDelay = setTimeout(() => {
    let unsubscribeNotifee: (() => void) | undefined;
    let unsubscribeOnNotificationOpenedApp: (() => void) | undefined;
    let unsubscribeOnMessage: (() => void) | undefined;

    try {
      registerForPushNotificationsAsync().then(async (tokens) => {
        if (tokens && tokens.deviceToken && user?.uid) {
          try {
            const userRef = doc(db, 'users', user.uid);
            await setDoc(userRef, { fcmTokens: arrayUnion(tokens.deviceToken) }, { merge: true });
            console.log('Successfully saved FCM token to Firestore');
          } catch (error) {
            console.error('Error saving FCM token to Firestore:', error);
          }
        }
      }).catch(err => console.log('registerForPushNotificationsAsync catch:', err));

      // Notifee Listener for FOREGROUND notification taps
      try {
        unsubscribeNotifee = notifee.onForegroundEvent(({ type, detail }) => {
          if (type === EventType.PRESS) {
            console.log('User interacted with Notifee notification:', detail.notification);
            const targetScreen = normalizeRoute(detail.notification?.data?.route);
            if (targetScreen) {
              navigation.navigate(targetScreen as any);
            }
          }
        });
      } catch (err) {
        console.log('notifee onForegroundEvent error:', err);
      }

      // Firebase Listener for when app is running in background and user clicks notification
      try {
        unsubscribeOnNotificationOpenedApp = messaging().onNotificationOpenedApp(remoteMessage => {
          console.log('User interacted with Firebase background notification:', remoteMessage);
          const targetScreen = normalizeRoute(remoteMessage.data?.route);
          if (targetScreen) {
            navigation.navigate(targetScreen as any);
          }
        });
      } catch (err) {
        console.log('onNotificationOpenedApp error:', err);
      }

      // Firebase Listener for when app is completely terminated and user clicks notification
      try {
        messaging().getInitialNotification().then(remoteMessage => {
          if (remoteMessage) {
            console.log('User interacted with Firebase terminated notification:', remoteMessage);
            const targetScreen = normalizeRoute(remoteMessage.data?.route);
            if (targetScreen) {
              setTimeout(() => {
                navigation.navigate(targetScreen as any);
              }, 500);
            }
          }
        }).catch(err => console.log('getInitialNotification catch:', err));
      } catch (err) {
        console.log('getInitialNotification try catch:', err);
      }

      // Firebase Listener for FOREGROUND messages
      try {
        unsubscribeOnMessage = messaging().onMessage(async remoteMessage => {
          console.log('Firebase foreground message received:', remoteMessage);
          const title = remoteMessage.notification?.title || (remoteMessage.data?.title as string) || 'PrepAssist Update';
          const body = remoteMessage.notification?.body || (remoteMessage.data?.body as string) || '';

          if (title || body) {
            const channelId = await notifee.createChannel({
              id: 'prepassist_v4',
              name: 'PrepAssist Notifications',
              importance: AndroidImportance.HIGH,
              vibration: true,
            });

            await notifee.displayNotification({
              title,
              body,
              android: {
                channelId,
                smallIcon: 'ic_notification',
                largeIcon: 'ic_brand_logo',
                pressAction: { id: 'default' },
              },
              data: remoteMessage.data,
            });
          }
        });
      } catch (err) {
        console.log('onMessage error:', err);
      }
    } catch (e) {
      console.warn('Error setting up push notifications:', e);
    }

      return () => {
        if (unsubscribeNotifee) unsubscribeNotifee();
        if (unsubscribeOnNotificationOpenedApp) unsubscribeOnNotificationOpenedApp();
        if (unsubscribeOnMessage) unsubscribeOnMessage();
      };
    }, 1500); // 1.5s delay ensures JS bridge is fully ready

    return () => {
      clearTimeout(startupDelay);
    };
  }, [user]);
}

export default usePushNotifications;
