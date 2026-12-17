import { StyleSheet, View } from 'react-native';
import type { Rarity } from '@shared/rating';
import { border, palette, rarityColors, rarityGlyph, space } from '@/theme/tokens';
import { T } from './T';

interface Props {
  readonly rarity: Rarity | null;
  readonly size?: 'small' | 'large';
}

export function RarityBadge({ rarity, size = 'small' }: Props) {
  const tint = rarity ? rarityColors[rarity] : palette.slate;
  const label = rarity ?? 'Unrated';
  return (
    <View
      accessible
      accessibilityLabel={`Rarity: ${label}`}
      style={[styles.badge, size === 'large' && styles.large, { borderColor: tint, backgroundColor: palette.ink }]}
    >
      {rarity ? (
        <T variant={size === 'large' ? 'bodyStrong' : 'label'} color={tint}>
          {rarityGlyph[rarity]}
        </T>
      ) : null}
      <T variant={size === 'large' ? 'heading' : 'label'} color={tint}>
        {label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderWidth: border.width,
    paddingHorizontal: space.sm,
    paddingVertical: space.xxs,
    alignSelf: 'flex-start',
  },
  large: { paddingHorizontal: space.md, paddingVertical: space.xs, gap: space.sm },
});
