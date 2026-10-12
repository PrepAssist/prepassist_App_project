import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useColors } from '@/hooks/useColors';
import Ionicons from 'react-native-vector-icons/Ionicons';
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
          paddingBottom: Platform.OS === 'ios' ? 26 : 10,
          paddingTop: 10,
          height: Platform.OS === 'ios' ? 86 : 64,
          elevation: 6,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -3 },
          shadowOpacity: 0.05,
          shadowRadius: 10,
        },
        tabBarLabelStyle: {
          fontFamily: Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif-medium', default: 'System' }),
          fontSize: 10.5,
          fontWeight: '600',
          letterSpacing: -0.2,
          marginTop: 3,
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={TabHomeScreen}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={23} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Prelims"
        component={TabUnlimitedScreen}
        options={{
          tabBarLabel: 'Prelims',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'book' : 'book-outline'} size={23} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Menu"
        component={TabAdvanceScreen}
        options={{
          tabBarLabel: 'Menu',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'grid' : 'grid-outline'} size={23} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="CurrentAffairs"
        component={CurrentAffairsScreen}
        options={{
          tabBarLabel: 'Affairs',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'newspaper' : 'newspaper-outline'} size={23} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="More"
        component={TabMoreScreen}
        options={{
          tabBarLabel: 'More',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'ellipsis-horizontal' : 'ellipsis-horizontal-outline'} size={23} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}
