const TRACKING_PARAM_PREFIXES = ['utm_', 'mc_', 'pk_', 'mtm_', 'vero_', 'oly_'];

const TRACKING_PARAM_EXACT = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'dclid',
  'msclkid',
  'twclid',
  'yclid',
  'igshid',
  'si',
  'ref',
  'ref_src',
  'ref_url',
  'referrer',
  'source',
  'spm',
  'scid',
  'hsenc',
  'hsmi',
  'mkt_tok',
  'trk',
  'trkinfo',
  'li_fat_id',
  'feature',
  '_hsenc',
  '_hsmi',
  '_ga',
  '_gl',
  's_cid',
  'icid',
  'ncid',
  'rb_clickid',
]);

function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  if (TRACKING_PARAM_EXACT.has(lower)) return true;
  return TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/**
 * Produces a normalized URL key for smart duplicate detection:
 * - Lowercases protocol & hostname, normalizes http -> https for comparison
 * - Strips default ports (:80, :443) and leading www.
 * - Strips #hash fragments
 * - Strips known tracking query params (utm_*, fbclid, gclid, ref, etc.)
 * - Keeps meaningful query params (?v=, ?id=, ?q=, etc.) sorted deterministically
 * - Trims trailing slashes on non-root paths
 */
export function canonicalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    try {
      parsed = new URL(`https://${trimmed}`);
    } catch {
      return trimmed.toLowerCase();
    }
  }

  const protocol = parsed.protocol.toLowerCase();
  const isHttp = protocol === 'http:' || protocol === 'https:';
  const normalizedProtocol = isHttp ? 'https:' : protocol;

  let host = parsed.hostname.toLowerCase();
  if (isHttp && host.startsWith('www.')) {
    host = host.slice(4);
  }

  const port =
    parsed.port &&
    !((protocol === 'http:' && parsed.port === '80') ||
      (protocol === 'https:' && parsed.port === '443'))
      ? `:${parsed.port}`
      : '';

  let pathname = parsed.pathname.replace(/\/{2,}/g, '/');
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }
  if (!pathname) pathname = '/';

  const keptParams: [string, string][] = [];
  parsed.searchParams.forEach((value, key) => {
    if (!isTrackingParam(key)) {
      keptParams.push([key, value]);
    }
  });
  keptParams.sort(([aKey, aVal], [bKey, bVal]) => {
    const keyCmp = aKey.localeCompare(bKey);
    return keyCmp !== 0 ? keyCmp : aVal.localeCompare(bVal);
  });

  const search = new URLSearchParams(keptParams).toString();
  const querySuffix = search ? `?${search}` : '';

  return `${normalizedProtocol}//${host}${port}${pathname}${querySuffix}`;
}

export function extractDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase().replace(/^www\./, '') || parsed.protocol.replace(/:$/, '');
  } catch {
    return 'link';
  }
}

export function formatDisplayUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '');
    const query = parsed.search;
    return `${host}${path}${query}`;
  } catch {
    return rawUrl;
  }
}

export function isSaveableUrl(url: string | undefined | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isRestrictedTabUrl(url: string | undefined | null): boolean {
  if (!url) return true;
  const lower = url.toLowerCase();
  return (
    lower.startsWith('chrome://') ||
    lower.startsWith('chrome-extension://') ||
    lower.startsWith('edge://') ||
    lower.startsWith('about:') ||
    lower.startsWith('moz-extension://') ||
    lower.startsWith('view-source:') ||
    lower.startsWith('https://chromewebstore.google.com') ||
    lower.startsWith('https://chrome.google.com/webstore') ||
    lower.startsWith('https://addons.mozilla.org')
  );
}
