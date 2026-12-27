import Dexie, { type EntityTable } from 'dexie';
import type {
  Folder,
  LinkHealthStatus,
  LinkItem,
  SaveLinkInput,
  SaveLinkResult,
  VaultSnapshot,
} from './types';
import { canonicalizeUrl, extractDomain } from './url';
import { normalizeTags } from './format';

export class NotABookmarkDB extends Dexie {
  links!: EntityTable<LinkItem, 'id'>;
  folders!: EntityTable<Folder, 'id'>;

  constructor(name = 'not-a-bookmark-vault') {
    super(name);
    this.version(1).stores({
      links:
        'id, canonicalUrl, domain, folderId, *tags, expiresAt, archivedAt, deletedAt, linkStatus, createdAt, updatedAt',
      folders: 'id, parentId, sortOrder, deletedAt, updatedAt',
    });
  }
}

export const db = new NotABookmarkDB();

const CHANNEL_NAME = 'not-a-bookmark-db-sync';
let broadcastChannel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!broadcastChannel) {
    try {
      broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return broadcastChannel;
}

export function notifyVaultChanged(): void {
  try {
    getChannel()?.postMessage({ type: 'DB_CHANGED', ts: Date.now() });
  } catch {
    // Ignore channel errors
  }
  try {
    if (typeof browser !== 'undefined' && browser.runtime?.sendMessage) {
      void browser.runtime.sendMessage({ type: 'DB_CHANGED' }).catch(() => {});
    }
  } catch {
    // No active extension listeners
  }
}

export function subscribeVaultChanges(listener: () => void): () => void {
  const cleanups: (() => void)[] = [];

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      const onMessage = () => listener();
      ch.addEventListener('message', onMessage);
      cleanups.push(() => {
        ch.removeEventListener('message', onMessage);
        ch.close();
      });
    } catch {
      // Ignore
    }
  }

  try {
    if (typeof browser !== 'undefined' && browser.runtime?.onMessage) {
      const onRuntimeMessage = (message: unknown) => {
        if (
          message &&
          typeof message === 'object' &&
          'type' in message &&
          (message as { type: string }).type === 'DB_CHANGED'
        ) {
          listener();
        }
      };
      browser.runtime.onMessage.addListener(onRuntimeMessage);
      cleanups.push(() => browser.runtime.onMessage.removeListener(onRuntimeMessage));
    }
  } catch {
    // Not in extension runtime (e.g. unit tests)
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getVaultSnapshot(database: NotABookmarkDB = db): Promise<VaultSnapshot> {
  const [links, folders] = await Promise.all([
    database.links.toArray(),
    database.folders.orderBy('sortOrder').toArray(),
  ]);
  return { links, folders };
}

export async function findActiveLinkByUrl(
  url: string,
  database: NotABookmarkDB = db,
): Promise<LinkItem | undefined> {
  const canonicalUrl = canonicalizeUrl(url);
  if (!canonicalUrl) return undefined;
  const matches = await database.links.where('canonicalUrl').equals(canonicalUrl).toArray();
  // Prefer an active (non-deleted, non-archived) link first, then archived, then trashed
  return (
    matches.find((item) => !item.deletedAt && !item.archivedAt) ??
    matches.find((item) => !item.deletedAt) ??
    matches[0]
  );
}

export async function saveLink(
  input: SaveLinkInput,
  database: NotABookmarkDB = db,
): Promise<SaveLinkResult> {
  const now = Date.now();
  const cleanUrl = input.url.trim();
  const canonicalUrl = canonicalizeUrl(cleanUrl);
  const domain = extractDomain(cleanUrl);

  if (!input.allowDuplicate) {
    const existing = await findActiveLinkByUrl(cleanUrl, database);
    if (existing) {
      let wasRestoredFromArchiveOrTrash = false;
      const updates: Partial<LinkItem> = {};
      if (existing.deletedAt || existing.archivedAt) {
        updates.deletedAt = null;
        updates.archivedAt = null;
        updates.updatedAt = now;
        wasRestoredFromArchiveOrTrash = true;
      }
      if (!existing.imageUrl && input.imageUrl) {
        updates.imageUrl = input.imageUrl;
      }
      if (!existing.description && input.description) {
        updates.description = input.description;
      }
      if (!existing.faviconUrl && input.faviconUrl) {
        updates.faviconUrl = input.faviconUrl;
      }

      if (Object.keys(updates).length > 0) {
        await database.links.update(existing.id, updates);
        const updated = (await database.links.get(existing.id)) ?? { ...existing, ...updates };
        notifyVaultChanged();
        return {
          link: updated,
          alreadyExisted: true,
          wasRestoredFromArchiveOrTrash,
        };
      }

      return {
        link: existing,
        alreadyExisted: true,
        wasRestoredFromArchiveOrTrash: false,
      };
    }
  }

  const link: LinkItem = {
    id: generateId(),
    url: cleanUrl,
    canonicalUrl,
    domain,
    title: input.title?.trim() || domain || cleanUrl,
    description: input.description?.trim() || '',
    note: input.note?.trim() || '',
    faviconUrl: input.faviconUrl?.trim() || '',
    imageUrl: input.imageUrl?.trim() || '',
    folderId: input.folderId ?? null,
    tags: normalizeTags(input.tags ?? []),
    expiresAt: input.expiresAt ?? null,
    archivedAt: null,
    deletedAt: null,
    linkStatus: 'unchecked',
    statusCode: null,
    lastCheckedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  await database.links.add(link);
  notifyVaultChanged();
  return {
    link,
    alreadyExisted: false,
    wasRestoredFromArchiveOrTrash: false,
  };
}

export async function updateLink(
  id: string,
  patch: Partial<
    Pick<
      LinkItem,
      | 'title'
      | 'url'
      | 'description'
      | 'note'
      | 'folderId'
      | 'tags'
      | 'expiresAt'
      | 'faviconUrl'
      | 'imageUrl'
      | 'archivedAt'
      | 'deletedAt'
      | 'linkStatus'
      | 'statusCode'
      | 'lastCheckedAt'
    >
  >,
  database: NotABookmarkDB = db,
): Promise<LinkItem | undefined> {
  const existing = await database.links.get(id);
  if (!existing) return undefined;

  const updates: Partial<LinkItem> = {
    ...patch,
    updatedAt: Date.now(),
  };

  if (patch.url !== undefined) {
    const trimmed = patch.url.trim();
    updates.url = trimmed;
    updates.canonicalUrl = canonicalizeUrl(trimmed);
    updates.domain = extractDomain(trimmed);
  }
  if (patch.tags !== undefined) {
    updates.tags = normalizeTags(patch.tags);
  }
  if (patch.title !== undefined) {
    updates.title = patch.title.trim() || existing.domain || existing.url;
  }

  await database.links.update(id, updates);
  notifyVaultChanged();
  return database.links.get(id);
}

export async function moveLinksToFolder(
  linkIds: string[],
  folderId: string | null,
  database: NotABookmarkDB = db,
): Promise<void> {
  if (linkIds.length === 0) return;
  const now = Date.now();
  await database.transaction('rw', database.links, async () => {
    for (const id of linkIds) {
      await database.links.update(id, { folderId, updatedAt: now });
    }
  });
  notifyVaultChanged();
}

export async function batchUpdateTags(
  linkIds: string[],
  addTags: string[],
  removeTags: string[] = [],
  database: NotABookmarkDB = db,
): Promise<void> {
  if (linkIds.length === 0) return;
  const normalizedAdd = normalizeTags(addTags);
  const normalizedRemove = new Set(normalizeTags(removeTags));
  const now = Date.now();

  await database.transaction('rw', database.links, async () => {
    const items = await database.links.bulkGet(linkIds);
    for (const item of items) {
      if (!item) continue;
      const merged = normalizeTags([
        ...item.tags.filter((t) => !normalizedRemove.has(t)),
        ...normalizedAdd,
      ]);
      await database.links.update(item.id, { tags: merged, updatedAt: now });
    }
  });
  notifyVaultChanged();
}

export async function archiveLinks(
  linkIds: string[],
  database: NotABookmarkDB = db,
): Promise<void> {
  if (linkIds.length === 0) return;
  const now = Date.now();
  await database.transaction('rw', database.links, async () => {
    for (const id of linkIds) {
      await database.links.update(id, {
        archivedAt: now,
        deletedAt: null,
        updatedAt: now,
      });
    }
  });
  notifyVaultChanged();
}

export async function unarchiveLinks(
  linkIds: string[],
  clearExpiry = true,
  database: NotABookmarkDB = db,
): Promise<void> {
  if (linkIds.length === 0) return;
  const now = Date.now();
  await database.transaction('rw', database.links, async () => {
    for (const id of linkIds) {
      await database.links.update(id, {
        archivedAt: null,
        deletedAt: null,
        ...(clearExpiry ? { expiresAt: null } : {}),
        updatedAt: now,
      });
    }
  });
  notifyVaultChanged();
}

export async function trashLinks(
  linkIds: string[],
  database: NotABookmarkDB = db,
): Promise<void> {
  if (linkIds.length === 0) return;
  const now = Date.now();
  await database.transaction('rw', database.links, async () => {
    for (const id of linkIds) {
      await database.links.update(id, { deletedAt: now, updatedAt: now });
    }
  });
  notifyVaultChanged();
}

export async function restoreLinksFromTrash(
  linkIds: string[],
  database: NotABookmarkDB = db,
): Promise<void> {
  if (linkIds.length === 0) return;
  const now = Date.now();
  await database.transaction('rw', database.links, async () => {
    for (const id of linkIds) {
      await database.links.update(id, { deletedAt: null, updatedAt: now });
    }
  });
  notifyVaultChanged();
}

export async function permanentlyDeleteLinks(
  linkIds: string[],
  database: NotABookmarkDB = db,
): Promise<void> {
  if (linkIds.length === 0) return;
  await database.links.bulkDelete(linkIds);
  notifyVaultChanged();
}

export async function emptyTrash(database: NotABookmarkDB = db): Promise<number> {
  const trashed = await database.links.filter((item) => item.deletedAt !== null).toArray();
  const trashedFolders = await database.folders.filter((f) => f.deletedAt !== null).toArray();
  await database.transaction('rw', database.links, database.folders, async () => {
    if (trashed.length > 0) {
      await database.links.bulkDelete(trashed.map((t) => t.id));
    }
    if (trashedFolders.length > 0) {
      await database.folders.bulkDelete(trashedFolders.map((f) => f.id));
    }
  });
  notifyVaultChanged();
  return trashed.length;
}

/**
 * Automatically archives expired Temp links (never deletes them).
 */
export async function archiveExpiredTempLinks(
  now = Date.now(),
  database: NotABookmarkDB = db,
): Promise<number> {
  const expired = await database.links
    .filter(
      (item) =>
        item.deletedAt === null &&
        item.archivedAt === null &&
        item.expiresAt !== null &&
        item.expiresAt <= now,
    )
    .toArray();

  if (expired.length === 0) return 0;

  await database.transaction('rw', database.links, async () => {
    for (const item of expired) {
      await database.links.update(item.id, {
        archivedAt: now,
        updatedAt: now,
      });
    }
  });
  notifyVaultChanged();
  return expired.length;
}

// ---------- Folder Operations ----------

export async function createFolder(
  name: string,
  parentId: string | null = null,
  database: NotABookmarkDB = db,
): Promise<Folder> {
  const cleanName = name.trim() || 'Untitled folder';
  const siblings = await database.folders
    .filter((f) => f.deletedAt === null && f.parentId === parentId)
    .toArray();
  const maxOrder = siblings.reduce((max, f) => Math.max(max, f.sortOrder), -1);
  const now = Date.now();
  const folder: Folder = {
    id: generateId(),
    name: cleanName,
    parentId,
    sortOrder: maxOrder + 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  await database.folders.add(folder);
  notifyVaultChanged();
  return folder;
}

export async function renameFolder(
  id: string,
  name: string,
  database: NotABookmarkDB = db,
): Promise<void> {
  const cleanName = name.trim();
  if (!cleanName) return;
  await database.folders.update(id, { name: cleanName, updatedAt: Date.now() });
  notifyVaultChanged();
}

export async function moveFolder(
  folderId: string,
  newParentId: string | null,
  database: NotABookmarkDB = db,
): Promise<boolean> {
  if (folderId === newParentId) return false;
  const allFolders = await database.folders.filter((f) => f.deletedAt === null).toArray();
  const byId = new Map(allFolders.map((f) => [f.id, f]));

  // Cycle protection: ensure newParentId is not a descendant of folderId
  let cursor = newParentId;
  while (cursor) {
    if (cursor === folderId) return false;
    cursor = byId.get(cursor)?.parentId ?? null;
  }

  await database.folders.update(folderId, {
    parentId: newParentId,
    updatedAt: Date.now(),
  });
  notifyVaultChanged();
  return true;
}

/**
 * Deletes a folder (soft delete) and moves any contained links to Unsorted (or parent folder)
 * while reparenting child folders to the deleted folder's parent so links are never orphaned.
 */
export async function deleteFolder(
  folderId: string,
  database: NotABookmarkDB = db,
): Promise<void> {
  const target = await database.folders.get(folderId);
  if (!target) return;
  const now = Date.now();
  const fallbackParent = target.parentId ?? null;

  await database.transaction('rw', database.folders, database.links, async () => {
    const childFolders = await database.folders
      .filter((f) => f.parentId === folderId && f.deletedAt === null)
      .toArray();
    for (const child of childFolders) {
      await database.folders.update(child.id, {
        parentId: fallbackParent,
        updatedAt: now,
      });
    }

    const containedLinks = await database.links
      .filter((l) => l.folderId === folderId)
      .toArray();
    for (const link of containedLinks) {
      await database.links.update(link.id, {
        folderId: fallbackParent,
        updatedAt: now,
      });
    }

    await database.folders.update(folderId, {
      deletedAt: now,
      updatedAt: now,
    });
  });

  notifyVaultChanged();
}

// ---------- Duplicate Detection & Merging ----------

export interface DuplicateGroup {
  canonicalUrl: string;
  items: LinkItem[];
}

export function findDuplicateGroups(links: LinkItem[]): DuplicateGroup[] {
  const groups = new Map<string, LinkItem[]>();
  for (const link of links) {
    if (link.deletedAt || link.archivedAt) continue;
    const key = link.canonicalUrl || canonicalizeUrl(link.url);
    const list = groups.get(key) ?? [];
    list.push(link);
    groups.set(key, list);
  }

  const duplicates: DuplicateGroup[] = [];
  for (const [canonicalUrl, items] of groups.entries()) {
    if (items.length > 1) {
      items.sort((a, b) => a.createdAt - b.createdAt);
      duplicates.push({ canonicalUrl, items });
    }
  }

  return duplicates.sort((a, b) => b.items.length - a.items.length);
}

/**
 * Merges a duplicate group into `keepId`: unions all tags, combines unique notes,
 * preserves folder/preview metadata if missing on kept item, and moves redundant copies to Trash.
 */
export async function mergeDuplicateGroup(
  keepId: string,
  otherIds: string[],
  database: NotABookmarkDB = db,
): Promise<void> {
  const keep = await database.links.get(keepId);
  if (!keep) return;
  const others = (await database.links.bulkGet(otherIds)).filter(
    (item): item is LinkItem => Boolean(item && item.id !== keepId),
  );
  if (others.length === 0) return;

  const mergedTags = normalizeTags([
    ...keep.tags,
    ...others.flatMap((o) => o.tags),
  ]);

  const noteParts = [keep.note, ...others.map((o) => o.note)]
    .map((n) => n.trim())
    .filter(Boolean);
  const uniqueNotes = Array.from(new Set(noteParts));
  const mergedNote = uniqueNotes.join('\n\n');

  const mergedFolderId = keep.folderId ?? others.find((o) => o.folderId)?.folderId ?? null;
  const mergedImage = keep.imageUrl || others.find((o) => o.imageUrl)?.imageUrl || '';
  const mergedDesc = keep.description || others.find((o) => o.description)?.description || '';
  const mergedFavicon = keep.faviconUrl || others.find((o) => o.faviconUrl)?.faviconUrl || '';
  const now = Date.now();

  await database.transaction('rw', database.links, async () => {
    await database.links.update(keepId, {
      tags: mergedTags,
      note: mergedNote,
      folderId: mergedFolderId,
      imageUrl: mergedImage,
      description: mergedDesc,
      faviconUrl: mergedFavicon,
      updatedAt: now,
    });
    for (const duplicate of others) {
      await database.links.update(duplicate.id, {
        deletedAt: now,
        updatedAt: now,
      });
    }
  });

  notifyVaultChanged();
}

export async function updateLinkHealth(
  id: string,
  linkStatus: LinkHealthStatus,
  statusCode: number | null,
  database: NotABookmarkDB = db,
): Promise<void> {
  const now = Date.now();
  await database.links.update(id, {
    linkStatus,
    statusCode,
    lastCheckedAt: now,
  });
}
