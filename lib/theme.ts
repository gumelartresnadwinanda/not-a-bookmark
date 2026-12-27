import type { ThemePreference } from './types';

export const THEME_STORAGE_KEY = 'nab-color-scheme';

export function resolveEffectiveTheme(preference: ThemePreference): 'light' | 'dark' {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyThemeToDocument(preference: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const metaContent = preference === 'system' ? 'light dark' : preference;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'color-scheme';
    document.head.appendChild(meta);
  }
  meta.content = metaContent;

  try {
    if (preference === 'system') {
      localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      localStorage.setItem(THEME_STORAGE_KEY, preference);
    }
  } catch {
    // Ignore storage quota / blocked errors
  }
}

export async function loadThemePreference(): Promise<ThemePreference> {
  try {
    if (typeof browser !== 'undefined' && browser.storage?.local) {
      const result = await browser.storage.local.get(THEME_STORAGE_KEY);
      const val = result[THEME_STORAGE_KEY];
      if (val === 'light' || val === 'dark' || val === 'system') {
        return val;
      }
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Ignore
  }

  return 'system';
}

export async function saveThemePreference(preference: ThemePreference): Promise<void> {
  applyThemeToDocument(preference);
  try {
    if (typeof browser !== 'undefined' && browser.storage?.local) {
      await browser.storage.local.set({ [THEME_STORAGE_KEY]: preference });
    }
  } catch {
    // Ignore
  }
  try {
    if (typeof browser !== 'undefined' && browser.runtime?.sendMessage) {
      await browser.runtime.sendMessage({ type: 'THEME_CHANGED', theme: preference });
    }
  } catch {
    // No listeners active
  }
}
