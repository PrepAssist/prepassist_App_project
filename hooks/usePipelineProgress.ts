import { useState, useEffect, useRef, useCallback } from "react";

/**
 * Calculates continuous, sequence-wise progress based on elapsed seconds.
 * Increases smoothly without ever stalling or freezing on a single percentage.
 */
export function calculateContinuousProgress(elapsedSeconds: number): number {
  if (elapsedSeconds <= 0) return 0;
  if (elapsedSeconds <= 5) {
    // 0 -> 20% in first 5s (responsive initial start)
    return Math.min(20, elapsedSeconds * 4.0);
  }
  if (elapsedSeconds <= 18) {
    // 20% -> 46% from 5s to 18s (~2% / sec)
    return Math.min(46, 20 + (elapsedSeconds - 5) * 2.0);
  }
  if (elapsedSeconds <= 40) {
    // 46% -> 68% from 18s to 40s (~1% / sec)
    return Math.min(68, 46 + (elapsedSeconds - 18) * 1.0);
  }
  if (elapsedSeconds <= 75) {
    // 68% -> 84% from 40s to 75s (~0.45% / sec)
    return Math.min(84, 68 + (elapsedSeconds - 40) * 0.45);
  }
  if (elapsedSeconds <= 130) {
    // 84% -> 94% from 75s to 130s (~0.18% / sec)
    return Math.min(94, 84 + (elapsedSeconds - 75) * 0.18);
  }
  // Beyond 130s: Smoothly creeps towards 98.5% so it constantly increments without freezing
  const extra = elapsedSeconds - 130;
  return Math.min(98.5, 94 + (1 - Math.exp(-extra / 45)) * 4.5);
}

interface UsePipelineProgressOptions {
  active: boolean;
  onFinished?: () => void;
}

export function usePipelineProgress({ active, onFinished }: UsePipelineProgressOptions) {
  const [progress, setProgress] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isCompleting, setIsCompleting] = useState(false);
  const intervalRef = useRef<any>(null);
  const startTimeRef = useRef<number | null>(null);

  useEffect(() => {
    if (active) {
      setProgress(0);
      setElapsedSeconds(0);
      setIsCompleting(false);
      startTimeRef.current = Date.now();

      intervalRef.current = setInterval(() => {
        if (!startTimeRef.current) return;
        const now = Date.now();
        const elapsedSec = (now - startTimeRef.current) / 1000;
        setElapsedSeconds(Math.floor(elapsedSec));
        const nextProgress = calculateContinuousProgress(elapsedSec);
        setProgress(nextProgress);
      }, 350);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setProgress(0);
      setElapsedSeconds(0);
      setIsCompleting(false);
      startTimeRef.current = null;
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [active]);

  const triggerSuccess = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsCompleting(true);
    setProgress(100);
    if (onFinished) {
      setTimeout(onFinished, 200);
    }
  }, [onFinished]);

  return {
    progress,
    elapsedSeconds,
    isCompleting,
    triggerSuccess,
  };
}
