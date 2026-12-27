import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  archiveExpiredTempLinks,
  batchUpdateTags,
  createFolder,
  deleteFolder,
  emptyTrash,
  findDuplicateGroups,
  mergeDuplicateGroup,
  moveFolder,
  moveLinksToFolder,
  NotABookmarkDB,
  saveLink,
  trashLinks,
} from '@/lib/db';
import { searchLinks, sortLinks } from '@/lib/search';

describe('Vault DB, folders, duplicates, temp expiry, search, and sorting', () => {
  let testDb: NotABookmarkDB;

  beforeEach(() => {
    testDb = new NotABookmarkDB(`test-vault-${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('detects canonical duplicates on save and supports intentional duplicate copy + merge', async () => {
    const first = await saveLink(
      {
        url: 'https://example.com/guide?utm_source=hn',
        title: 'First Guide',
        tags: ['reading', 'web'],
        note: 'Initial note',
      },
      testDb,
    );
    expect(first.alreadyExisted).toBe(false);

    const second = await saveLink(
      {
        url: 'https://www.example.com/guide/#intro',
        title: 'Duplicate Attempt',
      },
      testDb,
    );
    expect(second.alreadyExisted).toBe(true);
    expect(second.link.id).toBe(first.link.id);

    // Explicit separate copy for testing merge
    const copy = await saveLink(
      {
        url: 'https://example.com/guide',
        title: 'Second Copy',
        tags: ['reference'],
        note: 'Extra insight',
        allowDuplicate: true,
      },
      testDb,
    );
    expect(copy.alreadyExisted).toBe(false);

    const all = await testDb.links.toArray();
    const groups = findDuplicateGroups(all);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.items).toHaveLength(2);

    await mergeDuplicateGroup(first.link.id, [copy.link.id], testDb);
    const merged = await testDb.links.get(first.link.id);
    const trashedCopy = await testDb.links.get(copy.link.id);
    expect(merged?.tags).toEqual(['reading', 'web', 'reference']);
    expect(merged?.note).toContain('Initial note');
    expect(merged?.note).toContain('Extra insight');
    expect(trashedCopy?.deletedAt).not.toBeNull();
  });

  it('guards folder cycles and preserves links when deleting a folder', async () => {
    const parent = await createFolder('Work', null, testDb);
    const child = await createFolder('Docs', parent.id, testDb);

    // Moving parent inside its own child must be rejected
    const movedIntoCycle = await moveFolder(parent.id, child.id, testDb);
    expect(movedIntoCycle).toBe(false);

    const saved = await saveLink(
      { url: 'https://vitejs.dev', title: 'Vite', folderId: child.id },
      testDb,
    );

    await deleteFolder(child.id, testDb);
    const updatedLink = await testDb.links.get(saved.link.id);
    // Link moves safely up to parent folder instead of being orphaned/deleted
    expect(updatedLink?.folderId).toBe(parent.id);
  });

  it('auto-archives expired Temp links without deleting them', async () => {
    const now = Date.now();
    const expired = await saveLink(
      { url: 'https://temp-expired.example', title: 'Old Read', expiresAt: now - 10_000 },
      testDb,
    );
    const active = await saveLink(
      { url: 'https://temp-active.example', title: 'Fresh Read', expiresAt: now + 86_400_000 },
      testDb,
    );

    const archivedCount = await archiveExpiredTempLinks(now, testDb);
    expect(archivedCount).toBe(1);

    const expRow = await testDb.links.get(expired.link.id);
    const actRow = await testDb.links.get(active.link.id);
    expect(expRow?.archivedAt).not.toBeNull();
    expect(expRow?.deletedAt).toBeNull();
    expect(actRow?.archivedAt).toBeNull();
  });

  it('supports bulk move, batch tag add/remove, trash, and emptyTrash', async () => {
    const f = await createFolder('Reading', null, testDb);
    const a = await saveLink({ url: 'https://a.example', title: 'Alpha', tags: ['old'] }, testDb);
    const b = await saveLink({ url: 'https://b.example', title: 'Beta', tags: ['old'] }, testDb);

    await moveLinksToFolder([a.link.id, b.link.id], f.id, testDb);
    await batchUpdateTags([a.link.id, b.link.id], ['featured'], ['old'], testDb);

    const afterA = await testDb.links.get(a.link.id);
    expect(afterA?.folderId).toBe(f.id);
    expect(afterA?.tags).toEqual(['featured']);

    await trashLinks([a.link.id], testDb);
    const removed = await emptyTrash(testDb);
    expect(removed).toBe(1);
    expect(await testDb.links.get(a.link.id)).toBeUndefined();
    expect(await testDb.links.get(b.link.id)).toBeDefined();
  });

  it('searches across title, #tags, in:folder and sorts by title, url, and tags', async () => {
    const folder = await createFolder('Design', null, testDb);
    await saveLink(
      {
        url: 'https://zeta.example/system',
        title: 'Zeta Tokens',
        folderId: folder.id,
        tags: ['ui', 'css'],
      },
      testDb,
    );
    await saveLink(
      {
        url: 'https://alpha.example/docs',
        title: 'Alpha Handbook',
        folderId: null,
        tags: ['architecture'],
      },
      testDb,
    );
    await saveLink(
      {
        url: 'https://mid.example/no-tags',
        title: 'Middle Note',
        folderId: folder.id,
        tags: [],
      },
      testDb,
    );

    const links = await testDb.links.toArray();
    const folders = await testDb.folders.toArray();

    expect(searchLinks(links, '#css', folders).map((l) => l.title)).toEqual(['Zeta Tokens']);
    expect(searchLinks(links, 'in:design', folders)).toHaveLength(2);

    expect(sortLinks(links, 'title', 'asc').map((l) => l.title)).toEqual([
      'Alpha Handbook',
      'Middle Note',
      'Zeta Tokens',
    ]);
    expect(sortLinks(links, 'url', 'asc').map((l) => l.domain)).toEqual([
      'alpha.example',
      'mid.example',
      'zeta.example',
    ]);
    // Tags sort places tagged items alphabetically, untagged items at end
    expect(sortLinks(links, 'tags', 'asc').map((l) => l.title)).toEqual([
      'Alpha Handbook',
      'Zeta Tokens',
      'Middle Note',
    ]);
  });
});
