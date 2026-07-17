import { useEffect } from 'react';
import { Platform } from 'react-native';
import { doc, setDoc, arrayUnion } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'expo-router';
import messaging from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, EventType } from '@notifee/react-native';

// Firebase background message handler (Must be outside of React lifecycle)
messaging().setBackgroundMessageHandler(async remoteMessage => {
  console.log('Firebase background message received:', remoteMessage);
});

async function registerForPushNotificationsAsync() {
  let deviceToken;

  if (Platform.OS === 'android') {
    await notifee.createChannel({
      id: 'default',
      name: 'Default Channel',
      importance: AndroidImportance.HIGH,
      vibration: true,
    });
  }

  let authStatus = -1;
  try {
    // Request permission for React Native Firebase (required for iOS)
    authStatus = await messaging().requestPermission();
    // Also request for notifee (for local notifications)
    await notifee.requestPermission();
  } catch (err) {
    console.log('Firebase requestPermission error:', err);
  }
  
  const enabled =
    authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
    authStatus === messaging.AuthorizationStatus.PROVISIONAL;

  if (!enabled) {
    console.log('Failed to get push token for push notification! User denied permission.');
  }

  try {
    // Gets the true FCM token using React Native Firebase (works perfectly on iOS and Android)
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
    if (!user) return;

    registerForPushNotificationsAsync().then(async (tokens) => {
      if (tokens && tokens.deviceToken && user?.uid) {
        // Save the push tokens to Firestore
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
    });

    // Notifee Listener for FOREGROUND notification taps
    const unsubscribeNotifee = notifee.onForegroundEvent(({ type, detail }) => {
      switch (type) {
        case EventType.PRESS:
          console.log('User interacted with Notifee notification:', detail.notification);
          const route = detail.notification?.data?.route;
          if (typeof route === 'string') {
            router.push(route as any);
          }
          break;
      }
    });

    // Firebase Listener for when app is running in background and user clicks notification
    const unsubscribeOnNotificationOpenedApp = messaging().onNotificationOpenedApp(remoteMessage => {
      console.log('User interacted with Firebase background notification:', remoteMessage);
      const route = remoteMessage.data?.route;
      if (typeof route === 'string') {
        router.push(route as any);
      }
    });

    // Firebase Listener for when app is completely terminated and user clicks notification
    messaging().getInitialNotification().then(remoteMessage => {
      if (remoteMessage) {
        console.log('User interacted with Firebase terminated notification:', remoteMessage);
        const route = remoteMessage.data?.route;
        if (typeof route === 'string') {
          // Add a small delay to ensure navigation tree is ready on cold boot
          setTimeout(() => {
            router.push(route as any);
          }, 500);
        }
      }
    });

    // Firebase Listener for FOREGROUND messages (app is actively open)
    // By default, FCM does not show a banner in the foreground. We manually trigger a local one.
    const unsubscribeOnMessage = messaging().onMessage(async remoteMessage => {
      console.log('Firebase foreground message received:', remoteMessage);
      if (remoteMessage.notification) {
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
            pressAction: {
              id: 'default',
            },
          },
          data: remoteMessage.data,
        });
      }
    });

    return () => {
      unsubscribeNotifee();
      unsubscribeOnNotificationOpenedApp();
      unsubscribeOnMessage();
    };
  }, [user]);
}
