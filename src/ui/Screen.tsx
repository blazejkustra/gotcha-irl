import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { DitherBackground } from './DitherBackground';

interface Props {
  readonly children: ReactNode;
  readonly edges?: readonly Edge[];
  readonly style?: StyleProp<ViewStyle>;
  readonly dither?: boolean;
}

export function Screen({ children, edges = ['top', 'bottom'], style, dither = true }: Props) {
  return (
    <View style={styles.root}>
      {dither ? <DitherBackground /> : null}
      <SafeAreaView edges={edges} style={[styles.safe, style]}>
        {children}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1 },
});
