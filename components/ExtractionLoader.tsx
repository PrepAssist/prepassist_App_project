import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import CircularProgress from './CircularProgress';

interface ExtractionLoaderProps {
  statusText?: string;
  progress?: number;
  color?: string;
  size?: number;
}

function sanitizeStatusText(raw: string): string {
  if (!raw) {return 'Extracting document content...';}
  const lower = raw.toLowerCase();

  if (lower.includes('server cache') || lower.includes('cache hit') || lower.includes('cache instantly')) {
    return 'Notes ready!';
  }
  if (lower.includes('mammoth') || lower.includes('pymupdf') || lower.includes('ocr pipeline') || lower.includes('extracting raw text')) {
    return 'Reading document content...';
  }
  if (lower.includes('cloud vault')) {
    return 'Saving notes...';
  }
  if (lower.includes('ai engine') || lower.includes('partitioning')) {
    return 'Structuring study notes...';
  }
  if (lower.includes('extraction complete') || lower.includes('loaded formatted notes')) {
    return 'Notes ready!';
  }
  return raw;
}

export default function ExtractionLoader({
  statusText = 'Extracting...',
  progress = 0,
  color = '#FFFFFF',
  size = 40,
}: ExtractionLoaderProps) {
  const cleanText = sanitizeStatusText(statusText);
  const showPercentInside = size >= 36;
  const isDone = progress >= 100 || cleanText.includes('ready') || cleanText.includes('complete') || cleanText.endsWith('!');
  const displayStatusText = !showPercentInside && progress > 0 && !isDone
    ? `${cleanText} (${Math.round(progress)}%)`
    : cleanText;

  return (
    <View style={styles.container}>
      <View style={[styles.circleContainer, { width: size, height: size }]}>
        <CircularProgress progress={progress} size={size} color={color} />
        {showPercentInside && (
          <View style={styles.percentageContainer}>
            <Text style={[styles.percentageText, { color, fontSize: Math.max(8, size * 0.22) }]} numberOfLines={1}>
              {Math.round(progress)}%
            </Text>
          </View>
        )}
      </View>
      {displayStatusText ? (
        <Text style={[styles.statusText, { color }]} numberOfLines={2}>
          {displayStatusText}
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
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  percentageText: {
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
