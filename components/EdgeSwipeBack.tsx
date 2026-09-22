import React, { useRef } from 'react';
import { PanResponder, Platform, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

export function EdgeSwipeBack({ children }: { children: React.ReactNode }) {
  const navigation = useNavigation<any>();

  const handleBack = () => {
    if (navigation?.canGoBack && navigation.canGoBack()) {
      navigation.goBack();
    } else if (navigation?.navigate) {
      navigation.navigate('Tabs');
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (evt, gestureState) => {
        // Capture horizontal swipes from the left edge on iOS
        return (
          Platform.OS === 'ios' &&
          evt.nativeEvent.pageX < 40 &&
          gestureState.dx > 15 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5
        );
      },
      onPanResponderRelease: (evt, gestureState) => {
        if (gestureState.dx > 50) {
          handleBack();
        }
      },
    })
  ).current;

  return (
    <View style={{ flex: 1 }} {...panResponder.panHandlers}>
      {children}
    </View>
  );
}

