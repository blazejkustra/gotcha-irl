import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import type { Rarity } from '@shared/rating';
import { loadSettings } from '@/lib/settings';

const SOURCES = {
  tap: require('../../assets/sounds/tap.wav'),
  back: require('../../assets/sounds/back.wav'),
  toggle: require('../../assets/sounds/toggle.wav'),
  scanTick: require('../../assets/sounds/scan-tick.wav'),
  scanComplete: require('../../assets/sounds/scan-complete.wav'),
  processingLoop: require('../../assets/sounds/processing-loop.wav'),
  cardFlip: require('../../assets/sounds/card-flip.wav'),
  error: require('../../assets/sounds/error.wav'),
  delete: require('../../assets/sounds/delete.wav'),
  shutter: require('../../assets/sounds/shutter.wav'),
  revealCommon: require('../../assets/sounds/reveal-common.wav'),
  revealUncommon: require('../../assets/sounds/reveal-uncommon.wav'),
  revealRare: require('../../assets/sounds/reveal-rare.wav'),
  revealEpic: require('../../assets/sounds/reveal-epic.wav'),
  revealLegendary: require('../../assets/sounds/reveal-legendary.wav'),
  revealMythic: require('../../assets/sounds/reveal-mythic.wav'),
} as const;

export type Sound = keyof typeof SOURCES;

const players = new Map<Sound, AudioPlayer>();
let configured = false;

function playerFor(sound: Sound): AudioPlayer {
  let player = players.get(sound);
  if (!player) {
    player = createAudioPlayer(SOURCES[sound]);
    player.volume = sound === 'processingLoop' ? 0.35 : 0.8;
    players.set(sound, player);
  }
  return player;
}

async function ensureAudioMode() {
  if (configured) return;
  configured = true;
  await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
}

export async function play(sound: Sound) {
  try {
    if (!(await loadSettings()).sound) return;
    await ensureAudioMode();
    const player = playerFor(sound);
    await player.seekTo(0);
    player.play();
  } catch {
    return;
  }
}

export async function loop(sound: Sound, on: boolean) {
  try {
    const player = playerFor(sound);
    if (!on || !(await loadSettings()).sound) {
      player.pause();
      return;
    }
    await ensureAudioMode();
    player.loop = true;
    player.play();
  } catch {
    return;
  }
}

export function revealSound(rarity: Rarity): Sound {
  return `reveal${rarity}` as Sound;
}
