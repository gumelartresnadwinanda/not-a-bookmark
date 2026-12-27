export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._/-]/g, '')
    .slice(0, 40);
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = normalizeTag(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diffMs = now - timestamp;
  const absSec = Math.floor(Math.abs(diffMs) / 1000);
  if (absSec < 45) return 'Just now';
  const mins = Math.floor(absSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: new Date(timestamp).getFullYear() !== new Date(now).getFullYear() ? 'numeric' : undefined,
  });
}

export function formatExpiryCountdown(expiresAt: number, now = Date.now()): string {
  const diffMs = expiresAt - now;
  if (diffMs <= 0) return 'Expiring soon';
  const hours = Math.ceil(diffMs / (1000 * 60 * 60));
  if (hours < 24) return `${hours}h left`;
  const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return `${days}d left`;
}

export const DAYS_7_MS = 7 * 24 * 60 * 60 * 1000;
export const DAYS_30_MS = 30 * 24 * 60 * 60 * 1000;
