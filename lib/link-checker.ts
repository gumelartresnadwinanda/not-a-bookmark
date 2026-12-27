import { db, notifyVaultChanged, updateLinkHealth, type NotABookmarkDB } from './db';
import type { BrokenScanProgress, LinkHealthStatus, LinkItem } from './types';

export const SCAN_PROGRESS_KEY = 'nab-broken-scan-progress';
export const SCAN_CANCEL_KEY = 'nab-broken-scan-cancel';

const DEFAULT_TIMEOUT_MS = 8500;
const CONCURRENCY = 5;

export const INITIAL_SCAN_PROGRESS: BrokenScanProgress = {
  running: false,
  total: 0,
  checked: 0,
  brokenCount: 0,
  startedAt: null,
  completedAt: null,
};

async function saveProgress(progress: BrokenScanProgress): Promise<void> {
  try {
    if (typeof browser !== 'undefined' && browser.storage?.local) {
      await browser.storage.local.set({ [SCAN_PROGRESS_KEY]: progress });
    }
  } catch {
    // Ignore storage errors outside extension context
  }
}

export async function getScanProgress(): Promise<BrokenScanProgress> {
  try {
    if (typeof browser !== 'undefined' && browser.storage?.local) {
      const res = await browser.storage.local.get(SCAN_PROGRESS_KEY);
      if (res[SCAN_PROGRESS_KEY]) {
        return res[SCAN_PROGRESS_KEY] as BrokenScanProgress;
      }
    }
  } catch {
    // Fallback
  }
  return { ...INITIAL_SCAN_PROGRESS };
}

export async function requestCancelScan(): Promise<void> {
  try {
    if (typeof browser !== 'undefined' && browser.storage?.local) {
      await browser.storage.local.set({ [SCAN_CANCEL_KEY]: true });
    }
  } catch {
    // Ignore
  }
}

async function isScanCancelled(): Promise<boolean> {
  try {
    if (typeof browser !== 'undefined' && browser.storage?.local) {
      const res = await browser.storage.local.get(SCAN_CANCEL_KEY);
      return Boolean(res[SCAN_CANCEL_KEY]);
    }
  } catch {
    // Ignore
  }
  return false;
}

export interface CheckSingleResult {
  status: LinkHealthStatus;
  statusCode: number | null;
}

export async function checkSingleUrl(
  url: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<CheckSingleResult> {
  const attempt = async (method: 'HEAD' | 'GET'): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(url, {
        method,
        redirect: 'follow',
        cache: 'no-store',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let response = await attempt('HEAD');

    // Many servers disallow HEAD (405) or block it with 403/400/501 — verify with GET
    if (
      response.status === 405 ||
      response.status === 403 ||
      response.status === 400 ||
      response.status === 501
    ) {
      response = await attempt('GET');
    }

    const code = response.status;
    if (code >= 200 && code < 300) {
      return { status: response.redirected ? 'redirect' : 'ok', statusCode: code };
    }
    if (code >= 300 && code < 400) {
      return { status: 'redirect', statusCode: code };
    }
    // 401/403/429 often indicate paywalls, auth gates, or bot protection rather than dead pages
    if (code === 401 || code === 403 || code === 429) {
      return { status: 'ok', statusCode: code };
    }
    return { status: 'broken', statusCode: code };
  } catch {
    // Network error, DNS failure, TLS error, or timeout
    return { status: 'unreachable', statusCode: null };
  }
}

export async function runBrokenLinkScan(
  linkIds?: string[],
  database: NotABookmarkDB = db,
  fetchImpl: typeof fetch = fetch,
): Promise<BrokenScanProgress> {
  try {
    if (typeof browser !== 'undefined' && browser.storage?.local) {
      await browser.storage.local.set({ [SCAN_CANCEL_KEY]: false });
    }
  } catch {
    // Ignore
  }

  let targets: LinkItem[];
  if (linkIds && linkIds.length > 0) {
    targets = (await database.links.bulkGet(linkIds)).filter(
      (item): item is LinkItem => Boolean(item && !item.deletedAt),
    );
  } else {
    targets = await database.links
      .filter((item) => !item.deletedAt && !item.archivedAt)
      .toArray();
  }

  const progress: BrokenScanProgress = {
    running: true,
    total: targets.length,
    checked: 0,
    brokenCount: 0,
    startedAt: Date.now(),
    completedAt: null,
  };
  await saveProgress(progress);

  let cursor = 0;

  const worker = async () => {
    while (cursor < targets.length) {
      if (await isScanCancelled()) return;
      const index = cursor++;
      const item = targets[index];
      if (!item) return;

      const result = await checkSingleUrl(item.url, fetchImpl);
      await updateLinkHealth(item.id, result.status, result.statusCode, database);

      progress.checked++;
      if (result.status === 'broken' || result.status === 'unreachable') {
        progress.brokenCount++;
      }

      if (progress.checked % 3 === 0 || progress.checked === progress.total) {
        await saveProgress({ ...progress });
        notifyVaultChanged();
      }
    }
  };

  const workers = Array.from({ length: Math.min(CONCURRENCY, Math.max(1, targets.length)) }, () =>
    worker(),
  );
  await Promise.all(workers);

  progress.running = false;
  progress.completedAt = Date.now();
  await saveProgress({ ...progress });
  notifyVaultChanged();
  return progress;
}
