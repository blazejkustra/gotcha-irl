import { useEffect, useState } from 'react';
import { loadSettings, subscribeSettings, type Settings } from '@/lib/settings';

export function useSettings(): Settings | null {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    let active = true;
    void loadSettings().then((loaded) => {
      if (active) setSettings(loaded);
    });
    const unsubscribe = subscribeSettings(setSettings);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return settings;
}
