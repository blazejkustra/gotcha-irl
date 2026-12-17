import { getDb } from './db';
import { newId } from './ids';
import type { Trainer } from './jobs';

export type AiConsent = 'granted' | 'declined' | 'unset';

export interface Settings {
  readonly onboarded: boolean;
  readonly aiConsent: AiConsent;
  readonly sound: boolean;
  readonly haptics: boolean;
  readonly crt: boolean;
  readonly demoSeeded: boolean;
  readonly trainer: Trainer;
  readonly serverUrl: string | null;
}

const DEFAULTS: Settings = {
  onboarded: false,
  aiConsent: 'unset',
  sound: true,
  haptics: true,
  crt: true,
  demoSeeded: false,
  trainer: 'mac',
  serverUrl: null,
};

type Listener = (settings: Settings) => void;
const listeners = new Set<Listener>();
let cached: Settings | null = null;

function decode(raw: Record<string, string>): Settings {
  const flag = (key: keyof Settings) =>
    raw[key] === undefined ? (DEFAULTS[key] as boolean) : raw[key] === '1';
  const consent = raw.aiConsent;
  return {
    onboarded: flag('onboarded'),
    aiConsent: consent === 'granted' || consent === 'declined' ? consent : 'unset',
    sound: flag('sound'),
    haptics: flag('haptics'),
    crt: flag('crt'),
    demoSeeded: flag('demoSeeded'),
    trainer: raw.trainer === 'phone' ? 'phone' : 'mac',
    serverUrl: raw.serverUrl || null,
  };
}

function encode(value: Settings[keyof Settings]): string {
  if (typeof value === 'boolean') return value ? '1' : '0';
  return value ?? '';
}

export async function loadSettings(): Promise<Settings> {
  if (cached) return cached;
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM kv');
  cached = decode(Object.fromEntries(rows.map((row) => [row.key, row.value])));
  return cached;
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const db = await getDb();
  const current = await loadSettings();
  for (const [key, value] of Object.entries(patch)) {
    await db.runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', key, encode(value));
  }
  cached = { ...current, ...patch };
  for (const listener of listeners) listener(cached);
  return cached;
}

export function subscribeSettings(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function getInstallId(): Promise<string> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM kv WHERE key = 'installId'");
  if (row) return row.value;
  const id = newId();
  await db.runAsync("INSERT OR REPLACE INTO kv (key, value) VALUES ('installId', ?)", id);
  return id;
}
