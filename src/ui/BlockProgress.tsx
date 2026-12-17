import { StyleSheet, View } from 'react-native';
import { border, colors, palette } from '@/theme/tokens';

const BLOCKS = 20;

export function BlockProgress({ value, label }: { readonly value: number; readonly label: string }) {
  const clamped = Math.max(0, Math.min(1, value));
  const filled = Math.round(clamped * BLOCKS);
  return (
    <View
      style={styles.track}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
    >
      {Array.from({ length: BLOCKS }, (_, index) => (
        <View key={index} style={[styles.block, { backgroundColor: index < filled ? palette.mint : palette.night }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    gap: 3,
    padding: 3,
    borderWidth: border.width,
    borderColor: colors.border,
    backgroundColor: palette.ink,
    height: 30,
  },
  block: { flex: 1 },
});
