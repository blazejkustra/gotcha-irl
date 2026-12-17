import { DEMO_CATALOG } from './demoCatalog';
import { deleteDemoItems, insertItem } from './items';
import { newId } from './ids';
import { updateSettings } from './settings';

const DAY = 24 * 60 * 60 * 1000;

export async function loadDemoCollection(): Promise<void> {
  await deleteDemoItems();
  const now = Date.now();
  const oldestFirst = [...DEMO_CATALOG].sort((a, b) => b.daysAgo - a.daysAgo);
  for (const entry of oldestFirst) {
    await insertItem({
      id: newId(),
      name: entry.rating.name,
      category: entry.rating.category,
      rating: entry.rating,
      ratingStatus: 'rated',
      splatPath: `demo:${entry.slug}`,
      upAxis: entry.upAxis,
      thumbPath: null,
      framePaths: [],
      isDemo: true,
      demoSlug: entry.slug,
      createdAt: now - entry.daysAgo * DAY,
    });
  }
  await updateSettings({ demoSeeded: true });
}
