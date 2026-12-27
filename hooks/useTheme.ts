import { useCallback, useEffect, useState } from 'react';
import {
  applyThemeToDocument,
  loadThemePreference,
  resolveEffectiveTheme,
  saveThemePreference,
  THEME_STORAGE_KEY,
} from '@/lib/theme';
import type { ThemePreference } from '@/lib/types';

export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(() =>
    resolveEffectiveTheme('system'),
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      const loaded = await loadThemePreference();
      if (!active) return;
      setPreference(loaded);
      applyThemeToDocument(loaded);
    })();

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMqChange = () => {
      setSystemTheme(mq.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onMqChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY) {
        const next: ThemePreference =
          e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'system';
        setPreference(next);
        applyThemeToDocument(next);
      }
    };
    window.addEventListener('storage', onStorage);

    const onRuntimeMessage = (message: unknown) => {
      if (
        message &&
        typeof message === 'object' &&
        'type' in message &&
        (message as { type: unknown }).type === 'THEME_CHANGED' &&
        'theme' in message
      ) {
        const next = (message as unknown as { theme: ThemePreference }).theme;
        setPreference(next);
        applyThemeToDocument(next);
      }
    };

    try {
      browser?.runtime?.onMessage?.addListener(onRuntimeMessage);
    } catch {
      // Ignore outside extension runtime
    }

    return () => {
      active = false;
      mq.removeEventListener('change', onMqChange);
      window.removeEventListener('storage', onStorage);
      try {
        browser?.runtime?.onMessage?.removeListener(onRuntimeMessage);
      } catch {
        // Ignore
      }
    };
  }, []);

  const setTheme = useCallback(async (next: ThemePreference) => {
    setPreference(next);
    await saveThemePreference(next);
  }, []);

  const effectiveTheme = preference === 'system' ? systemTheme : preference;

  return {
    preference,
    effectiveTheme,
    systemTheme,
    setTheme,
  };
}
