import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors, palette, space } from '@/theme/tokens';
import { PixelButton } from './PixelButton';
import { T } from './T';

interface Props {
  readonly kind: 'loading' | 'error' | 'offline' | 'empty';
  readonly title: string;
  readonly message?: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

const GLYPHS = { loading: '', error: '!', offline: '~', empty: '?' } as const;

export function StateView({ kind, title, message, actionLabel, onAction }: Props) {
  return (
    <View style={styles.wrap} accessibilityLiveRegion="polite">
      {kind === 'loading' ? (
        <ActivityIndicator color={palette.mint} size="large" />
      ) : (
        <View style={styles.glyph}>
          <T variant="display" color={kind === 'empty' ? palette.mint : palette.amber}>
            {GLYPHS[kind]}
          </T>
        </View>
      )}
      <T variant="heading" align="center">
        {title}
      </T>
      {message ? (
        <T variant="body" color={colors.textMuted} align="center">
          {message}
        </T>
      ) : null}
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <PixelButton label={actionLabel} onPress={onAction} kind="secondary" compact />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  glyph: {
    width: 64,
    height: 64,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.panel,
  },
  action: { alignSelf: 'stretch', marginTop: space.sm },
});
