import { db, generateId, notifyVaultChanged, type NotABookmarkDB } from './db';
import type { Folder, LinkItem, NativeBookmarkPreview } from './types';
import { canonicalizeUrl, extractDomain, isSaveableUrl } from './url';

// Built-in Chrome & Firefox root container IDs that must NEVER be removed during eviction
const PROTECTED_ROOT_IDS = new Set([
  '0',
  '1',
  '2',
  '3',
  '4',
  'root________',
  'menu________',
  'toolbar_____',
  'unfiled_____',
  'mobile______',
]);

interface NativeNode {
  id: string;
  title: string;
  url?: string;
  dateAdded?: number;
  children?: NativeNode[];
  parentId?: string;
}

export async function previewNativeBookmarks(
  database: NotABookmarkDB = db,
): Promise<NativeBookmarkPreview> {
  if (typeof browser === 'undefined' || !browser.bookmarks?.getTree) {
    throw new Error('Browser bookmarks API is unavailable in this context.');
  }

  const tree = (await browser.bookmarks.getTree()) as NativeNode[];
  const existingLinks = await database.links.filter((l) => !l.deletedAt).toArray();
  const existingCanonical = new Set(existingLinks.map((l) => l.canonicalUrl));

  let totalBookmarks = 0;
  let totalFolders = 0;
  let alreadySavedCount = 0;
  let newCount = 0;
  const rootNames: string[] = [];

  const seenCanonical = new Set<string>();

  const walk = (node: NativeNode, depth: number) => {
    if (node.url) {
      if (!isSaveableUrl(node.url)) return;
      totalBookmarks++;
      const canonical = canonicalizeUrl(node.url);
      if (existingCanonical.has(canonical) || seenCanonical.has(canonical)) {
        alreadySavedCount++;
      } else {
        newCount++;
      }
      seenCanonical.add(canonical);
      return;
    }

    if (depth === 1 && node.title && node.children && node.children.length > 0) {
      rootNames.push(node.title);
    } else if (depth >= 2 && node.title) {
      totalFolders++;
    }

    if (node.children) {
      for (const child of node.children) {
        walk(child, depth + 1);
      }
    }
  };

  for (const root of tree) {
    walk(root, 0);
  }

  return {
    totalBookmarks,
    totalFolders,
    alreadySavedCount,
    newCount,
    rootNames,
  };
}

export interface NativeImportResult {
  foldersCreated: number;
  linksImported: number;
  linksSkipped: number;
  evictedCount: number;
  evictionErrors: number;
}

export async function importAndOptionallyEvictNativeBookmarks(
  options: {
    evictNative: boolean;
    preserveRootContainersAsFolders?: boolean;
  },
  database: NotABookmarkDB = db,
): Promise<NativeImportResult> {
  if (typeof browser === 'undefined' || !browser.bookmarks?.getTree) {
    throw new Error('Browser bookmarks API is unavailable in this context.');
  }

  const tree = (await browser.bookmarks.getTree()) as NativeNode[];
  const existingFolders = await database.folders.filter((f) => !f.deletedAt).toArray();
  const existingLinks = await database.links.filter((l) => !l.deletedAt).toArray();

  const folderMap = new Map<string, string>();
  for (const f of existingFolders) {
    folderMap.set(`${f.parentId ?? 'ROOT'}::${f.name.toLowerCase()}`, f.id);
  }
  const existingCanonical = new Set(existingLinks.map((l) => l.canonicalUrl));

  const newFolders: Folder[] = [];
  const newLinks: LinkItem[] = [];
  const nativeIdsToEvict: { id: string; isFolder: boolean }[] = [];

  let foldersCreated = 0;
  let linksImported = 0;
  let linksSkipped = 0;
  const now = Date.now();

  const getOrCreateFolder = (name: string, parentId: string | null): string => {
    const clean = name.trim() || 'Imported';
    const key = `${parentId ?? 'ROOT'}::${clean.toLowerCase()}`;
    const existingId = folderMap.get(key);
    if (existingId) return existingId;

    const id = generateId();
    folderMap.set(key, id);
    newFolders.push({
      id,
      name: clean,
      parentId,
      sortOrder: existingFolders.length + foldersCreated,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    foldersCreated++;
    return id;
  };

  const walk = (node: NativeNode, depth: number, targetParentFolderId: string | null) => {
    if (node.url) {
      if (isSaveableUrl(node.url)) {
        const canonicalUrl = canonicalizeUrl(node.url);
        if (existingCanonical.has(canonicalUrl)) {
          linksSkipped++;
        } else {
          existingCanonical.add(canonicalUrl);
          const createdAt = node.dateAdded && node.dateAdded > 0 ? node.dateAdded : now;
          newLinks.push({
            id: generateId(),
            url: node.url,
            canonicalUrl,
            domain: extractDomain(node.url),
            title: node.title?.trim() || extractDomain(node.url),
            description: '',
            note: '',
            faviconUrl: '',
            imageUrl: '',
            folderId: targetParentFolderId,
            tags: [],
            expiresAt: null,
            archivedAt: null,
            deletedAt: null,
            linkStatus: 'unchecked',
            statusCode: null,
            lastCheckedAt: null,
            createdAt,
            updatedAt: createdAt,
          });
          linksImported++;
        }
        if (!PROTECTED_ROOT_IDS.has(node.id)) {
          nativeIdsToEvict.push({ id: node.id, isFolder: false });
        }
      }
      return;
    }

    let nextParentId = targetParentFolderId;
    if (depth === 1 && options.preserveRootContainersAsFolders && node.title && node.children?.length) {
      nextParentId = getOrCreateFolder(node.title, null);
    } else if (depth >= 2 && node.title) {
      nextParentId = getOrCreateFolder(node.title, targetParentFolderId);
    }

    if (node.children) {
      for (const child of node.children) {
        walk(child, depth + 1, nextParentId);
      }
    }

    // Queue non-root folders after children so bottom-up cleanup is clean
    if (depth >= 2 && !PROTECTED_ROOT_IDS.has(node.id)) {
      nativeIdsToEvict.push({ id: node.id, isFolder: true });
    }
  };

  for (const root of tree) {
    walk(root, 0, null);
  }

  await database.transaction('rw', database.folders, database.links, async () => {
    if (newFolders.length > 0) await database.folders.bulkPut(newFolders);
    if (newLinks.length > 0) await database.links.bulkPut(newLinks);
  });

  notifyVaultChanged();

  let evictedCount = 0;
  let evictionErrors = 0;

  if (options.evictNative) {
    // Remove individual bookmark leaves first, then empty folders
    const leaves = nativeIdsToEvict.filter((item) => !item.isFolder);
    const folders = nativeIdsToEvict.filter((item) => item.isFolder);

    for (const leaf of leaves) {
      try {
        await browser.bookmarks.remove(leaf.id);
        evictedCount++;
      } catch {
        evictionErrors++;
      }
    }

    for (const folder of folders) {
      try {
        // Only remove if empty or contains no non-http bookmarklets we didn't import
        const subtree = (await browser.bookmarks.getChildren(folder.id)) as NativeNode[];
        if (subtree.length === 0) {
          await browser.bookmarks.removeTree(folder.id);
        }
      } catch {
        // Folder may already have been removed or protected
      }
    }
  }

  return {
    foldersCreated,
    linksImported,
    linksSkipped,
    evictedCount,
    evictionErrors,
  };
}
