import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { border, colors } from '@/theme/tokens';

interface Props {
  readonly children?: ReactNode;
  readonly fill?: string;
  readonly frame?: string;
  readonly inset?: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly innerStyle?: StyleProp<ViewStyle>;
}

export function Bevel({ children, fill = colors.panel, frame = colors.border, inset = false, style, innerStyle }: Props) {
  const light = inset ? colors.bevelDark : colors.bevelLight;
  const dark = inset ? colors.bevelLight : colors.bevelDark;
  return (
    <View style={[styles.frame, { borderColor: frame }, style]}>
      <View
        style={[
          styles.inner,
          {
            backgroundColor: fill,
            borderTopColor: light,
            borderLeftColor: light,
            borderBottomColor: dark,
            borderRightColor: dark,
          },
          innerStyle,
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: border.width },
  inner: { borderWidth: border.width, flexGrow: 1 },
});
