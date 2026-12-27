import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  exportToJson,
  exportToNetscapeHtml,
  importFromJson,
  importFromNetscapeHtml,
} from '@/lib/backup';
import { createFolder, NotABookmarkDB, saveLink } from '@/lib/db';
import { checkSingleUrl } from '@/lib/link-checker';

describe('JSON/HTML backup roundtrip and broken link checker', () => {
  let sourceDb: NotABookmarkDB;
  let targetDb: NotABookmarkDB;

  beforeEach(() => {
    sourceDb = new NotABookmarkDB(`test-src-${Math.random().toString(36).slice(2)}`);
    targetDb = new NotABookmarkDB(`test-dst-${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await sourceDb.delete();
    await targetDb.delete();
  });

  it('roundtrips folders, links, tags, and notes via JSON backup', async () => {
    const dev = await createFolder('Engineering', null, sourceDb);
    const rust = await createFolder('Rust', dev.id, sourceDb);
    await saveLink(
      {
        url: 'https://doc.rust-lang.org/book/',
        title: 'The Rust Book',
        folderId: rust.id,
        tags: ['rust', 'systems'],
        note: 'Chapter 10 lifetimes',
      },
      sourceDb,
    );

    const json = await exportToJson(sourceDb);
    const summary = await importFromJson(json, 'merge', targetDb);
    expect(summary.foldersAdded).toBe(2);
    expect(summary.linksAdded).toBe(1);

    const restoredLinks = await targetDb.links.toArray();
    expect(restoredLinks[0]?.title).toBe('The Rust Book');
    expect(restoredLinks[0]?.tags).toEqual(['rust', 'systems']);
    expect(restoredLinks[0]?.note).toBe('Chapter 10 lifetimes');
  });

  it('roundtrips nested folders, tags, and notes via Netscape Bookmarks HTML', async () => {
    const f = await createFolder('Research', null, sourceDb);
    await saveLink(
      {
        url: 'https://developer.mozilla.org/en-US/docs/Web/HTML/Element/dialog',
        title: 'MDN Dialog',
        folderId: f.id,
        tags: ['html', 'a11y'],
        note: 'Native modal patterns',
      },
      sourceDb,
    );

    const html = await exportToNetscapeHtml(sourceDb);
    expect(html).toContain('<!DOCTYPE NETSCAPE-Bookmark-file-1>');
    expect(html).toContain('TAGS="html,a11y"');

    const summary = await importFromNetscapeHtml(html, targetDb);
    expect(summary.foldersAdded).toBe(1);
    expect(summary.linksAdded).toBe(1);

    const imported = await targetDb.links.toArray();
    expect(imported[0]?.title).toBe('MDN Dialog');
    expect(imported[0]?.tags).toEqual(['html', 'a11y']);
    expect(imported[0]?.note).toBe('Native modal patterns');
    expect(imported[0]?.folderId).not.toBeNull();
  });

  it('classifies HTTP status codes and falls back from HEAD 405 to GET', async () => {
    const mockFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        return new Response(null, { status: 405 });
      }
      return new Response('ok', { status: 200 });
    });

    const okRes = await checkSingleUrl('https://example.com', mockFetch as unknown as typeof fetch);
    expect(okRes).toEqual({ status: 'ok', statusCode: 200 });
    expect(mockFetch).toHaveBeenCalledTimes(2);

    const brokenFetch = vi.fn(async () => new Response('not found', { status: 404 }));
    const brokenRes = await checkSingleUrl(
      'https://example.com/missing',
      brokenFetch as unknown as typeof fetch,
    );
    expect(brokenRes).toEqual({ status: 'broken', statusCode: 404 });

    const offlineFetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const offlineRes = await checkSingleUrl(
      'https://does-not-exist.invalid',
      offlineFetch as unknown as typeof fetch,
    );
    expect(offlineRes).toEqual({ status: 'unreachable', statusCode: null });
  });
});
