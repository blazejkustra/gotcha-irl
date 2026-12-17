import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { tapHaptic } from '@/feedback/haptics';
import { play, type Sound } from '@/feedback/sfx';
import { colors, palette, space } from '@/theme/tokens';
import { Bevel } from './Bevel';
import { T } from './T';

type Kind = 'primary' | 'secondary' | 'danger' | 'ghost';

interface Props {
  readonly label: string;
  readonly onPress: () => void;
  readonly kind?: Kind;
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
  readonly sound?: Sound | null;
  readonly accessibilityHint?: string;
  readonly compact?: boolean;
  readonly testID?: string;
}

const FILLS: Record<Kind, { fill: string; text: string; frame: string }> = {
  primary: { fill: palette.mint, text: palette.ink, frame: palette.ink },
  secondary: { fill: palette.night, text: palette.bone, frame: palette.slate },
  danger: { fill: palette.night, text: palette.amber, frame: palette.amber },
  ghost: { fill: 'transparent', text: palette.bone, frame: palette.slate },
};

export function PixelButton({
  label,
  onPress,
  kind = 'primary',
  icon,
  disabled = false,
  sound = 'tap',
  accessibilityHint,
  compact = false,
  testID,
}: Props) {
  const [pressed, setPressed] = useState(false);
  const look = FILLS[kind];
  const handlePress = () => {
    if (sound) void play(sound);
    void tapHaptic();
    onPress();
  };
  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      hitSlop={6}
      style={[styles.press, disabled && styles.disabled]}
    >
      <View style={[styles.shadow, pressed && styles.shadowPressed]}>
        <Bevel fill={look.fill} frame={look.frame} inset={pressed}>
          <View style={[styles.content, compact && styles.compact]}>
            {icon}
            <T variant="button" color={look.text} numberOfLines={2} align="center">
              {label}
            </T>
          </View>
        </Bevel>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  press: { alignSelf: 'stretch' },
  disabled: { opacity: 0.45 },
  shadow: {
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderColor: colors.bevelDark,
  },
  shadowPressed: {
    borderBottomWidth: 0,
    borderRightWidth: 0,
    marginTop: 4,
    marginLeft: 4,
  },
  content: {
    minHeight: 48,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  compact: { minHeight: 40, paddingHorizontal: space.md },
});
