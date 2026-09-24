import React from 'react';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider } from './contexts/AppContext';
import { AuthProvider } from './contexts/AuthContext';
import { LogBox } from 'react-native';

LogBox.ignoreLogs([
  "WebChannelConnection RPC 'Listen' stream",
  '@firebase/firestore',
  'Cannot connect to Metro',
  'This method is deprecated',
  'React Native Firebase namespaced API',
  'FCM setBackgroundMessageHandler',
  'databaseURL',
  'FirebaseOptions',
]);

import { ErrorBoundary } from './components/ErrorBoundary';
import RootNavigator from './navigation/RootNavigator';
import ShareIntentModal from './components/ShareIntentModal';
import { initSingular, setSingularLinkHandler } from './services/singular';

export const navigationRef = createNavigationContainerRef<any>();

const linking = {
  prefixes: [
    'com.googleusercontent.apps.848376794933-mi9qaheeafnn35c1rcb8dbl91fatcha1://',
    'prepassist://',
    'https://prepassist.in',
  ],
  filter: (url: string) => {
    // Ignore internal app-group share activation links so React Navigation doesn't reset to Index
    if (url.includes('prepassist://share') || url.includes('//share')) {
      return false;
    }
    return true;
  },
  config: {
    screens: {
      RawNotes: 'raw-notes',
      CloudVault: 'cloud-vault',
      EvaluateMains: 'evaluate-mains',
      Articles: 'articles',
      Notes: 'notes',
      PdfQuiz: 'pdf-quiz',
      Xray: 'xray',
    },
  },
};

export default function App() {
  React.useEffect(() => {
    // Initialize Singular SDK on app startup
    initSingular(undefined, (params) => {
      if (params && params.deeplink) {
        console.log('[App] Handling Singular Deep Link:', params.deeplink);
        const url = params.deeplink;
        if (url.includes('raw-notes')) {
          navigationRef.isReady() && navigationRef.navigate('RawNotes');
        } else if (url.includes('cloud-vault')) {
          navigationRef.isReady() && navigationRef.navigate('CloudVault');
        } else if (url.includes('evaluate-mains')) {
          navigationRef.isReady() && navigationRef.navigate('EvaluateMains');
        } else if (url.includes('articles')) {
          navigationRef.isReady() && navigationRef.navigate('Articles');
        } else if (url.includes('notes')) {
          navigationRef.isReady() && navigationRef.navigate('Notes');
        } else if (url.includes('pdf-quiz')) {
          navigationRef.isReady() && navigationRef.navigate('PdfQuiz');
        } else if (url.includes('xray')) {
          navigationRef.isReady() && navigationRef.navigate('Xray');
        }
      }
    });
  }, []);

  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <ErrorBoundary>
        <AuthProvider>
          <AppProvider>
            <NavigationContainer ref={navigationRef} linking={linking}>
              <RootNavigator />
            </NavigationContainer>
            <ShareIntentModal navigationRef={navigationRef} />
          </AppProvider>
        </AuthProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
