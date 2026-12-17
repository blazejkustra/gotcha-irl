import { StyleSheet, View } from 'react-native';
import { palette } from '@/theme/tokens';

interface Props {
  readonly size: number;
  readonly covered: readonly boolean[];
  readonly activeIndex?: number;
}

const DOT = 10;

export function ScanRing({ size, covered, activeIndex = -1 }: Props) {
  const radius = size / 2 - DOT;
  const count = covered.length;
  const done = covered.filter(Boolean).length;
  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Scan coverage"
      accessibilityValue={{ min: 0, max: count, now: done, text: `${Math.round((done / count) * 100)} percent around` }}
    >
      {covered.map((isCovered, index) => {
        const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
        const left = size / 2 + Math.cos(angle) * radius - DOT / 2;
        const top = size / 2 + Math.sin(angle) * radius - DOT / 2;
        const color = index === activeIndex ? palette.amber : isCovered ? palette.mint : 'rgba(241, 233, 210, 0.25)';
        return <View key={index} style={[styles.dot, { left, top, backgroundColor: color }]} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { position: 'absolute', width: DOT, height: DOT },
});
