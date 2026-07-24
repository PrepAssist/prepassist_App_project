/**
 * @format
 */

// Silence RNFBMessaging v22+ modular deprecation warnings
globalThis.RNFB_SILENCE_MODULAR_DEPRECATION_WARNINGS = true;

import 'react-native-url-polyfill/auto';
import { AppRegistry, Platform, LogBox } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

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
    const firebase = require('@react-native-firebase/app').default;
    const messaging = require('@react-native-firebase/messaging').default;
    
    // Only register background handler if default Firebase app is initialized
    if (firebase && firebase.apps && firebase.apps.length > 0) {
      messaging().setBackgroundMessageHandler(async remoteMessage => {
        console.log('FCM Background message received in index.js:', remoteMessage);
        
        // If data-only notification payload is sent in background, trigger local banner via Notifee
        if (remoteMessage && remoteMessage.data && remoteMessage.data.title) {
          try {
            const notifee = require('@notifee/react-native').default;
            const AndroidImportance = require('@notifee/react-native').AndroidImportance;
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
              data: remoteMessage.data,
            });
          } catch (err) {
            console.log('Notifee background display notification error:', err);
          }
        }
      });
    }
  } catch (e) {
    // Gracefully ignore background handler registration when Firebase app is not ready
  }

  try {
    const notifee = require('@notifee/react-native').default;
    const EventType = require('@notifee/react-native').EventType;
    notifee.onBackgroundEvent(async ({ type, detail }) => {
      if (type === EventType.PRESS) {
        console.log('User tapped notification while app was closed:', detail?.notification);
      }
    });
  } catch (e) {
    // Gracefully ignore Notifee init error
  }
}

AppRegistry.registerComponent(appName, () => App);
