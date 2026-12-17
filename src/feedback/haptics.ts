import * as Haptics from 'expo-haptics';
import type { Rarity } from '@shared/rating';
import { loadSettings } from '@/lib/settings';

async function enabled() {
  try {
    return (await loadSettings()).haptics;
  } catch {
    return false;
  }
}

export async function tapHaptic() {
  if (await enabled()) await Haptics.selectionAsync().catch(() => undefined);
}

export async function impactHaptic(style: 'light' | 'medium' | 'heavy' = 'medium') {
  if (!(await enabled())) return;
  const map = {
    light: Haptics.ImpactFeedbackStyle.Light,
    medium: Haptics.ImpactFeedbackStyle.Medium,
    heavy: Haptics.ImpactFeedbackStyle.Heavy,
  };
  await Haptics.impactAsync(map[style]).catch(() => undefined);
}

export async function noticeHaptic(kind: 'success' | 'warning' | 'error') {
  if (!(await enabled())) return;
  const map = {
    success: Haptics.NotificationFeedbackType.Success,
    warning: Haptics.NotificationFeedbackType.Warning,
    error: Haptics.NotificationFeedbackType.Error,
  };
  await Haptics.notificationAsync(map[kind]).catch(() => undefined);
}

export async function revealHaptic(rarity: Rarity) {
  const strong = rarity === 'Legendary' || rarity === 'Mythic' || rarity === 'Epic';
  await noticeHaptic('success');
  if (strong) await impactHaptic('heavy');
}
