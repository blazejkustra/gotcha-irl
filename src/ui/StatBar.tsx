import { StyleSheet, View } from 'react-native';
import { colors, palette, space } from '@/theme/tokens';
import { T } from './T';

const SEGMENTS = 10;

interface Props {
  readonly label: string;
  readonly value: number;
  readonly tint: string;
}

export function StatBar({ label, value, tint }: Props) {
  const filled = Math.round((Math.max(0, Math.min(100, value)) / 100) * SEGMENTS);
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value} out of 100`}>
      <T variant="small" color={colors.textMuted} style={styles.label}>
        {label}
      </T>
      <View style={styles.track}>
        {Array.from({ length: SEGMENTS }, (_, index) => (
          <View key={index} style={[styles.segment, { backgroundColor: index < filled ? tint : palette.night }]} />
        ))}
      </View>
      <T variant="bodyStrong" style={styles.value}>
        {value}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  label: { minWidth: 92 },
  track: { flex: 1, flexDirection: 'row', gap: 2, height: 12 },
  segment: { flex: 1 },
  value: { minWidth: 34, textAlign: 'right' },
});
