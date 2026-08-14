import React, { useState, useEffect } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Platform } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import ProfileCompletionModal from '../components/ProfileCompletionModal';

import MainTabs from './MainTabs';

// Import all screens
import IndexScreen from '../screens/index';
import LoginScreen from '../screens/login';
import OnboardingScreen from '../screens/onboarding';
import VerifyEmailScreen from '../screens/verify-email';
import AccountScreen from '../screens/account';
import AiMentorScreen from '../screens/ai-mentor';
import AiPrelimsScreen from '../screens/ai-prelims';
import ArticlesScreen from '../screens/articles';
import CalendarScreen from '../screens/calendar';
import CloudVaultScreen from '../screens/cloud-vault';
import CreditLedgerScreen from '../screens/credit-ledger';
import CurrentAffairsScreen from '../screens/current-affairs';
import CoursesScreen from '../screens/courses';
import EvaluateMainsScreen from '../screens/evaluate-mains';
import MainsBankScreen from '../screens/mains-bank';
import MindmapsScreen from '../screens/mindmaps';
import NotesScreen from '../screens/notes';
import PaymentSuccessScreen from '../screens/payment-success';
import PaymentsScreen from '../screens/payments';
import PdfQuizScreen from '../screens/pdf-quiz';
import PricingScreen from '../screens/pricing';
import PrivacyPolicyScreen from '../screens/privacy-policy';
import ProfileScreen from '../screens/profile';
import ProgressScreen from '../screens/progress';
import QuestionBankScreen from '../screens/question-bank';
import QuizSessionScreen from '../screens/quiz-session';
import RagNotesScreen from '../screens/rag-notes';
import RawNotesScreen from '../screens/raw-notes';
import SettingsScreen from '../screens/settings';
import TelemetryScreen from '../screens/telemetry';
import TermsAndConditionsScreen from '../screens/terms-and-conditions';
import TransmissionsScreen from '../screens/transmissions';
import UpgradeScreen from '../screens/upgrade';
import VersionScreen from '../screens/version';
import WeakAreasScreen from '../screens/weak-areas';
import XrayScreen from '../screens/xray';
import VaultChatSessionScreen from '../screens/vault-chat-session';
import MainsResultDetailScreen from '../screens/mains-result-detail';
import { usePushNotifications } from '../hooks/usePushNotifications';

const screensMap: Record<string, any> = {
  IndexScreen, LoginScreen, OnboardingScreen, VerifyEmailScreen, AccountScreen,
  AiMentorScreen, AiPrelimsScreen, ArticlesScreen, CalendarScreen, CloudVaultScreen, CreditLedgerScreen,
  CurrentAffairsScreen, CoursesScreen, EvaluateMainsScreen, MainsBankScreen, MindmapsScreen, NotesScreen,
  PaymentSuccessScreen, PaymentsScreen, PdfQuizScreen, PricingScreen, PrivacyPolicyScreen,
  ProfileScreen, ProgressScreen, QuestionBankScreen, QuizSessionScreen, RagNotesScreen,
  RawNotesScreen, SettingsScreen, TelemetryScreen, TermsAndConditionsScreen, TransmissionsScreen,
  UpgradeScreen, VersionScreen, WeakAreasScreen, XrayScreen, VaultChatSessionScreen, MainsResultDetailScreen, MainTabs
};

const Stack = createNativeStackNavigator();

export default function RootNavigator() {
  const auth = useAuth();
  usePushNotifications();
  const { user, profile, loading } = useAuth();
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    let timeout: NodeJS.Timeout;
    if (loading) {
      setShowModal(false);
      return;
    }
    if (user && profile) {
      if (!profile.phoneNumber || profile.phoneNumber.length < 10 || !profile.fullName) {
        timeout = setTimeout(() => setShowModal(true), 1500);
      } else {
        setShowModal(false);
      }
    } else {
      setShowModal(false);
    }
    return () => clearTimeout(timeout);
  }, [user, profile, loading]);

  return (
    <>
      <Stack.Navigator initialRouteName="Index" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Index" component={IndexScreen} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Onboarding" component={OnboardingScreen} />
      <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
      
      {/* Tabs */}
      <Stack.Screen name="Tabs" component={MainTabs} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      
      {/* Other Screens - gestureEnabled: false prevents accidental swipe-back on scroll screens */}
      <Stack.Screen name="Account" component={AccountScreen} />
      <Stack.Screen name="AiMentor" component={AiMentorScreen} />
      <Stack.Screen name="AiPrelims" component={AiPrelimsScreen} />
      <Stack.Screen name="Articles" component={ArticlesScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="Calendar" component={CalendarScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="CloudVault" component={CloudVaultScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="CreditLedger" component={CreditLedgerScreen} />
      <Stack.Screen name="CurrentAffairs" component={CurrentAffairsScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="Courses" component={CoursesScreen} />
      <Stack.Screen name="EvaluateMains" component={EvaluateMainsScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="MainsBank" component={MainsBankScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="Mindmaps" component={MindmapsScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="Notes" component={NotesScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="PaymentSuccess" component={PaymentSuccessScreen} />
      <Stack.Screen name="Payments" component={PaymentsScreen} />
      <Stack.Screen name="PdfQuiz" component={PdfQuizScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="Pricing" component={PricingScreen} />
      <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
      <Stack.Screen name="Profile" component={ProfileScreen} />
      <Stack.Screen name="Progress" component={ProgressScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="QuestionBank" component={QuestionBankScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="QuizSession" component={QuizSessionScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="RagNotes" component={RagNotesScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="RawNotes" component={RawNotesScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen name="Telemetry" component={TelemetryScreen} />
      <Stack.Screen name="TermsAndConditions" component={TermsAndConditionsScreen} />
      <Stack.Screen name="Transmissions" component={TransmissionsScreen} />
      <Stack.Screen name="Upgrade" component={UpgradeScreen} />
      <Stack.Screen name="Version" component={VersionScreen} />
      <Stack.Screen name="WeakAreas" component={WeakAreasScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="Xray" component={XrayScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="VaultChatSession" component={VaultChatSessionScreen} options={{ gestureEnabled: Platform.OS === 'ios' ? false : true }} />
      <Stack.Screen name="MainsResultDetail" component={MainsResultDetailScreen} />
    </Stack.Navigator>
    <ProfileCompletionModal visible={showModal} onComplete={() => setShowModal(false)} />
    </>
  );
}
