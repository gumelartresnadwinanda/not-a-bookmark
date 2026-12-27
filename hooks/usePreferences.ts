import { useCallback, useEffect, useState } from 'react';
import type { SortDirection, SortField, UiMode, ViewMode } from '@/lib/types';

export interface StoredUiPrefs {
  uiMode: UiMode;
  viewMode: ViewMode;
  sortField: SortField;
  sortDirection: SortDirection;
}

export const PREFS_KEY = 'nab-ui-prefs';

export const DEFAULT_PREFS: StoredUiPrefs = {
  uiMode: 'simple',
  viewMode: 'list',
  sortField: 'createdAt',
  sortDirection: 'desc',
};

export async function loadUiMode(): Promise<UiMode> {
  try {
    if (typeof browser !== 'undefined' && browser.storage?.local) {
      const result = await browser.storage.local.get(PREFS_KEY);
      const stored = result[PREFS_KEY] as Partial<StoredUiPrefs> | undefined;
      if (stored?.uiMode === 'simple' || stored?.uiMode === 'complex') {
        return stored.uiMode;
      }
    }
  } catch {
    // Fallback below
  }
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredUiPrefs>;
      if (parsed.uiMode === 'simple' || parsed.uiMode === 'complex') {
        return parsed.uiMode;
      }
    }
  } catch {
    // Ignore
  }
  return 'simple';
}

export function usePreferences() {
  const [prefs, setPrefs] = useState<StoredUiPrefs>(DEFAULT_PREFS);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (typeof browser !== 'undefined' && browser.storage?.local) {
          const result = await browser.storage.local.get(PREFS_KEY);
          if (active && result[PREFS_KEY]) {
            setPrefs({ ...DEFAULT_PREFS, ...(result[PREFS_KEY] as Partial<StoredUiPrefs>) });
            return;
          }
        }
      } catch {
        // Fallback to localStorage
      }
      try {
        const raw = localStorage.getItem(PREFS_KEY);
        if (active && raw) {
          setPrefs({ ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<StoredUiPrefs>) });
        }
      } catch {
        // Ignore
      }
    })();

    const onStorage = (e: StorageEvent) => {
      if (e.key === PREFS_KEY && e.newValue) {
        try {
          setPrefs({ ...DEFAULT_PREFS, ...(JSON.parse(e.newValue) as Partial<StoredUiPrefs>) });
        } catch {
          // Ignore malformed value
        }
      }
    };
    window.addEventListener('storage', onStorage);

    const onRuntimeMessage = (message: unknown) => {
      if (
        message &&
        typeof message === 'object' &&
        'type' in message &&
        (message as { type: unknown }).type === 'UI_MODE_CHANGED' &&
        'uiMode' in message
      ) {
        const nextMode = (message as unknown as { uiMode: UiMode }).uiMode;
        setPrefs((prev) => ({ ...prev, uiMode: nextMode }));
      }
    };

    try {
      browser?.runtime?.onMessage?.addListener(onRuntimeMessage);
    } catch {
      // Ignore outside extension runtime
    }

    return () => {
      active = false;
      window.removeEventListener('storage', onStorage);
      try {
        browser?.runtime?.onMessage?.removeListener(onRuntimeMessage);
      } catch {
        // Ignore
      }
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<StoredUiPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      try {
        if (typeof browser !== 'undefined' && browser.storage?.local) {
          void browser.storage.local.set({ [PREFS_KEY]: next });
        }
      } catch {
        // Ignore
      }
      if (patch.uiMode !== undefined) {
        try {
          if (typeof browser !== 'undefined' && browser.runtime?.sendMessage) {
            void browser.runtime
              .sendMessage({ type: 'UI_MODE_CHANGED', uiMode: patch.uiMode })
              .catch(() => {});
          }
        } catch {
          // Ignore
        }
      }
      return next;
    });
  }, []);

  return { prefs, updatePrefs };
}
