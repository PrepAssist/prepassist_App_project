/**
 * @format
 */

/* global globalThis */
// Silence RNFBMessaging v22+ modular deprecation warnings
globalThis.RNFB_SILENCE_MODULAR_DEPRECATION_WARNINGS = true;

import 'react-native-url-polyfill/auto';
import { AppRegistry, Platform, LogBox } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

// Static imports for native modules to avoid Bridgeless Mode dynamic require deadlocks
import firebase from '@react-native-firebase/app';
import messaging from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, EventType } from '@notifee/react-native';



LogBox.ignoreLogs(['Excessive number of pending callbacks']);

const _origWarn = console.warn;
console.warn = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('Excessive number of pending callbacks')) {
    return;
  }
  _origWarn(...args);
};

// Register background handlers at the top-level of index.js for closed-app push notifications
if (Platform.OS !== 'web') {
  try {
    messaging().setBackgroundMessageHandler(async remoteMessage => {
      console.log('FCM Background message received in index.js:', remoteMessage);

      if (remoteMessage && remoteMessage.data && remoteMessage.data.title) {
        try {
          const channelId = await notifee.createChannel({
            id: 'prepassist_v4',
            name: 'PrepAssist Notifications',
            importance: AndroidImportance.HIGH,
            vibration: true,
          });

          await notifee.displayNotification({
            title: remoteMessage.notification?.title || remoteMessage.data?.title || 'PrepAssist Update',
            body: remoteMessage.notification?.body || remoteMessage.data?.body || '',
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
        } catch (err) {
          console.log('Notifee background display notification error:', err);
        }
      }
    });
  } catch (bgErr) {
    console.log('Background message handler registration error:', bgErr);
  }

  if (Platform.OS === 'android') {
    try {
      notifee.onBackgroundEvent(async ({ type, detail }) => {
        if (type === EventType.PRESS) {
          console.log('User tapped notification while app was closed:', detail?.notification);
        }
      });
    } catch (e) {
      console.log('Notifee onBackgroundEvent registration error:', e);
    }
  }
}

AppRegistry.registerComponent(appName, () => App);
