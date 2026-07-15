import { useEffect, useRef } from 'react';
import { Platform, Alert } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { doc, setDoc, arrayUnion } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';

// Default behavior for notifications received while app is foregrounded
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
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

  // Allow physical devices OR Android emulators (which support push notifications)
  if (Device.isDevice || Platform.OS === 'android') {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      console.log('Failed to get push token for push notification! (Status: ' + finalStatus + ')');
      // DO NOT RETURN NULL! Even if UI notifications are blocked by the user, we STILL want the FCM token 
      // so we can send silent data payloads or background syncs!
      // return null;
    }

    try {
      // Gets the FCM (Android) or APNs (iOS) push token. 
      // You must use getDevicePushTokenAsync() if you intend to send via Firebase Cloud Messaging console directly.
      const pushTokenObject = await Notifications.getDevicePushTokenAsync();
      deviceToken = pushTokenObject.data;
      console.log('Native Push Token:', deviceToken);

      const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
      if (projectId) {
         const expoTokenObject = await Notifications.getExpoPushTokenAsync({ projectId });
         expoToken = expoTokenObject.data;
         console.log('Expo Push Token:', expoToken);
      }
    } catch (e) {
      console.log('Error getting push token:', e);
      Alert.alert('Push Token Error', String(e));
    }
  } else {
    console.log('Must use physical device for Push Notifications');
  }

  return { deviceToken, expoToken };
}

export function usePushNotifications() {
  const { user } = useAuth();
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

    // Listener for user tapping on the notification
    responseListener.current = Notifications.addNotificationResponseReceivedListener(response => {
      console.log('User interacted with notification:', response);
    });

    return () => {
      if (notificationListener.current) {
        notificationListener.current.remove();
      }
      if (responseListener.current) {
        responseListener.current.remove();
      }
    };
  }, [user]);
}
