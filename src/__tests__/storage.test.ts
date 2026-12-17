import { getDb } from '@/lib/db';
import { applyRating, deleteItem, filterItems, getItem, insertItem, listItems, renameItem, sortItems, type NewItem } from '@/lib/items';
import { insertJob, listOpenJobs, updateJob } from '@/lib/jobs';
import { getInstallId, loadSettings, updateSettings } from '@/lib/settings';
import { loadDemoCollection } from '@/lib/demo';
import type { Rating } from '@shared/rating';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => require('../../jest/fakeSqlite').createFakeDatabase() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

const mockDeleted: string[] = [];
jest.mock('@/lib/files', () => ({
  deleteQuietly: (path: string | null) => {
    if (path) mockDeleted.push(path);
  },
}));

const rating: Rating = {
  name: 'Brass Desk Lamp',
  category: 'Lighting',
  rarity: 'Epic',
  rarityScore: 90,
  reasoning: 'A heavy old lamp.',
  flavorText: 'It has lit a thousand late nights.',
  stats: { age: 70, craft: 64, condition: 55, uniqueness: 72 },
};

function newItem(overrides: Partial<NewItem> = {}): NewItem {
  return {
    id: `item-${Math.random()}`,
    name: 'Unrated find',
    category: 'Unknown',
    rating: null,
    ratingStatus: 'unrated',
    splatPath: 'splats/a.ply',
    upAxis: '+Y',
    thumbPath: 'frames/a-0.jpg',
    framePaths: ['frames/a-0.jpg', 'frames/a-1.jpg', 'frames/a-2.jpg'],
    ...overrides,
  };
}

beforeEach(async () => {
  const db = await getDb();
  await db.execAsync('DELETE FROM items; DELETE FROM jobs;');
  mockDeleted.length = 0;
});

describe('items', () => {
  it('stores, rates, renames and deletes a collectible', async () => {
    const saved = await insertItem(newItem({ id: 'lamp' }));
    expect(saved.serial).toBe(1);
    expect(saved.rating).toBeNull();
    expect(saved.framePaths).toHaveLength(3);

    await applyRating('lamp', rating, 'rated');
    expect((await getItem('lamp'))?.rating).toEqual(rating);

    await renameItem('lamp', '  Grandpa lamp  ');
    expect((await getItem('lamp'))?.name).toBe('Grandpa lamp');

    await deleteItem('lamp');
    expect(await getItem('lamp')).toBeNull();
    expect(mockDeleted).toEqual(['splats/a.ply', 'frames/a-0.jpg', 'frames/a-0.jpg', 'frames/a-1.jpg', 'frames/a-2.jpg']);
  });

  it('refuses an empty name', async () => {
    await insertItem(newItem({ id: 'x' }));
    await expect(renameItem('x', '   ')).rejects.toThrow();
  });

  it('gives serial numbers in order', async () => {
    await insertItem(newItem({ id: 'a' }));
    const second = await insertItem(newItem({ id: 'b' }));
    expect(second.serial).toBe(2);
  });

  it('loads the demo collection without touching bundled files on delete', async () => {
    await loadDemoCollection();
    const items = await listItems();
    expect(items).toHaveLength(5);
    expect(items.every((item) => item.isDemo && item.rating)).toBe(true);
    await deleteItem(items[0]!.id);
    expect(mockDeleted).toEqual([]);
    await loadDemoCollection();
    expect(await listItems()).toHaveLength(5);
  });

  it('sorts and filters', async () => {
    await loadDemoCollection();
    const items = await listItems();
    const byRarity = sortItems(items, 'rarity').map((item) => item.rating?.rarity);
    expect(byRarity[0]).toBe('Legendary');
    expect(byRarity.at(-1)).toBe('Common');
    const oldest = sortItems(items, 'oldest');
    expect(oldest[0]!.createdAt).toBeLessThanOrEqual(oldest.at(-1)!.createdAt);
    expect(filterItems(items, 'Common')).toHaveLength(2);
    expect(filterItems(items, 'Unrated')).toHaveLength(0);
    expect(filterItems(items, 'All')).toHaveLength(5);
  });
});

describe('settings', () => {
  it('defaults consent to unset and persists changes', async () => {
    const initial = await loadSettings();
    expect(initial.aiConsent).toBe('unset');
    expect(initial.sound).toBe(true);
    await updateSettings({ aiConsent: 'granted', sound: false });
    const db = await getDb();
    const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM kv ORDER BY key');
    expect(rows).toEqual(expect.arrayContaining([{ key: 'aiConsent', value: 'granted' }, { key: 'sound', value: '0' }]));
  });

  it('keeps one install id', async () => {
    const first = await getInstallId();
    expect(await getInstallId()).toBe(first);
  });
});

describe('jobs', () => {
  it('persists job progress for resume', async () => {
    await insertJob({ id: 'job', source: 'capture', scanDir: 'scans/job', imageCount: 90, trainer: 'mac' });
    await updateJob('job', { state: 'training', isolated: true, serverUrl: 'http://mac.local:8790', framePaths: ['f0', 'f1', 'f2'] });
    const [open] = await listOpenJobs();
    expect(open).toMatchObject({
      id: 'job',
      state: 'training',
      isolated: true,
      imageCount: 90,
      trainer: 'mac',
      serverUrl: 'http://mac.local:8790',
      framePaths: ['f0', 'f1', 'f2'],
    });
    await updateJob('job', { state: 'done' });
    expect(await listOpenJobs()).toEqual([]);
  });
});
