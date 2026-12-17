import type { ImageSourcePropType } from 'react-native';
import { demoEntry } from './demoCatalog';
import { storedFile } from './files';
import type { Item } from './items';

export function thumbSource(item: Pick<Item, 'isDemo' | 'demoSlug' | 'thumbPath'>): ImageSourcePropType | null {
  const entry = item.isDemo ? demoEntry(item.demoSlug) : undefined;
  if (entry) return entry.thumb;
  if (item.thumbPath) return { uri: storedFile(item.thumbPath).uri };
  return null;
}
