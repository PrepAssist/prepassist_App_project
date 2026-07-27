import React, { useEffect, useRef } from "react";
import { PanResponder, Platform, View } from "react-native";
import { useNavigation } from "@react-navigation/native";

export function EdgeSwipeBack({ children }: { children: React.ReactNode }) {
  const navigation = useNavigation<any>();
  const pathname: any = undefined;
  const historyRef = useRef<string[]>([]);

  useEffect(() => {
    if (pathname && typeof pathname === "string" && !pathname.includes("login")) {
      // Don't add consecutive duplicate paths
      if (historyRef.current[historyRef.current.length - 1] !== pathname) {
        historyRef.current.push(pathname);
        if (historyRef.current.length > 20) {
          historyRef.current.shift();
        }
      }
    }
  }, [pathname]);

  const handleBack = () => {
    if (historyRef.current.length > 1) {
      historyRef.current.pop(); // remove current page
      const prev = historyRef.current.pop(); // remove prev page so it gets re-added properly by useEffect
      if (prev) {
        navigation.navigate(prev as any);
        return;
      }
    } else if (pathname !== "/") {
      navigation.navigate("Index");
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (evt, gestureState) => {
        // Capture horizontal swipes from the left edge
        return (
          Platform.OS === "ios" &&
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
