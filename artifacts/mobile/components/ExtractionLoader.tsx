import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import CircularProgress from './CircularProgress';

interface ExtractionLoaderProps {
  statusText?: string;
  progress?: number;
  color?: string;
  size?: number;
}

export default function ExtractionLoader({
  statusText = "Extracting...",
  progress = 0,
  color = "#FFFFFF",
  size = 40
}: ExtractionLoaderProps) {


  return (
    <View style={styles.container}>
      <View style={styles.circleContainer}>
        <CircularProgress progress={progress} size={size} color={color} />
        <View style={styles.percentageContainer}>
          <Text style={[styles.percentageText, { color }]}>
            {Math.round(progress)}%
          </Text>
        </View>
      </View>
      {statusText ? (
        <Text style={[styles.statusText, { color }]} numberOfLines={2}>
          {statusText}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 8,
  },
  circleContainer: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  percentageContainer: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    height: '100%',
  },
  percentageText: {
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  statusText: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
});
