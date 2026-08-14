import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useColors } from '@/hooks/useColors';
import Feather from 'react-native-vector-icons/Feather';
import { Platform } from 'react-native';

// Import tab screens
import TabHomeScreen from '../screens/(tabs)/index';
import TabAdvanceScreen from '../screens/(tabs)/advance';
import TabUnlimitedScreen from '../screens/(tabs)/unlimited';
import CurrentAffairsScreen from '../screens/current-affairs';
import TabMoreScreen from '../screens/(tabs)/more';

const Tab = createBottomTabNavigator();

export default function MainTabs() {
  const colors = useColors();

  return (
    <Tab.Navigator
      initialRouteName="Home"
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          paddingBottom: Platform.OS === 'ios' ? 20 : 10,
          paddingTop: 10,
          height: Platform.OS === 'ios' ? 85 : 65,
          elevation: 0,
          shadowOpacity: 0,
        },
        tabBarLabelStyle: {
          fontFamily: 'Outfit-Medium',
          fontSize: 11,
          marginTop: 2,
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={TabHomeScreen}
        options={{
          tabBarIcon: ({ color, size }) => (
            <Feather name="home" size={24} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Prelims"
        component={TabUnlimitedScreen}
        options={{
          tabBarIcon: ({ color, size }) => (
            <Feather name="book-open" size={24} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Menu"
        component={TabAdvanceScreen}
        options={{
          tabBarIcon: ({ color, size }) => (
            <Feather name="grid" size={24} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="CurrentAffairs"
        component={CurrentAffairsScreen}
        options={{
          tabBarLabel: "Current Affairs",
          tabBarIcon: ({ color, size }) => (
            <Feather name="globe" size={24} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="More"
        component={TabMoreScreen}
        options={{
          tabBarIcon: ({ color, size }) => (
            <Feather name="more-horizontal" size={24} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}
