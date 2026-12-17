import { Text, type TextProps } from 'react-native';
import { colors, maxFontScale, type as typeScale, type TypeVariant } from '@/theme/tokens';

interface Props extends TextProps {
  readonly variant?: TypeVariant;
  readonly color?: string;
  readonly align?: 'left' | 'center' | 'right';
}

export function T({ variant = 'body', color = colors.text, align, style, ...rest }: Props) {
  return (
    <Text
      maxFontSizeMultiplier={maxFontScale}
      style={[typeScale[variant], { color, textAlign: align }, style]}
      {...rest}
    />
  );
}
