import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { palette } from '@/theme/tokens';

const ORDER = [0, 1, 2, 5, 8, 7, 6, 3];
const CELL = 14;

export function PixelSpinner({ running }: { readonly running: boolean }) {
  const reduceMotion = useReducedMotion();
  const [tick, setTick] = useState(0);
  const animate = running && !reduceMotion;

  useEffect(() => {
    if (!animate) return;
    const timer = setInterval(() => setTick((value) => (value + 1) % ORDER.length), 110);
    return () => clearInterval(timer);
  }, [animate]);

  const lit = new Set(animate ? [ORDER[tick], ORDER[(tick + ORDER.length - 1) % ORDER.length]] : [4]);
  return (
    <View style={styles.grid} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: 9 }, (_, index) => (
        <View
          key={index}
          style={[styles.cell, { backgroundColor: lit.has(index) ? palette.mint : index === 4 ? palette.night : palette.slate }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { width: CELL * 3 + 4, flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  cell: { width: CELL, height: CELL },
});
