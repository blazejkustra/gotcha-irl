import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import type { Rarity } from '@shared/rating';
import { motion } from '@/theme/tokens';

const STRIPES = [0.05, 0.12, 0.2, 0.12, 0.05, 0, 0.08, 0.14, 0.08];
const FOIL_RARITIES: readonly Rarity[] = ['Rare', 'Epic', 'Legendary', 'Mythic'];

interface Props {
  readonly rarity: Rarity | null;
  readonly width: number;
  readonly enabled?: boolean;
}

export function Foil({ rarity, width, enabled = true }: Props) {
  const reduceMotion = useReducedMotion();
  const active = enabled && !reduceMotion && rarity !== null && FOIL_RARITIES.includes(rarity) && width > 0;
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!active) return;
    const duration = rarity === 'Mythic' ? motion.shimmer * 0.6 : motion.shimmer;
    progress.value = 0;
    progress.value = withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.quad) }), -1, false);
    return () => cancelAnimation(progress);
  }, [active, progress, rarity]);

  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: -width + progress.value * width * 2.4 }, { rotate: '18deg' }],
  }));

  if (!active) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      <Animated.View style={[styles.band, { width: width * 0.6 }, sweep]}>
        {STRIPES.map((alpha, index) => (
          <View key={index} style={[styles.stripe, { backgroundColor: `rgba(241, 233, 210, ${alpha})` }]} />
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  band: { position: 'absolute', top: '-40%', bottom: '-40%', flexDirection: 'row' },
  stripe: { flex: 1 },
});
