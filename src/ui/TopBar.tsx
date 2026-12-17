import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { tapHaptic } from '@/feedback/haptics';
import { play } from '@/feedback/sfx';
import { border, colors, space } from '@/theme/tokens';
import { T } from './T';

interface Props {
  readonly title: string;
  readonly onBack?: (() => void) | null;
  readonly right?: ReactNode;
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/collection');
}

export function TopBar({ title, onBack = goBack, right }: Props) {
  return (
    <View style={styles.bar}>
      {onBack ? (
        <Pressable
          onPress={() => {
            void play('back');
            void tapHaptic();
            onBack();
          }}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={10}
          style={styles.back}
        >
          <T variant="button">{'<'}</T>
        </Pressable>
      ) : null}
      <T variant="title" numberOfLines={1} style={styles.title} accessibilityRole="header">
        {title}
      </T>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderBottomWidth: border.width,
    borderBottomColor: colors.border,
  },
  back: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: border.width,
    borderColor: colors.border,
    backgroundColor: colors.panel,
  },
  title: { flex: 1 },
});
