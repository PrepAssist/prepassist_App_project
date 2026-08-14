import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider } from './contexts/AppContext';
import { AuthProvider } from './contexts/AuthContext';
import { LogBox } from 'react-native';

LogBox.ignoreLogs([
  "WebChannelConnection RPC 'Listen' stream",
  "@firebase/firestore",
  "Cannot connect to Metro",
  "This method is deprecated",
  "React Native Firebase namespaced API",
  "FCM setBackgroundMessageHandler",
  "databaseURL",
  "FirebaseOptions",
]);

import { ErrorBoundary } from './components/ErrorBoundary';
import RootNavigator from './navigation/RootNavigator';

export default function App() {
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <ErrorBoundary>
        <AuthProvider>
          <AppProvider>
            <NavigationContainer>
              <RootNavigator />
            </NavigationContainer>
          </AppProvider>
        </AuthProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
