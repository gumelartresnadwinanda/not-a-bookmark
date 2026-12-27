import { describe, expect, it } from 'vitest';
import {
  canonicalizeUrl,
  extractDomain,
  formatDisplayUrl,
  isRestrictedTabUrl,
  isSaveableUrl,
} from '@/lib/url';

describe('URL canonicalization and helpers', () => {
  it('strips tracking params, hash fragments, trailing slash, and normalizes protocol/www', () => {
    const a = canonicalizeUrl(
      'http://www.Example.com/articles/vault/?utm_source=twitter&utm_medium=social&fbclid=123#comments',
    );
    const b = canonicalizeUrl('https://example.com/articles/vault');
    expect(a).toBe('https://example.com/articles/vault');
    expect(a).toBe(b);
  });

  it('preserves meaningful query parameters in deterministic sorted order', () => {
    const a = canonicalizeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42&si=abc123');
    const b = canonicalizeUrl('https://youtube.com/watch?t=42&v=dQw4w9WgXcQ&utm_campaign=share');
    expect(a).toBe('https://youtube.com/watch?t=42&v=dQw4w9WgXcQ');
    expect(a).toBe(b);
  });

  it('extracts clean domain and display URL', () => {
    expect(extractDomain('https://www.docs.rs/tokio/latest')).toBe('docs.rs');
    expect(formatDisplayUrl('https://www.docs.rs/tokio/latest/')).toBe('docs.rs/tokio/latest');
  });

  it('classifies saveable vs restricted browser URLs', () => {
    expect(isSaveableUrl('https://example.com')).toBe(true);
    expect(isSaveableUrl('http://localhost:3000')).toBe(true);
    expect(isSaveableUrl('chrome://extensions')).toBe(false);
    expect(isSaveableUrl('about:addons')).toBe(false);
    expect(isRestrictedTabUrl('chrome://settings')).toBe(true);
    expect(isRestrictedTabUrl('https://chromewebstore.google.com/detail/xyz')).toBe(true);
    expect(isRestrictedTabUrl('https://developer.mozilla.org')).toBe(false);
  });
});
