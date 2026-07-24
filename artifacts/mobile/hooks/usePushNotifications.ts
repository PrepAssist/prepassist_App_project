import { useEffect } from 'react';
import { Platform } from 'react-native';
import { doc, setDoc, arrayUnion } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'expo-router';

let firebaseApp: any = null;
let messaging: any = null;
let notifee: any = null;
let AndroidImportance: any = null;
let EventType: any = null;

try {
  firebaseApp = require('@react-native-firebase/app').default;
  messaging = require('@react-native-firebase/messaging').default;
} catch (e) {
  console.log('React Native Firebase module unavailable:', e);
}

try {
  const notifeeModule = require('@notifee/react-native');
  notifee = notifeeModule.default;
  AndroidImportance = notifeeModule.AndroidImportance;
  EventType = notifeeModule.EventType;
} catch (e) {
  console.log('Notifee module unavailable:', e);
}

// Register background message handler if Firebase Messaging is available natively
if (Platform.OS !== 'web' && messaging && firebaseApp && firebaseApp.apps && firebaseApp.apps.length > 0) {
  try {
    messaging().setBackgroundMessageHandler(async (remoteMessage: any) => {
      console.log('Firebase background message received:', remoteMessage);
    });
  } catch (e) {
    console.log('Error setting background message handler:', e);
  }
}

async function registerForPushNotificationsAsync() {
  let deviceToken;

  if (Platform.OS === 'web' || !messaging) {
    return { deviceToken: undefined };
  }

  if (Platform.OS === 'android' && notifee && AndroidImportance) {
    try {
      await notifee.createChannel({
        id: 'default',
        name: 'Default Channel',
        importance: AndroidImportance.HIGH,
        vibration: true,
      });
    } catch (err) {
      console.log('notifee channel error:', err);
    }
  }

  let authStatus = -1;
  try {
    authStatus = await messaging().requestPermission();
    if (notifee) {
      await notifee.requestPermission();
    }
  } catch (err) {
    console.log('Firebase requestPermission error:', err);
  }
  
  const enabled =
    messaging.AuthorizationStatus &&
    (authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
     authStatus === messaging.AuthorizationStatus.PROVISIONAL);

  if (!enabled) {
    console.log('Failed to get push token for push notification! User denied permission.');
  }

  try {
    deviceToken = await messaging().getToken();
    console.log('True FCM Token:', deviceToken);
  } catch (e) {
    console.log('Error getting push token:', e);
  }

  return { deviceToken };
}

export function usePushNotifications() {
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!user || Platform.OS === 'web' || !messaging) return;

    let unsubscribeNotifee: (() => void) | undefined;
    let unsubscribeOnNotificationOpenedApp: (() => void) | undefined;
    let unsubscribeOnMessage: (() => void) | undefined;

    registerForPushNotificationsAsync().then(async (tokens) => {
      if (tokens && tokens.deviceToken && user?.uid) {
        try {
          const userRef = doc(db, 'users', user.uid);
          const updateData: any = {
            fcmTokens: arrayUnion(tokens.deviceToken)
          };
          
          await setDoc(userRef, updateData, { merge: true });
          console.log('Successfully saved FCM token to Firestore');
        } catch (error) {
          console.error('Error saving FCM token to Firestore:', error);
        }
      }
    }).catch(err => console.log('registerForPushNotificationsAsync catch:', err));

    // Notifee Listener for FOREGROUND notification taps
    if (notifee && EventType) {
      try {
        unsubscribeNotifee = notifee.onForegroundEvent(({ type, detail }: any) => {
          if (type === EventType.PRESS) {
            console.log('User interacted with Notifee notification:', detail.notification);
            const route = detail.notification?.data?.route;
            if (typeof route === 'string') {
              router.push(route as any);
            }
          }
        });
      } catch (err) {
        console.log('notifee onForegroundEvent error:', err);
      }
    }

    // Firebase Listener for when app is running in background and user clicks notification
    try {
      unsubscribeOnNotificationOpenedApp = messaging().onNotificationOpenedApp((remoteMessage: any) => {
        console.log('User interacted with Firebase background notification:', remoteMessage);
        const route = remoteMessage.data?.route;
        if (typeof route === 'string') {
          router.push(route as any);
        }
      });
    } catch (err) {
      console.log('onNotificationOpenedApp error:', err);
    }

    // Firebase Listener for when app is completely terminated and user clicks notification
    try {
      messaging().getInitialNotification().then((remoteMessage: any) => {
        if (remoteMessage) {
          console.log('User interacted with Firebase terminated notification:', remoteMessage);
          const route = remoteMessage.data?.route;
          if (typeof route === 'string') {
            setTimeout(() => {
              router.push(route as any);
            }, 500);
          }
        }
      }).catch((err: any) => console.log('getInitialNotification catch:', err));
    } catch (err) {
      console.log('getInitialNotification try catch:', err);
    }

    // Firebase Listener for FOREGROUND messages
    try {
      unsubscribeOnMessage = messaging().onMessage(async (remoteMessage: any) => {
        console.log('Firebase foreground message received:', remoteMessage);
        if (remoteMessage.notification && notifee && AndroidImportance) {
          const channelId = await notifee.createChannel({
            id: 'default',
            name: 'Default Channel',
            importance: AndroidImportance.HIGH,
          });

          await notifee.displayNotification({
            title: remoteMessage.notification.title,
            body: remoteMessage.notification.body,
            android: {
              channelId,
              smallIcon: 'ic_launcher',
              pressAction: { id: 'default' },
            },
            data: remoteMessage.data,
          });
        }
      });
    } catch (err) {
      console.log('onMessage error:', err);
    }

    return () => {
      if (unsubscribeNotifee) unsubscribeNotifee();
      if (unsubscribeOnNotificationOpenedApp) unsubscribeOnNotificationOpenedApp();
      if (unsubscribeOnMessage) unsubscribeOnMessage();
    };
  }, [user]);
}

export default usePushNotifications;
