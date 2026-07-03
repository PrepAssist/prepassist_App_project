import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import CircularProgress from './CircularProgress';

interface ExtractionLoaderProps {
  statusText?: string;
  color?: string;
  size?: number;
}

export default function ExtractionLoader({
  statusText = "Extracting...",
  color = "#FFFFFF",
  size = 40
}: ExtractionLoaderProps) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    // Fake progress animation
    const interval = setInterval(() => {
      setProgress((prev) => {
        // Fast up to 60%, slow to 85%, then very slow to 95%
        if (prev < 60) return prev + Math.random() * 8;
        if (prev < 85) return prev + Math.random() * 3;
        if (prev < 95) return prev + Math.random() * 1;
        return 95; // Wait at 95% for the actual response
      });
    }, 500);

    return () => clearInterval(interval);
  }, []);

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
