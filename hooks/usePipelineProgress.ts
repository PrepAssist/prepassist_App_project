import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Calculates continuous, sequence-wise progress based on elapsed seconds.
 * Increases smoothly and responsively across the full duration of AI/OCR document
 * analysis without ever stalling, freezing, or prematurely clustering near 95%.
 *
 * Pacing targets:
 *  - 0s - 2.5s: 0% -> 12% (responsive quick start on ingest)
 *  - 2.5s - 15s: 12% -> 28% (~1.28%/s: OCR & layout parsing)
 *  - 15s - 35s: 28% -> 52% (~1.20%/s: Entity & concept extraction)
 *  - 35s - 65s: 52% -> 74% (~0.73%/s: Syllabus & knowledge graph mapping)
 *  - 65s - 95s: 74% -> 88% (~0.47%/s: Multi-criteria matrix synthesis)
 *  - 95s - 130s: 88% -> 94% (~0.17%/s: Verification & formatting)
 *  - 130s - 180s: 94% -> 97% (~0.06%/s: Deep payload finalization)
 *  - 180s+: asymptotic approach to 98.8% with continuous micro-ticks
 */
export function calculateContinuousProgress(elapsedSeconds: number): number {
  if (elapsedSeconds <= 0) {return 0;}
  if (elapsedSeconds <= 2.5) {
    return (elapsedSeconds / 2.5) * 12;
  }
  if (elapsedSeconds <= 15) {
    return 12 + ((elapsedSeconds - 2.5) / 12.5) * 16;
  }
  if (elapsedSeconds <= 35) {
    return 28 + ((elapsedSeconds - 15) / 20) * 24;
  }
  if (elapsedSeconds <= 65) {
    return 52 + ((elapsedSeconds - 35) / 30) * 22;
  }
  if (elapsedSeconds <= 95) {
    return 74 + ((elapsedSeconds - 65) / 30) * 14;
  }
  if (elapsedSeconds <= 130) {
    return 88 + ((elapsedSeconds - 95) / 35) * 6;
  }
  if (elapsedSeconds <= 180) {
    return 94 + ((elapsedSeconds - 130) / 50) * 3;
  }
  const extra = elapsedSeconds - 180;
  return Math.min(98.8, 97 + (1 - Math.exp(-extra / 60)) * 1.8);
}

interface UsePipelineProgressOptions {
  active: boolean;
  externalProgress?: number;
  onFinished?: () => void;
}

export function usePipelineProgress({ active, externalProgress, onFinished }: UsePipelineProgressOptions) {
  const [progress, setProgress] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isCompleting, setIsCompleting] = useState(false);
  const intervalRef = useRef<any>(null);
  const startTimeRef = useRef<number | null>(null);
  const maxReachedProgressRef = useRef<number>(0);

  useEffect(() => {
    if (active) {
      setProgress(0);
      setElapsedSeconds(0);
      setIsCompleting(false);
      maxReachedProgressRef.current = 0;
      startTimeRef.current = Date.now();

      intervalRef.current = setInterval(() => {
        if (!startTimeRef.current) {return;}
        const now = Date.now();
        const elapsedSec = (now - startTimeRef.current) / 1000;
        setElapsedSeconds(Math.floor(elapsedSec));
        const computed = calculateContinuousProgress(elapsedSec);
        const blended = Math.max(computed, maxReachedProgressRef.current);
        maxReachedProgressRef.current = blended;
        setProgress(blended);
      }, 200);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setProgress(0);
      setElapsedSeconds(0);
      setIsCompleting(false);
      maxReachedProgressRef.current = 0;
      startTimeRef.current = null;
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [active]);

  // If external Firestore progress arrives, blend it forward smoothly
  useEffect(() => {
    if (typeof externalProgress === 'number' && externalProgress > 0 && active) {
      if (externalProgress > maxReachedProgressRef.current) {
        maxReachedProgressRef.current = Math.min(99, externalProgress);
        setProgress(maxReachedProgressRef.current);
      }
    }
  }, [externalProgress, active]);

  const triggerSuccess = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsCompleting(true);
    maxReachedProgressRef.current = 100;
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
