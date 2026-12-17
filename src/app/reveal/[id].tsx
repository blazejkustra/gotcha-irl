import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SplatViewer } from '@/components/SplatViewer';
import { impactHaptic, revealHaptic } from '@/feedback/haptics';
import { play, revealSound } from '@/feedback/sfx';
import { useItem } from '@/hooks/useItems';
import { useSettings } from '@/hooks/useSettings';
import { useSplatUri } from '@/hooks/useSplatUri';
import type { Item } from '@/lib/items';
import { thumbSource } from '@/lib/thumbs';
import { border, colors, palette, rarityColors, space } from '@/theme/tokens';
import { CardThumb, CollectibleCard } from '@/ui/CollectibleCard';
import { DitherBackground } from '@/ui/DitherBackground';
import { PixelButton } from '@/ui/PixelButton';
import { Screen } from '@/ui/Screen';
import { StateView } from '@/ui/StateView';
import { T } from '@/ui/T';

type Phase = 'sealed' | 'opening' | 'revealed';

function Pack({ item }: { readonly item: Item }) {
  return (
    <View style={styles.pack}>
      <DitherBackground />
      <View style={styles.packBand}>
        <T variant="display" align="center">
          Gotcha
        </T>
        <T variant="heading" color={palette.mint} align="center">
          New find inside
        </T>
      </View>
      <T variant="small" color={colors.textMuted} align="center">
        Pack {String(item.serial).padStart(3, '0')} · tap to open
      </T>
    </View>
  );
}

function RevealArt({ item, live, crt }: { readonly item: Item; readonly live: boolean; readonly crt: boolean }) {
  const uri = useSplatUri(item);
  if (!live || !uri) return <CardThumb source={thumbSource(item)} label={item.name} />;
  return (
    <SplatViewer
      uri={uri}
      upAxis={item.upAxis}
      spin
      crt={crt}
      interactive={false}
      style={StyleSheet.absoluteFill}
      accessibilityLabel={`3D model of ${item.name}, spinning`}
    />
  );
}

function celebrate(item: Item) {
  void play(item.rating ? revealSound(item.rating.rarity) : 'scanComplete');
  if (item.rating) void revealHaptic(item.rating.rarity);
  else void impactHaptic('medium');
}

function RevealStage({ item, crt }: { readonly item: Item; readonly crt: boolean }) {
  const reduceMotion = useReducedMotion();
  const [phase, setPhase] = useState<Phase>('sealed');
  const flip = useSharedValue(0);
  const lift = useSharedValue(0);

  const finish = () => {
    setPhase('revealed');
    celebrate(item);
  };

  const open = () => {
    if (phase !== 'sealed') return;
    setPhase('opening');
    void play('cardFlip');
    void impactHaptic('light');
    if (reduceMotion) {
      flip.value = 1;
      finish();
      return;
    }
    lift.value = withSequence(withTiming(-14, { duration: 160 }), withTiming(0, { duration: 260 }));
    flip.value = withTiming(1, { duration: 820, easing: Easing.inOut(Easing.cubic) }, (done) => {
      if (done) runOnJS(finish)();
    });
  };

  const back = useAnimatedStyle(() => ({
    opacity: flip.value < 0.5 ? 1 : 0,
    transform: [{ perspective: 1200 }, { translateY: lift.value }, { rotateY: `${flip.value * 180}deg` }],
  }));
  const front = useAnimatedStyle(() => ({
    opacity: flip.value >= 0.5 ? 1 : 0,
    transform: [{ perspective: 1200 }, { translateY: lift.value }, { rotateY: `${flip.value * 180 - 180}deg` }],
  }));

  const tint = item.rating ? rarityColors[item.rating.rarity] : palette.slate;

  return (
    <>
      <Pressable
        onPress={open}
        disabled={phase !== 'sealed'}
        accessibilityRole="button"
        accessibilityLabel={phase === 'sealed' ? 'Sealed pack. Double tap to open.' : `${item.name}, ${item.rating?.rarity ?? 'unrated'}`}
        style={styles.stage}
      >
        <Animated.View style={[styles.face, front]}>
          <CollectibleCard
            name={item.name}
            serial={item.serial}
            rating={item.rating}
            fallback={item.ratingStatus === 'fallback'}
            art={<RevealArt item={item} live={phase === 'revealed'} crt={crt} />}
          />
        </Animated.View>
        <Animated.View style={[styles.face, styles.packFace, back]} pointerEvents="none">
          <Pack item={item} />
        </Animated.View>
      </Pressable>
      {phase === 'revealed' ? (
        <View style={styles.actions}>
          <T variant="title" color={tint} align="center" accessibilityLiveRegion="polite">
            {item.rating ? `${item.rating.rarity} find!` : 'Saved unrated'}
          </T>
          <PixelButton
            label="Add to collection"
            onPress={() => router.dismissTo('/collection')}
            testID="reveal-done"
          />
          <PixelButton
            label="Inspect in 3D"
            kind="secondary"
            onPress={() => router.replace({ pathname: '/item/[id]', params: { id: item.id } })}
          />
        </View>
      ) : (
        <View style={styles.actions}>
          <PixelButton label="Open pack" onPress={open} disabled={phase !== 'sealed'} sound={null} testID="reveal-open" />
        </View>
      )}
    </>
  );
}

export default function Reveal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { item } = useItem(id);
  const settings = useSettings();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (item === null) router.dismissTo('/collection');
  }, [item]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        {item && settings ? (
          <RevealStage item={item} crt={settings.crt && !reduceMotion} />
        ) : (
          <StateView kind="loading" title="Opening your pack" />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.xl, flexGrow: 1, justifyContent: 'center' },
  stage: { alignSelf: 'stretch' },
  face: { backfaceVisibility: 'hidden' },
  packFace: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  pack: {
    flex: 1,
    borderWidth: border.chunky,
    borderColor: palette.mint,
    overflow: 'hidden',
    justifyContent: 'center',
    gap: space.xl,
    padding: space.xl,
  },
  packBand: {
    backgroundColor: palette.ink,
    borderTopWidth: border.chunky,
    borderBottomWidth: border.chunky,
    borderColor: palette.amber,
    paddingVertical: space.xl,
    gap: space.sm,
  },
  actions: { gap: space.md },
});
