import {
  archiveExpiredTempLinks,
  getVaultSnapshot,
  saveLink,
} from '@/lib/db';
import {
  extractTabMetadata,
  flashActionBadge,
  openDashboardTab,
  openSidePanel,
} from '@/lib/browser-actions';
import {
  getScanProgress,
  requestCancelScan,
  runBrokenLinkScan,
} from '@/lib/link-checker';
import type { ExtensionMessage } from '@/lib/messaging';
import { loadThemePreference } from '@/lib/theme';
import { PREFS_KEY, type StoredUiPrefs } from '@/hooks/usePreferences';
import type { UiMode } from '@/lib/types';
import { isRestrictedTabUrl, isSaveableUrl } from '@/lib/url';

const EXPIRE_ALARM_NAME = 'nab-expire-temp-links';
const CLEAR_BADGE_ALARM_NAME = 'nab-clear-badge';
const MENU_SAVE_PAGE = 'nab-save-page';
const MENU_SAVE_LINK = 'nab-save-link';
const MENU_OPEN_SIDE_PANEL = 'nab-open-side-panel';
const MENU_OPEN_DASHBOARD = 'nab-open-dashboard';

async function setupContextMenus(): Promise<void> {
  try {
    await browser.contextMenus.removeAll();
    browser.contextMenus.create({
      id: MENU_SAVE_PAGE,
      title: 'Save page to Not a Bookmark',
      contexts: ['page'],
    });
    browser.contextMenus.create({
      id: MENU_SAVE_LINK,
      title: 'Save link to Not a Bookmark',
      contexts: ['link'],
    });
    browser.contextMenus.create({
      id: MENU_OPEN_SIDE_PANEL,
      title: 'Open Not a Bookmark Side Panel',
      contexts: ['page', 'action'],
    });
    browser.contextMenus.create({
      id: MENU_OPEN_DASHBOARD,
      title: 'Open Not a Bookmark Dashboard',
      contexts: ['page', 'action'],
    });
  } catch (error) {
    console.warn('[Not a Bookmark] Failed to setup context menus:', error);
  }
}

async function setupAlarms(): Promise<void> {
  try {
    const existing = await browser.alarms.get(EXPIRE_ALARM_NAME);
    if (!existing) {
      await browser.alarms.create(EXPIRE_ALARM_NAME, {
        delayInMinutes: 1,
        periodInMinutes: 15,
      });
    }
  } catch (error) {
    console.warn('[Not a Bookmark] Failed to register alarms:', error);
  }
}

async function showPageToast(
  tabId: number | undefined,
  title: string,
  subtitle?: string,
  variant: 'saved' | 'existing' | 'error' = 'saved',
): Promise<boolean> {
  if (tabId === undefined) return false;
  try {
    await browser.tabs.sendMessage(tabId, {
      type: 'SHOW_TOAST',
      title,
      subtitle,
      variant,
    } satisfies ExtensionMessage);
    return true;
  } catch {
    return false;
  }
}

async function quickSaveActiveTab(tab?: {
  id?: number;
  url?: string;
  title?: string;
  favIconUrl?: string;
}): Promise<void> {
  let activeTab = tab;
  if (!activeTab) {
    const [queried] = await browser.tabs.query({ active: true, currentWindow: true });
    activeTab = queried;
  }

  if (!activeTab || !isSaveableUrl(activeTab.url)) {
    const toasted = await showPageToast(
      activeTab?.id,
      'Cannot save this browser page',
      'Only http and https pages can be saved.',
      'error',
    );
    if (!toasted) {
      await flashActionBadge('!', '#C4501B');
    }
    return;
  }

  const meta = await extractTabMetadata(activeTab);
  const result = await saveLink({
    url: meta.url,
    title: meta.title,
    description: meta.description,
    imageUrl: meta.imageUrl,
    faviconUrl: meta.faviconUrl,
    folderId: null,
  });

  const toastTitle = result.alreadyExisted
    ? result.wasRestoredFromArchiveOrTrash
      ? 'Restored to Not a Bookmark'
      : 'Already in Not a Bookmark'
    : 'Saved to Not a Bookmark';

  const toasted = await showPageToast(
    activeTab.id,
    toastTitle,
    result.link.title,
    result.alreadyExisted ? 'existing' : 'saved',
  );

  if (!toasted) {
    await flashActionBadge(result.alreadyExisted ? '•' : '✓', '#2E7D5B');
  }
}

async function triggerCommandPalette(): Promise<void> {
  const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });

  if (!activeTab?.id || isRestrictedTabUrl(activeTab.url)) {
    await openDashboardTab('#palette');
    return;
  }

  try {
    await browser.tabs.sendMessage(activeTab.id, {
      type: 'TOGGLE_PALETTE',
    } satisfies ExtensionMessage);
  } catch {
    // Content script may not be loaded on a tab opened before install/reload; fallback to dashboard palette
    await openDashboardTab('#palette');
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void (async () => {
      await setupContextMenus();
      await setupAlarms();
      await archiveExpiredTempLinks();
    })();
  });

  browser.runtime.onStartup.addListener(() => {
    void (async () => {
      await setupAlarms();
      await archiveExpiredTempLinks();
    })();
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === EXPIRE_ALARM_NAME) {
      void archiveExpiredTempLinks();
    } else if (alarm.name === CLEAR_BADGE_ALARM_NAME) {
      void browser.action.setBadgeText({ text: '' }).catch(() => {});
    }
  });

  browser.commands.onCommand.addListener((command, tab) => {
    if (command === 'open-command-palette') {
      void triggerCommandPalette();
    } else if (command === 'quick-save-page') {
      void quickSaveActiveTab(tab);
    } else if (command === 'open-side-panel') {
      // Call openSidePanel synchronously with tab.windowId to preserve the user gesture
      void openSidePanel(tab?.windowId);
    }
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === MENU_OPEN_SIDE_PANEL) {
      void openSidePanel(tab?.windowId);
      return;
    }

    if (info.menuItemId === MENU_OPEN_DASHBOARD) {
      void openDashboardTab();
      return;
    }

    if (info.menuItemId === MENU_SAVE_PAGE) {
      void quickSaveActiveTab(tab);
      return;
    }

    if (info.menuItemId === MENU_SAVE_LINK && info.linkUrl) {
      void (async () => {
        if (!isSaveableUrl(info.linkUrl)) {
          await showPageToast(
            tab?.id,
            'Cannot save this link',
            'Only http and https links can be saved.',
            'error',
          );
          return;
        }
        const res = await saveLink({
          url: info.linkUrl,
          title: info.selectionText?.trim() || info.linkUrl,
          folderId: null,
        });
        const toasted = await showPageToast(
          tab?.id,
          res.alreadyExisted ? 'Already in Not a Bookmark' : 'Link saved to Not a Bookmark',
          res.link.title,
          res.alreadyExisted ? 'existing' : 'saved',
        );
        if (!toasted) {
          await flashActionBadge('✓', '#2E7D5B');
        }
      })();
    }
  });

  browser.runtime.onMessage.addListener((rawMessage, sender, sendResponse) => {
    const message = rawMessage as ExtensionMessage | undefined;
    if (!message || typeof message !== 'object' || !('type' in message)) {
      return undefined;
    }

    // Handle side panel synchronously if triggered from a user gesture inside content/popup
    if (message.type === 'OPEN_SIDE_PANEL') {
      const windowId = sender.tab?.windowId;
      void (async () => {
        const opened = await openSidePanel(windowId);
        if (!opened) {
          await openDashboardTab();
        }
        sendResponse({ ok: true, opened });
      })();
      return true;
    }

    switch (message.type) {
      case 'GET_PALETTE_DATA': {
        void (async () => {
          await archiveExpiredTempLinks();
          const [snapshot, theme, storedPrefs] = await Promise.all([
            getVaultSnapshot(),
            loadThemePreference(),
            browser.storage.local.get(PREFS_KEY).catch(() => ({} as Record<string, unknown>)),
          ]);
          const prefsObj = storedPrefs[PREFS_KEY] as Partial<StoredUiPrefs> | undefined;
          const uiMode: UiMode = prefsObj?.uiMode === 'complex' ? 'complex' : 'simple';
          sendResponse({
            links: snapshot.links.filter((l) => !l.deletedAt && !l.archivedAt),
            folders: snapshot.folders.filter((f) => !f.deletedAt),
            theme,
            uiMode,
          });
        })();
        return true;
      }

      case 'SAVE_LINK_FROM_CONTENT': {
        void (async () => {
          const result = await saveLink(message.input);
          sendResponse(result);
        })();
        return true;
      }

      case 'OPEN_URL': {
        void (async () => {
          if (message.newTab) {
            await browser.tabs.create({ url: message.url });
          } else if (sender.tab?.id !== undefined) {
            await browser.tabs.update(sender.tab.id, { url: message.url });
          } else {
            const [active] = await browser.tabs.query({ active: true, currentWindow: true });
            if (active?.id !== undefined) {
              await browser.tabs.update(active.id, { url: message.url });
            } else {
              await browser.tabs.create({ url: message.url });
            }
          }
          sendResponse({ ok: true });
        })();
        return true;
      }

      case 'OPEN_DASHBOARD': {
        void (async () => {
          await openDashboardTab(message.hash);
          sendResponse({ ok: true });
        })();
        return true;
      }

      case 'START_BROKEN_SCAN': {
        void (async () => {
          const current = await getScanProgress();
          if (current.running) {
            sendResponse(current);
            return;
          }
          // Kick off scan without blocking message channel timeout, return initial running status
          void runBrokenLinkScan(message.linkIds);
          sendResponse({
            running: true,
            total: message.linkIds?.length ?? 0,
            checked: 0,
            brokenCount: 0,
            startedAt: Date.now(),
            completedAt: null,
          });
        })();
        return true;
      }

      case 'CANCEL_BROKEN_SCAN': {
        void (async () => {
          await requestCancelScan();
          sendResponse({ ok: true });
        })();
        return true;
      }

      case 'GET_BROKEN_SCAN_PROGRESS': {
        void (async () => {
          const progress = await getScanProgress();
          sendResponse(progress);
        })();
        return true;
      }

      default:
        return undefined;
    }
  });
});
