import { useEffect, useRef } from 'react';
import { Platform, Alert } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { doc, setDoc, arrayUnion } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'expo-router';
import messaging from '@react-native-firebase/messaging';

// Default behavior for notifications received while app is foregrounded
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

// Firebase background message handler (Must be outside of React lifecycle)
messaging().setBackgroundMessageHandler(async remoteMessage => {
  console.log('Firebase background message received:', remoteMessage);
});

async function registerForPushNotificationsAsync() {
  let deviceToken;
  let expoToken;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }

  // Attempt to get permissions and tokens on all platforms and devices
  // Note: iOS Simulators may fail to get an APNs token without proper entitlements/signing
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  
  let authStatus = -1;
  try {
    // Request permission for React Native Firebase as well (especially required for iOS)
    authStatus = await messaging().requestPermission();
  } catch (err) {
    console.log('Firebase requestPermission error (expected on some iOS simulators):', err);
  }
  
  const enabled =
    authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
    authStatus === messaging.AuthorizationStatus.PROVISIONAL;

  if (!enabled && finalStatus !== 'granted') {
    console.log('Failed to get push token for push notification! (Status: ' + finalStatus + ')');
  }

  try {
    // Gets the true FCM token using React Native Firebase (works perfectly on iOS and Android)
    deviceToken = await messaging().getToken();
    console.log('True FCM Token:', deviceToken);

    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    if (projectId) {
       const expoTokenObject = await Notifications.getExpoPushTokenAsync({ projectId });
       expoToken = expoTokenObject.data;
       console.log('Expo Push Token:', expoToken);
    }
  } catch (e) {
    console.log('Error getting push token:', e);
    // Log the full error to help debug APNs simulator issues
    console.log(e);
  }

  return { deviceToken, expoToken };
}

export function usePushNotifications() {
  const { user } = useAuth();
  const router = useRouter();
  const notificationListener = useRef<Notifications.EventSubscription>();
  const responseListener = useRef<Notifications.EventSubscription>();

  useEffect(() => {
    if (!user) return;

    registerForPushNotificationsAsync().then(async (tokens) => {
      if (tokens && user?.uid) {
        // Save the push tokens to Firestore
        try {
          const userRef = doc(db, 'users', user.uid);
          const updateData: any = {};
          
          if (tokens.deviceToken) {
             updateData.fcmTokens = arrayUnion(tokens.deviceToken);
          }
          if (tokens.expoToken) {
             updateData.expoPushTokens = arrayUnion(tokens.expoToken);
          }
          
          if (Object.keys(updateData).length > 0) {
             await setDoc(userRef, updateData, { merge: true });
             console.log('Successfully saved push tokens to Firestore');
          }
        } catch (error) {
          console.error('Error saving push tokens to Firestore:', error);
        }
      }
    });

    // Listener for notifications received while app is in foreground
    notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
      console.log('Foreground notification received:', notification);
    });

    // Expo Listener for user tapping on the notification
    responseListener.current = Notifications.addNotificationResponseReceivedListener(response => {
      console.log('User interacted with Expo notification:', response);
      const route = response.notification.request.content.data?.route;
      if (typeof route === 'string') {
        router.push(route as any);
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
        await Notifications.scheduleNotificationAsync({
          content: {
            title: remoteMessage.notification.title,
            body: remoteMessage.notification.body,
            data: remoteMessage.data,
          },
          trigger: null, // trigger immediately
        });
      }
    });

    return () => {
      if (notificationListener.current) {
        notificationListener.current.remove();
      }
      if (responseListener.current) {
        responseListener.current.remove();
      }
      unsubscribeOnNotificationOpenedApp();
      unsubscribeOnMessage();
    };
  }, [user]);
}
