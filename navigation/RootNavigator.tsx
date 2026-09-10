import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Platform } from 'react-native';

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
import UpgradeScreen from '../screens/upgrade';
import VersionScreen from '../screens/version';
import WeakAreasScreen from '../screens/weak-areas';
import XrayScreen from '../screens/xray';
import VaultChatSessionScreen from '../screens/vault-chat-session';
import MainsResultDetailScreen from '../screens/mains-result-detail';
import ReelsFeedScreen from '../screens/reels-feed';
import SearchReelsScreen from '../screens/search-reels';
import SyllabusScreen from '../screens/syllabus';
import { usePushNotifications } from '../hooks/usePushNotifications';

const screensMap: Record<string, any> = {
  IndexScreen, LoginScreen, OnboardingScreen, VerifyEmailScreen, AccountScreen,
  AiMentorScreen, AiPrelimsScreen, ArticlesScreen, CalendarScreen, CloudVaultScreen, CreditLedgerScreen,
  CurrentAffairsScreen, CoursesScreen, EvaluateMainsScreen, MainsBankScreen, MindmapsScreen, NotesScreen,
  PaymentSuccessScreen, PaymentsScreen, PdfQuizScreen, PricingScreen, PrivacyPolicyScreen,
  ProfileScreen, ProgressScreen, QuestionBankScreen, QuizSessionScreen, RagNotesScreen,
  RawNotesScreen, SettingsScreen, TelemetryScreen, TermsAndConditionsScreen,
  UpgradeScreen, VersionScreen, WeakAreasScreen, XrayScreen, VaultChatSessionScreen, MainsResultDetailScreen, MainTabs, ReelsFeedScreen, SearchReelsScreen, SyllabusScreen
};

const Stack = createNativeStackNavigator();

export default function RootNavigator() {
  usePushNotifications();

  return (
    <Stack.Navigator
      initialRouteName="Index"
      screenOptions={{
        headerShown: false,
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
        animation: "slide_from_right",
      }}
    >
      <Stack.Screen name="Index" component={IndexScreen} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Onboarding" component={OnboardingScreen} />
      <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
      
      {/* Tabs */}
      <Stack.Screen name="Tabs" component={MainTabs} />
      
      {/* Other Screens */}
      <Stack.Screen name="Account" component={AccountScreen} />
      <Stack.Screen name="AiMentor" component={AiMentorScreen} />
      <Stack.Screen name="AiPrelims" component={AiPrelimsScreen} />
      <Stack.Screen name="Articles" component={ArticlesScreen} />
      <Stack.Screen name="Calendar" component={CalendarScreen} />
      <Stack.Screen name="CloudVault" component={CloudVaultScreen} />
      <Stack.Screen name="CreditLedger" component={CreditLedgerScreen} />
      <Stack.Screen name="CurrentAffairs" component={CurrentAffairsScreen} />
      <Stack.Screen name="Courses" component={CoursesScreen} />
      <Stack.Screen name="EvaluateMains" component={EvaluateMainsScreen} />
      <Stack.Screen name="MainsBank" component={MainsBankScreen} />
      <Stack.Screen name="Mindmaps" component={MindmapsScreen} />
      <Stack.Screen name="Notes" component={NotesScreen} />
      <Stack.Screen name="PaymentSuccess" component={PaymentSuccessScreen} />
      <Stack.Screen name="Payments" component={PaymentsScreen} />
      <Stack.Screen name="PdfQuiz" component={PdfQuizScreen} />
      <Stack.Screen name="Pricing" component={PricingScreen} />
      <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
      <Stack.Screen name="Profile" component={ProfileScreen} />
      <Stack.Screen name="Progress" component={ProgressScreen} />
      <Stack.Screen name="QuestionBank" component={QuestionBankScreen} />
      <Stack.Screen name="QuizSession" component={QuizSessionScreen} />
      <Stack.Screen name="RagNotes" component={RagNotesScreen} />
      <Stack.Screen name="RawNotes" component={RawNotesScreen} />
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen name="Telemetry" component={TelemetryScreen} />
      <Stack.Screen name="TermsAndConditions" component={TermsAndConditionsScreen} />
      <Stack.Screen name="Upgrade" component={UpgradeScreen} />
      <Stack.Screen name="Version" component={VersionScreen} />
      <Stack.Screen name="WeakAreas" component={WeakAreasScreen} />
      <Stack.Screen
        name="Xray"
        component={XrayScreen}
        options={{
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
          gestureDirection: "horizontal",
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen name="VaultChatSession" component={VaultChatSessionScreen} />
      <Stack.Screen name="MainsResultDetail" component={MainsResultDetailScreen} />
      <Stack.Screen name="ReelsFeed" component={ReelsFeedScreen} />
      <Stack.Screen name="SearchReels" component={SearchReelsScreen} />
      <Stack.Screen name="Syllabus" component={SyllabusScreen} />
    </Stack.Navigator>
  );
}
