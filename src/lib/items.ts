import { RatingSchema, RARITIES, type Rarity, type Rating } from '@shared/rating';
import type { UpAxis } from '@/render/fit';
import { getDb } from './db';
import { demoEntry } from './demoCatalog';
import { deleteQuietly } from './files';

export type RatingStatus = 'rated' | 'fallback' | 'unrated';

export interface Item {
  readonly id: string;
  readonly serial: number;
  readonly name: string;
  readonly category: string;
  readonly rating: Rating | null;
  readonly ratingStatus: RatingStatus;
  readonly splatPath: string;
  readonly upAxis: UpAxis;
  readonly thumbPath: string | null;
  readonly framePaths: readonly string[];
  readonly isDemo: boolean;
  readonly demoSlug: string | null;
  readonly createdAt: number;
}

interface ItemRow {
  id: string;
  serial: number;
  name: string;
  category: string;
  rarity: string | null;
  rarity_score: number | null;
  reasoning: string | null;
  flavor_text: string | null;
  stat_age: number | null;
  stat_craft: number | null;
  stat_condition: number | null;
  stat_uniqueness: number | null;
  rating_status: string;
  splat_uri: string;
  up_axis: string;
  thumb_uri: string | null;
  frames_json: string | null;
  is_demo: number;
  demo_slug: string | null;
  created_at: number;
}

function ratingFromRow(row: ItemRow): Rating | null {
  if (row.rating_status === 'unrated') return null;
  const parsed = RatingSchema.safeParse({
    name: row.name,
    category: row.category,
    rarity: row.rarity,
    rarityScore: row.rarity_score,
    reasoning: row.reasoning,
    flavorText: row.flavor_text,
    stats: {
      age: row.stat_age,
      craft: row.stat_craft,
      condition: row.stat_condition,
      uniqueness: row.stat_uniqueness,
    },
  });
  return parsed.success ? parsed.data : null;
}

function parseFrames(json: string | null): string[] {
  if (!json) return [];
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

function toItem(row: ItemRow): Item {
  const rating = ratingFromRow(row);
  return {
    id: row.id,
    serial: row.serial,
    name: row.name,
    category: row.category,
    rating,
    ratingStatus: rating ? (row.rating_status as RatingStatus) : 'unrated',
    splatPath: row.splat_uri,
    upAxis: row.up_axis as UpAxis,
    thumbPath: row.thumb_uri,
    framePaths: parseFrames(row.frames_json),
    isDemo: row.is_demo === 1,
    demoSlug: row.demo_slug,
    createdAt: row.created_at,
  };
}

export interface NewItem {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly rating: Rating | null;
  readonly ratingStatus: RatingStatus;
  readonly splatPath: string;
  readonly upAxis: UpAxis;
  readonly thumbPath: string | null;
  readonly framePaths: readonly string[];
  readonly isDemo?: boolean;
  readonly demoSlug?: string | null;
  readonly createdAt?: number;
}

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeItems(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  for (const listener of listeners) listener();
}

async function nextSerial(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ serial: number | null }>('SELECT MAX(serial) AS serial FROM items');
  return (row?.serial ?? 0) + 1;
}

export async function insertItem(item: NewItem): Promise<Item> {
  const db = await getDb();
  const serial = await nextSerial();
  const rating = item.rating;
  await db.runAsync(
    `INSERT INTO items (id, serial, name, category, rarity, rarity_score, reasoning, flavor_text,
      stat_age, stat_craft, stat_condition, stat_uniqueness, rating_status, splat_uri, up_axis,
      thumb_uri, frames_json, is_demo, demo_slug, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    item.id,
    serial,
    item.name,
    item.category,
    rating?.rarity ?? null,
    rating?.rarityScore ?? null,
    rating?.reasoning ?? null,
    rating?.flavorText ?? null,
    rating?.stats.age ?? null,
    rating?.stats.craft ?? null,
    rating?.stats.condition ?? null,
    rating?.stats.uniqueness ?? null,
    item.ratingStatus,
    item.splatPath,
    item.upAxis,
    item.thumbPath,
    JSON.stringify(item.framePaths),
    item.isDemo ? 1 : 0,
    item.demoSlug ?? null,
    item.createdAt ?? Date.now(),
  );
  notify();
  const saved = await getItem(item.id);
  if (!saved) throw new Error('The collectible could not be saved.');
  return saved;
}

export async function getItem(id: string): Promise<Item | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<ItemRow>('SELECT * FROM items WHERE id = ?', id);
  return row ? toItem(row) : null;
}

export async function listItems(): Promise<Item[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<ItemRow>('SELECT * FROM items ORDER BY created_at DESC');
  return rows.map(toItem);
}

export async function renameItem(id: string, name: string): Promise<void> {
  const trimmed = name.trim().slice(0, 48);
  if (!trimmed) throw new Error('A collectible needs a name.');
  const db = await getDb();
  await db.runAsync('UPDATE items SET name = ? WHERE id = ?', trimmed, id);
  notify();
}

export async function applyRating(id: string, rating: Rating, status: Exclude<RatingStatus, 'unrated'>) {
  const db = await getDb();
  await db.runAsync(
    `UPDATE items SET name = ?, category = ?, rarity = ?, rarity_score = ?, reasoning = ?, flavor_text = ?,
      stat_age = ?, stat_craft = ?, stat_condition = ?, stat_uniqueness = ?, rating_status = ? WHERE id = ?`,
    rating.name,
    rating.category,
    rating.rarity,
    rating.rarityScore,
    rating.reasoning,
    rating.flavorText,
    rating.stats.age,
    rating.stats.craft,
    rating.stats.condition,
    rating.stats.uniqueness,
    status,
    id,
  );
  notify();
}

export async function deleteItem(id: string): Promise<void> {
  const item = await getItem(id);
  if (!item) return;
  const db = await getDb();
  await db.runAsync('DELETE FROM items WHERE id = ?', id);
  if (!item.isDemo) {
    deleteQuietly(item.splatPath);
    deleteQuietly(item.thumbPath);
    for (const frame of item.framePaths) deleteQuietly(frame);
  }
  notify();
}

export async function deleteDemoItems(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM items WHERE is_demo = 1');
  notify();
}

export function isDemoBundled(item: Item): boolean {
  return item.isDemo && demoEntry(item.demoSlug) !== undefined;
}

export type SortKey = 'newest' | 'oldest' | 'rarity';

const rarityRank = (item: Item) => (item.rating ? RARITIES.indexOf(item.rating.rarity) : -1);

export function sortItems(items: readonly Item[], key: SortKey): Item[] {
  const copy = [...items];
  if (key === 'oldest') return copy.sort((a, b) => a.createdAt - b.createdAt);
  if (key === 'rarity') {
    return copy.sort(
      (a, b) => rarityRank(b) - rarityRank(a) || (b.rating?.rarityScore ?? 0) - (a.rating?.rarityScore ?? 0),
    );
  }
  return copy.sort((a, b) => b.createdAt - a.createdAt);
}

export function filterItems(items: readonly Item[], rarity: Rarity | 'All' | 'Unrated'): Item[] {
  if (rarity === 'All') return [...items];
  if (rarity === 'Unrated') return items.filter((item) => !item.rating);
  return items.filter((item) => item.rating?.rarity === rarity);
}
