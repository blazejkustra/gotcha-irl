import { useCallback, useEffect, useState } from 'react';
import { getItem, listItems, subscribeItems, type Item } from '@/lib/items';

export function useItems(): { items: Item[] | null; error: Error | null; reload: () => void } {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const reload = useCallback(() => {
    listItems().then(
      (loaded) => {
        setItems(loaded);
        setError(null);
      },
      (failure: Error) => setError(failure),
    );
  }, []);
  useEffect(() => {
    reload();
    return subscribeItems(reload);
  }, [reload]);
  return { items, error, reload };
}

export function useItem(id: string | undefined): { item: Item | null | undefined } {
  const [item, setItem] = useState<Item | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    const load = () => {
      getItem(id).then(setItem, () => setItem(null));
    };
    load();
    return subscribeItems(load);
  }, [id]);
  return { item };
}
