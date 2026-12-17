import { Pressable, StyleSheet, View } from 'react-native';
import { tapHaptic } from '@/feedback/haptics';
import { play } from '@/feedback/sfx';
import { border, colors, palette, space } from '@/theme/tokens';
import { T } from './T';

interface Props {
  readonly label: string;
  readonly description?: string;
  readonly value: boolean;
  readonly onChange: (value: boolean) => void;
}

export function Toggle({ label, description, value, onChange }: Props) {
  return (
    <Pressable
      onPress={() => {
        void play('toggle');
        void tapHaptic();
        onChange(!value);
      }}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value }}
      style={styles.row}
    >
      <View style={styles.text}>
        <T variant="bodyStrong">{label}</T>
        {description ? (
          <T variant="small" color={colors.textMuted}>
            {description}
          </T>
        ) : null}
      </View>
      <View style={[styles.track, value && styles.trackOn]}>
        <View style={[styles.knob, value ? styles.knobOn : styles.knobOff]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: 48 },
  text: { flex: 1, gap: space.xxs },
  track: {
    width: 52,
    height: 28,
    borderWidth: border.width,
    borderColor: colors.border,
    backgroundColor: palette.ink,
    padding: 2,
  },
  trackOn: { borderColor: palette.mint, backgroundColor: palette.night },
  knob: { width: 20, height: 20 },
  knobOn: { alignSelf: 'flex-end', backgroundColor: palette.mint },
  knobOff: { alignSelf: 'flex-start', backgroundColor: palette.slate },
});
