import { useEffect, useRef, useState } from 'react';
import { DeviceMotion } from 'expo-sensors';
import { advanceCoverage, emptyCoverage, type Coverage } from './coverage';

const UPDATE_MS = 100;

export function useOrbitCoverage(active: boolean): Coverage {
  const [coverage, setCoverage] = useState<Coverage>(emptyCoverage);
  const lastTimestamp = useRef<number | null>(null);

  useEffect(() => {
    if (!active) return;
    lastTimestamp.current = null;
    DeviceMotion.setUpdateInterval(UPDATE_MS);
    const subscription = DeviceMotion.addListener((sample) => {
      const rate = sample.rotationRate;
      const gravity = sample.accelerationIncludingGravity;
      if (!rate || !gravity) return;
      const timestamp = rate.timestamp;
      const previous = lastTimestamp.current;
      lastTimestamp.current = timestamp;
      if (previous === null) {
        setCoverage(emptyCoverage());
        return;
      }
      const dt = Math.min(0.5, Math.max(0, timestamp - previous));
      setCoverage((current) => advanceCoverage(current, rate, gravity, dt));
    });
    return () => subscription.remove();
  }, [active]);

  return coverage;
}
