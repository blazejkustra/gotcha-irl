import { useEffect, useState } from 'react';
import { demoEntry } from '@/lib/demoCatalog';
import { storedFile } from '@/lib/files';
import type { Item } from '@/lib/items';
import { localUriForModule } from '@/render/loadSplat';

export function useDemoSplatUri(slug: string | null | undefined): string | undefined {
  const [resolved, setResolved] = useState<{ slug: string; uri: string }>();
  const entry = demoEntry(slug);
  useEffect(() => {
    if (!entry) return;
    let active = true;
    void localUriForModule(entry.splat).then((uri) => {
      if (active) setResolved({ slug: entry.slug, uri });
    });
    return () => {
      active = false;
    };
  }, [entry]);
  return resolved && resolved.slug === entry?.slug ? resolved.uri : undefined;
}

export function useSplatUri(item: Pick<Item, 'isDemo' | 'demoSlug' | 'splatPath'> | null | undefined) {
  const demoUri = useDemoSplatUri(item?.isDemo ? item.demoSlug : null);
  if (!item) return undefined;
  if (item.isDemo) return demoUri;
  return storedFile(item.splatPath).uri;
}
