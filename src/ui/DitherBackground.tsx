import { Image, StyleSheet, View } from 'react-native';
import { palette } from '@/theme/tokens';

const TILES = [
  require('../../assets/ui/dither-25.png'),
  require('../../assets/ui/dither-50.png'),
  require('../../assets/ui/dither-75.png'),
];

export function DitherBackground({ flip = false }: { readonly flip?: boolean }) {
  const bands = flip ? [...TILES].reverse() : TILES;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.column, flip && styles.flipped]}>
      <View style={styles.solidTop} />
      {bands.map((tile, index) => (
        <Image key={index} source={tile} resizeMode="repeat" style={styles.band} accessibilityIgnoresInvertColors />
      ))}
      <View style={styles.solidBottom} />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { backgroundColor: palette.ink },
  flipped: { flexDirection: 'column-reverse' },
  solidTop: { flex: 5, backgroundColor: palette.ink },
  band: { flex: 1, width: '100%' },
  solidBottom: { flex: 2, backgroundColor: palette.night },
});
