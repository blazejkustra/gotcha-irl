import { useState, type ReactNode } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType, type LayoutChangeEvent } from 'react-native';
import type { Rating } from '@shared/rating';
import { border, colors, palette, rarityColors, space } from '@/theme/tokens';
import { CardFrame } from './CardFrame';
import { Foil } from './Foil';
import { RarityBadge } from './RarityBadge';
import { StatBar } from './StatBar';
import { T } from './T';

interface Props {
  readonly name: string;
  readonly serial: number;
  readonly rating: Rating | null;
  readonly fallback?: boolean;
  readonly art: ReactNode;
  readonly shimmer?: boolean;
  readonly compact?: boolean;
}

export function formatSerial(serial: number) {
  return `No. ${String(serial).padStart(3, '0')}`;
}

export function CollectibleCard({ name, serial, rating, fallback = false, art, shimmer = true, compact = false }: Props) {
  const [width, setWidth] = useState(0);
  const rarity = rating?.rarity ?? null;
  const tint = rarity ? rarityColors[rarity] : palette.slate;
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  return (
    <CardFrame rarity={rarity} width={border.chunky} style={styles.card}>
      <View onLayout={onLayout} style={styles.inner}>
        <View style={styles.header}>
          <T variant={compact ? 'heading' : 'title'} numberOfLines={2} style={styles.name} accessibilityRole="header">
            {name}
          </T>
          <T variant="small" color={colors.textMuted}>
            {formatSerial(serial)}
          </T>
        </View>
        <View style={[styles.art, { borderColor: tint }]}>{art}</View>
        <View style={styles.metaRow}>
          <RarityBadge rarity={rarity} size={compact ? 'small' : 'large'} />
          {rating ? (
            <T variant="bodyStrong" color={tint} accessibilityLabel={`Score ${rating.rarityScore} out of 100`}>
              {rating.rarityScore}/100
            </T>
          ) : null}
        </View>
        {rating ? (
          <>
            {compact ? null : (
              <T variant="small" color={colors.textMuted}>
                {rating.category}
                {fallback ? ' · could not identify' : ''}
              </T>
            )}
            <View style={styles.stats}>
              <StatBar label="Age" value={rating.stats.age} tint={tint} />
              <StatBar label="Craft" value={rating.stats.craft} tint={tint} />
              <StatBar label="Condition" value={rating.stats.condition} tint={tint} />
              <StatBar label="Uniqueness" value={rating.stats.uniqueness} tint={tint} />
            </View>
            {compact ? null : (
              <>
                <View style={styles.flavor}>
                  <T variant="body">{rating.flavorText}</T>
                </View>
                <T variant="small" color={colors.textMuted}>
                  {rating.reasoning}
                </T>
              </>
            )}
          </>
        ) : (
          <T variant="body" color={colors.textMuted}>
            Not rated yet. Rate it to reveal its rarity, stats and flavor text.
          </T>
        )}
        <Foil rarity={rarity} width={width} enabled={shimmer} />
      </View>
    </CardFrame>
  );
}

export function CardThumb({ source, label }: { readonly source: ImageSourcePropType | null; readonly label: string }) {
  if (!source) return <View style={styles.thumbEmpty} accessibilityLabel={label} />;
  return <Image source={source} style={styles.thumb} resizeMode="cover" accessibilityLabel={label} />;
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch' },
  inner: { padding: space.md, gap: space.md, backgroundColor: palette.ink },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.sm },
  name: { flex: 1 },
  art: { aspectRatio: 1, borderWidth: border.width, backgroundColor: palette.night, overflow: 'hidden' },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stats: { gap: space.xs },
  flavor: {
    borderLeftWidth: border.chunky,
    borderLeftColor: colors.border,
    paddingLeft: space.md,
  },
  thumb: { width: '100%', height: '100%' },
  thumbEmpty: { flex: 1, backgroundColor: palette.night },
});
