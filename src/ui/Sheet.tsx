import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { border, colors, palette, space } from '@/theme/tokens';
import { T } from './T';

interface Props {
  readonly visible: boolean;
  readonly title: string;
  readonly children: ReactNode;
  readonly footer: ReactNode;
  readonly onRequestClose: () => void;
}

export function Sheet({ visible, title, children, footer, onRequestClose }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onRequestClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.scrim}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]} accessibilityViewIsModal>
          <View style={styles.handle} />
          <T variant="title" accessibilityRole="header">
            {title}
          </T>
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {children}
          </ScrollView>
          <View style={styles.footer}>{footer}</View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: palette.ink,
    borderTopWidth: border.chunky,
    borderColor: palette.mint,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.md,
  },
  handle: { alignSelf: 'center', width: 48, height: 4, backgroundColor: colors.border },
  body: { flexGrow: 0 },
  bodyContent: { gap: space.md },
  footer: { gap: space.sm },
});
