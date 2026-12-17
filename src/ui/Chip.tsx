import { Pressable, StyleSheet } from 'react-native';
import { tapHaptic } from '@/feedback/haptics';
import { play } from '@/feedback/sfx';
import { border, colors, palette, space } from '@/theme/tokens';
import { T } from './T';

interface Props {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
  readonly tint?: string;
  readonly accessibilityLabel?: string;
}

export function Chip({ label, selected, onPress, tint = palette.mint, accessibilityLabel }: Props) {
  return (
    <Pressable
      onPress={() => {
        void play('toggle');
        void tapHaptic();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      hitSlop={4}
      style={[
        styles.chip,
        { borderColor: selected ? tint : colors.border, backgroundColor: selected ? tint : palette.ink },
      ]}
    >
      <T variant="label" color={selected ? palette.ink : colors.text}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: border.width,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    minHeight: 34,
    justifyContent: 'center',
  },
});
