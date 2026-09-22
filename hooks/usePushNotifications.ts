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
  if (Platform.OS === 'web') {return false;}
  try {
    return !!(firebase && firebase.apps && firebase.apps.length > 0);
  } catch (e) {
    return false;
  }
}

const VALID_SCREENS = new Set([
  'Index', 'Login', 'Onboarding', 'VerifyEmail', 'Tabs', 'Account', 'AiMentor',
  'Articles', 'Calendar', 'CloudVault', 'CreditLedger', 'CurrentAffairs',
  'EvaluateMains', 'MainsBank', 'Mindmaps', 'Notes', 'PaymentSuccess', 'Payments',
  'PdfQuiz', 'Pricing', 'PrivacyPolicy', 'Profile', 'Progress', 'QuestionBank',
  'QuizSession', 'RagNotes', 'RawNotes', 'Settings', 'Telemetry',
  'TermsAndConditions', 'Upgrade', 'Version', 'WeakAreas',
  'Xray', 'VaultChatSession', 'MainsResultDetail',
]);

function normalizeRoute(route: any): string | null {
  if (!route || typeof route !== 'string') {return null;}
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

  if (cleanRoute === 'current-affairs' || cleanRoute === 'currentaffairs') {return 'CurrentAffairs';}
  if (cleanRoute === 'pdf-quiz' || cleanRoute === 'pdfquiz') {return 'PdfQuiz';}
  if (cleanRoute === 'evaluate-mains') {return 'EvaluateMains';}
  if (cleanRoute === 'ai-mentor' || cleanRoute === 'aimentor') {return 'AiMentor';}
  if (cleanRoute === 'cloud-vault' || cleanRoute === 'cloudvault') {return 'CloudVault';}
  if (cleanRoute === 'mains-bank' || cleanRoute === 'mainsbank') {return 'MainsBank';}
  if (cleanRoute === 'question-bank' || cleanRoute === 'questionbank') {return 'QuestionBank';}
  if (cleanRoute === 'pricing' || cleanRoute === 'upgrade') {return 'Pricing';}
  if (cleanRoute === 'articles') {return 'Articles';}
  if (cleanRoute === 'notes') {return 'Notes';}
  if (cleanRoute === 'progress') {return 'Progress';}
  if (cleanRoute === 'calendar') {return 'Calendar';}

  const candidate = cleanRoute.length > 0 ? cleanRoute.charAt(0).toUpperCase() + cleanRoute.slice(1) : null;
  if (candidate && VALID_SCREENS.has(candidate)) {
    return candidate;
  }

  console.warn(`[Push Notification] Unrecognized target screen route: '${route}'. Ignoring navigation to prevent crash.`);
  return null;
}

async function registerForPushNotificationsAsync() {
  let deviceToken;

  if (!isFirebaseReady()) {return { deviceToken: undefined };}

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
      authStatus = await messaging().requestPermission({
        alert: true,
        badge: true,
        sound: true,
        provisional: false,
      });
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
            console.log('[Push] APNs registration warning:', regErr);
          }
        }
      }
      deviceToken = await messaging().getToken();
      if (deviceToken) {
        console.log('[Push] True FCM Token:', deviceToken);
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
    if (!user || Platform.OS === 'web' || !isFirebaseReady()) {return;}

    let isMounted = true;
    const unsubscribers: Array<() => void> = [];

    // Delay registration slightly to avoid RCTEventEmitter race condition on cold start
    const startupDelay = setTimeout(() => {
      if (!isMounted) {return;}

      try {
        registerForPushNotificationsAsync().then(async (tokens) => {
          if (tokens && tokens.deviceToken && user?.uid && isMounted) {
            try {
              const userRef = doc(db, 'users', user.uid);
              await setDoc(userRef, { fcmTokens: arrayUnion(tokens.deviceToken) }, { merge: true });
              console.log('Successfully saved FCM token to Firestore');
            } catch (error) {
              console.error('Error saving FCM token to Firestore:', error);
            }
          }
        }).catch(err => console.log('registerForPushNotificationsAsync catch:', err));

        // Token Refresh Listener
        try {
          const unsubTokenRefresh = messaging().onTokenRefresh(async (newToken) => {
            if (newToken && user?.uid && isMounted) {
              try {
                const userRef = doc(db, 'users', user.uid);
                await setDoc(userRef, { fcmTokens: arrayUnion(newToken) }, { merge: true });
                console.log('Successfully saved refreshed FCM token to Firestore');
              } catch (err) {
                console.error('Error saving refreshed FCM token to Firestore:', err);
              }
            }
          });
          unsubscribers.push(unsubTokenRefresh);
        } catch (err) {
          console.log('onTokenRefresh error:', err);
        }

        // Notifee Listener for FOREGROUND notification taps
        try {
          const unsubNotifee = notifee.onForegroundEvent(({ type, detail }) => {
            if (type === EventType.PRESS && isMounted) {
              console.log('User interacted with Notifee notification:', detail.notification);
              const targetScreen = normalizeRoute(detail.notification?.data?.route);
              if (targetScreen) {
                navigation.navigate(targetScreen as any);
              }
            }
          });
          unsubscribers.push(unsubNotifee);
        } catch (err) {
          console.log('notifee onForegroundEvent error:', err);
        }

        // Firebase Listener for when app is running in background and user clicks notification
        try {
          const unsubOpenedApp = messaging().onNotificationOpenedApp(remoteMessage => {
            if (isMounted) {
              console.log('User interacted with Firebase background notification:', remoteMessage);
              const targetScreen = normalizeRoute(remoteMessage.data?.route);
              if (targetScreen) {
                navigation.navigate(targetScreen as any);
              }
            }
          });
          unsubscribers.push(unsubOpenedApp);
        } catch (err) {
          console.log('onNotificationOpenedApp error:', err);
        }

        // Firebase Listener for when app is completely terminated and user clicks notification
        try {
          messaging().getInitialNotification().then(remoteMessage => {
            if (remoteMessage && isMounted) {
              console.log('User interacted with Firebase terminated notification:', remoteMessage);
              const targetScreen = normalizeRoute(remoteMessage.data?.route);
              if (targetScreen) {
                setTimeout(() => {
                  if (isMounted) {navigation.navigate(targetScreen as any);}
                }, 500);
              }
            }
          }).catch(err => console.log('getInitialNotification catch:', err));
        } catch (err) {
          console.log('getInitialNotification try catch:', err);
        }

        // Firebase Listener for FOREGROUND messages
        try {
          const unsubMessage = messaging().onMessage(async remoteMessage => {
            if (!isMounted) {return;}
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
                ios: {
                  foregroundPresentationOptions: {
                    badge: true,
                    sound: true,
                    banner: true,
                    list: true,
                  },
                },
                data: remoteMessage.data,
              });
            }
          });
          unsubscribers.push(unsubMessage);
        } catch (err) {
          console.log('onMessage error:', err);
        }
      } catch (e) {
        console.warn('Error setting up push notifications:', e);
      }
    }, 1500);

    return () => {
      isMounted = false;
      clearTimeout(startupDelay);
      unsubscribers.forEach(unsub => {
        try { unsub(); } catch (_) {}
      });
    };
  }, [user?.uid, navigation, user]);
}

export default usePushNotifications;
