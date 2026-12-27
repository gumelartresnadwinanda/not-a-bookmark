import type { PageMetadata } from './types';
import { isRestrictedTabUrl, isSaveableUrl } from './url';

/**
 * Opens Chrome Side Panel or Firefox Sidebar cleanly across browsers.
 * Must be invoked directly from a user gesture (click, shortcut, context menu).
 */
export async function openSidePanel(windowId?: number): Promise<boolean> {
  // Firefox sidebarAction
  const firefoxSidebar = (
    globalThis as unknown as {
      browser?: { sidebarAction?: { open?: () => Promise<void> } };
    }
  ).browser?.sidebarAction;

  if (firefoxSidebar?.open) {
    try {
      await firefoxSidebar.open();
      return true;
    } catch {
      // Fallback below
    }
  }

  // Chrome / Edge sidePanel API
  const chromeSidePanel = (
    globalThis as unknown as {
      chrome?: { sidePanel?: { open?: (opts: { windowId: number }) => Promise<void> } };
    }
  ).chrome?.sidePanel;

  if (chromeSidePanel?.open) {
    try {
      let targetWindowId = windowId;
      if (targetWindowId === undefined) {
        const win = await browser.windows.getLastFocused();
        targetWindowId = win.id;
      }
      if (targetWindowId !== undefined) {
        await chromeSidePanel.open({ windowId: targetWindowId });
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Opens or focuses the full-page Not a Bookmark Dashboard tab.
 */
export async function openDashboardTab(hash?: string): Promise<void> {
  const baseUrl = browser.runtime.getURL('/dashboard.html');
  const fullUrl = hash ? `${baseUrl}${hash.startsWith('#') ? hash : `#${hash}`}` : baseUrl;

  const existingTabs = await browser.tabs.query({ url: `${baseUrl}*` });
  const existing = existingTabs[0];

  if (existing?.id !== undefined) {
    await browser.tabs.update(existing.id, {
      active: true,
      ...(hash ? { url: fullUrl } : {}),
    });
    if (existing.windowId !== undefined) {
      await browser.windows.update(existing.windowId, { focused: true });
    }
    return;
  }

  await browser.tabs.create({ url: fullUrl });
}

/**
 * Extracts title, description, OG image, and favicon from the active tab using scripting.
 * Falls back gracefully to basic tab properties on restricted pages.
 */
export async function extractTabMetadata(
  tab: { id?: number; url?: string; title?: string; favIconUrl?: string },
): Promise<PageMetadata> {
  const fallback: PageMetadata = {
    url: tab.url ?? '',
    title: tab.title ?? tab.url ?? '',
    description: '',
    imageUrl: '',
    faviconUrl: tab.favIconUrl ?? '',
  };

  if (!tab.id || !isSaveableUrl(tab.url) || isRestrictedTabUrl(tab.url)) {
    return fallback;
  }

  try {
    const results = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const getMeta = (selectors: string[]): string => {
          for (const sel of selectors) {
            const el = document.querySelector<HTMLMetaElement>(sel);
            const content = el?.getAttribute('content')?.trim();
            if (content) return content;
          }
          return '';
        };

        const resolveUrl = (raw: string): string => {
          if (!raw) return '';
          try {
            const u = new URL(raw, location.href);
            return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
          } catch {
            return '';
          }
        };

        const ogTitle = getMeta([
          'meta[property="og:title"]',
          'meta[name="twitter:title"]',
        ]);
        const description = getMeta([
          'meta[property="og:description"]',
          'meta[name="description"]',
          'meta[name="twitter:description"]',
        ]);
        const rawImage = getMeta([
          'meta[property="og:image"]',
          'meta[property="og:image:secure_url"]',
          'meta[name="twitter:image"]',
          'meta[name="twitter:image:src"]',
        ]);

        const iconSelectors = [
          'link[rel="icon"][sizes*="32"]',
          'link[rel="icon"][type="image/svg+xml"]',
          'link[rel="shortcut icon"]',
          'link[rel="icon"]',
          'link[rel="apple-touch-icon"]',
        ];
        let rawIcon = '';
        for (const sel of iconSelectors) {
          const el = document.querySelector<HTMLLinkElement>(sel);
          const href = el?.getAttribute('href')?.trim();
          if (href) {
            rawIcon = href;
            break;
          }
        }

        return {
          url: location.href,
          title: document.title.trim() || ogTitle || location.href,
          description: description.slice(0, 320),
          imageUrl: resolveUrl(rawImage),
          faviconUrl: resolveUrl(rawIcon),
        };
      },
    });

    const scraped = results?.[0]?.result as Partial<PageMetadata> | undefined;
    if (!scraped) return fallback;

    return {
      url: scraped.url || fallback.url,
      title: scraped.title || fallback.title,
      description: scraped.description || '',
      imageUrl: scraped.imageUrl || '',
      faviconUrl: scraped.faviconUrl || fallback.faviconUrl,
    };
  } catch {
    return fallback;
  }
}

export async function flashActionBadge(text: string, color: string): Promise<void> {
  try {
    await browser.action.setBadgeBackgroundColor({ color });
    await browser.action.setBadgeText({ text });
    await browser.alarms.create('nab-clear-badge', { delayInMinutes: 0.05 });
  } catch {
    // Ignore if action badge is unavailable
  }
}
