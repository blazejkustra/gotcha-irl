import { useState } from 'react';
import { Image, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { tapHaptic } from '@/feedback/haptics';
import { play } from '@/feedback/sfx';
import type { Item } from '@/lib/items';
import { thumbSource } from '@/lib/thumbs';
import { border, colors, palette, rarityColors, space } from '@/theme/tokens';
import { CardFrame } from './CardFrame';
import { formatSerial } from './CollectibleCard';
import { Foil } from './Foil';
import { RarityBadge } from './RarityBadge';
import { T } from './T';

interface Props {
  readonly item: Item;
  readonly onPress: () => void;
  readonly shimmer: boolean;
}

export function CollectionTile({ item, onPress, shimmer }: Props) {
  const [width, setWidth] = useState(0);
  const rarity = item.rating?.rarity ?? null;
  const source = thumbSource(item);
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const description = `${item.name}, ${rarity ?? 'unrated'}${item.isDemo ? ', demo' : ''}`;

  return (
    <Pressable
      onPress={() => {
        void play('tap');
        void tapHaptic();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={description}
      accessibilityHint="Opens the collectible"
      style={({ pressed }) => [styles.press, pressed && styles.pressed]}
    >
      <CardFrame rarity={rarity} width={border.width}>
        <View onLayout={onLayout}>
          <View style={[styles.art, { borderBottomColor: rarity ? rarityColors[rarity] : palette.slate }]}>
            {source ? <Image source={source} style={styles.image} resizeMode="cover" /> : null}
            {item.isDemo ? (
              <View style={styles.demoTag}>
                <T variant="label" color={palette.ink}>
                  Demo
                </T>
              </View>
            ) : null}
          </View>
          <View style={styles.body}>
            <T variant="bodyStrong" numberOfLines={2} style={styles.name}>
              {item.name}
            </T>
            <View style={styles.footer}>
              <RarityBadge rarity={rarity} />
              <T variant="label" color={colors.textMuted}>
                {formatSerial(item.serial)}
              </T>
            </View>
          </View>
          <Foil rarity={rarity} width={width} enabled={shimmer} />
        </View>
      </CardFrame>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  press: { flex: 1 },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }] },
  art: { aspectRatio: 1, backgroundColor: palette.night, borderBottomWidth: border.width },
  image: { width: '100%', height: '100%' },
  demoTag: {
    position: 'absolute',
    top: space.xs,
    left: space.xs,
    backgroundColor: palette.bone,
    paddingHorizontal: space.xs,
  },
  body: { padding: space.sm, gap: space.xs },
  name: { minHeight: 44 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.xs, flexWrap: 'wrap' },
});
