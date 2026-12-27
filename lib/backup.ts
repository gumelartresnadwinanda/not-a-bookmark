import { db, generateId, notifyVaultChanged, type NotABookmarkDB } from './db';
import type { BackupPayload, Folder, LinkItem } from './types';
import { canonicalizeUrl, extractDomain } from './url';
import { normalizeTags } from './format';

export async function exportToJson(database: NotABookmarkDB = db): Promise<string> {
  const [folders, links] = await Promise.all([
    database.folders.toArray(),
    database.links.toArray(),
  ]);
  const payload: BackupPayload = {
    version: 1,
    app: 'not-a-bookmark',
    exportedAt: new Date().toISOString(),
    folders,
    links,
  };
  return JSON.stringify(payload, null, 2);
}

export interface ImportSummary {
  foldersAdded: number;
  linksAdded: number;
  linksSkipped: number;
}

export async function importFromJson(
  rawJson: string,
  mode: 'merge' | 'replace' = 'merge',
  database: NotABookmarkDB = db,
): Promise<ImportSummary> {
  const parsed = JSON.parse(rawJson) as Partial<BackupPayload>;
  if (!parsed || !Array.isArray(parsed.links) || !Array.isArray(parsed.folders)) {
    throw new Error('Invalid backup JSON: expected folders and links arrays.');
  }
  const incomingFolders = parsed.folders;
  const incomingLinks = parsed.links;

  let foldersAdded = 0;
  let linksAdded = 0;
  let linksSkipped = 0;

  await database.transaction('rw', database.folders, database.links, async () => {
    if (mode === 'replace') {
      await database.links.clear();
      await database.folders.clear();
    }

    const existingFolders = await database.folders.toArray();
    const existingFolderIds = new Set(existingFolders.map((f) => f.id));
    const existingLinks = await database.links.toArray();
    const existingLinkIds = new Set(existingLinks.map((l) => l.id));
    const existingCanonical = new Set(
      existingLinks.filter((l) => !l.deletedAt).map((l) => l.canonicalUrl),
    );

    const now = Date.now();
    for (const rawFolder of incomingFolders) {
      if (!rawFolder || typeof rawFolder.name !== 'string') continue;
      const id = rawFolder.id || generateId();
      if (existingFolderIds.has(id)) continue;
      const folder: Folder = {
        id,
        name: rawFolder.name.trim() || 'Untitled folder',
        parentId: rawFolder.parentId ?? null,
        sortOrder: typeof rawFolder.sortOrder === 'number' ? rawFolder.sortOrder : foldersAdded,
        createdAt: typeof rawFolder.createdAt === 'number' ? rawFolder.createdAt : now,
        updatedAt: typeof rawFolder.updatedAt === 'number' ? rawFolder.updatedAt : now,
        deletedAt: typeof rawFolder.deletedAt === 'number' ? rawFolder.deletedAt : null,
      };
      await database.folders.put(folder);
      existingFolderIds.add(id);
      foldersAdded++;
    }

    for (const rawLink of incomingLinks) {
      if (!rawLink || typeof rawLink.url !== 'string' || !rawLink.url.trim()) continue;
      const id = rawLink.id || generateId();
      const canonicalUrl = canonicalizeUrl(rawLink.url);

      if (mode === 'merge' && (existingLinkIds.has(id) || existingCanonical.has(canonicalUrl))) {
        linksSkipped++;
        continue;
      }

      const link: LinkItem = {
        id: existingLinkIds.has(id) ? generateId() : id,
        url: rawLink.url.trim(),
        canonicalUrl,
        domain: extractDomain(rawLink.url),
        title: (rawLink.title || '').trim() || extractDomain(rawLink.url),
        description: rawLink.description ?? '',
        note: rawLink.note ?? '',
        faviconUrl: rawLink.faviconUrl ?? '',
        imageUrl: rawLink.imageUrl ?? '',
        folderId:
          rawLink.folderId && existingFolderIds.has(rawLink.folderId) ? rawLink.folderId : null,
        tags: normalizeTags(Array.isArray(rawLink.tags) ? rawLink.tags : []),
        expiresAt: typeof rawLink.expiresAt === 'number' ? rawLink.expiresAt : null,
        archivedAt: typeof rawLink.archivedAt === 'number' ? rawLink.archivedAt : null,
        deletedAt: typeof rawLink.deletedAt === 'number' ? rawLink.deletedAt : null,
        linkStatus: rawLink.linkStatus ?? 'unchecked',
        statusCode: typeof rawLink.statusCode === 'number' ? rawLink.statusCode : null,
        lastCheckedAt: typeof rawLink.lastCheckedAt === 'number' ? rawLink.lastCheckedAt : null,
        createdAt: typeof rawLink.createdAt === 'number' ? rawLink.createdAt : now,
        updatedAt: typeof rawLink.updatedAt === 'number' ? rawLink.updatedAt : now,
      };
      await database.links.put(link);
      existingLinkIds.add(link.id);
      existingCanonical.add(canonicalUrl);
      linksAdded++;
    }
  });

  notifyVaultChanged();
  return { foldersAdded, linksAdded, linksSkipped };
}

// ---------- Netscape Bookmarks HTML Export & Import ----------

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function exportToNetscapeHtml(database: NotABookmarkDB = db): Promise<string> {
  const [folders, links] = await Promise.all([
    database.folders.filter((f) => !f.deletedAt).sortBy('sortOrder'),
    database.links.filter((l) => !l.deletedAt && !l.archivedAt).toArray(),
  ]);

  const foldersByParent = new Map<string | null, Folder[]>();
  for (const folder of folders) {
    const key = folder.parentId ?? null;
    const list = foldersByParent.get(key) ?? [];
    list.push(folder);
    foldersByParent.set(key, list);
  }

  const linksByFolder = new Map<string | null, LinkItem[]>();
  for (const link of links) {
    const key = link.folderId ?? null;
    const list = linksByFolder.get(key) ?? [];
    list.push(link);
    linksByFolder.set(key, list);
  }

  const lines: string[] = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- Exported by Not a Bookmark -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Not a Bookmark Export</TITLE>',
    '<H1>Not a Bookmark</H1>',
    '<DL><p>',
  ];

  const renderLinks = (items: LinkItem[], indent: string) => {
    for (const item of items) {
      const addDate = Math.floor(item.createdAt / 1000);
      const tagsAttr = item.tags.length > 0 ? ` TAGS="${escapeHtml(item.tags.join(','))}"` : '';
      lines.push(
        `${indent}<DT><A HREF="${escapeHtml(item.url)}" ADD_DATE="${addDate}"${tagsAttr}>${escapeHtml(item.title)}</A>`,
      );
      if (item.note.trim()) {
        lines.push(`${indent}<DD>${escapeHtml(item.note.trim())}`);
      }
    }
  };

  const renderFolder = (folder: Folder, depth: number) => {
    const indent = '  '.repeat(depth);
    const addDate = Math.floor(folder.createdAt / 1000);
    const modDate = Math.floor(folder.updatedAt / 1000);
    lines.push(
      `${indent}<DT><H3 ADD_DATE="${addDate}" LAST_MODIFIED="${modDate}">${escapeHtml(folder.name)}</H3>`,
    );
    lines.push(`${indent}<DL><p>`);
    renderLinks(linksByFolder.get(folder.id) ?? [], `${indent}  `);
    const children = foldersByParent.get(folder.id) ?? [];
    for (const child of children) {
      renderFolder(child, depth + 1);
    }
    lines.push(`${indent}</DL><p>`);
  };

  // Top-level unsorted links first
  renderLinks(linksByFolder.get(null) ?? [], '  ');
  // Then root folders recursively
  for (const rootFolder of foldersByParent.get(null) ?? []) {
    renderFolder(rootFolder, 1);
  }

  lines.push('</DL><p>');
  return lines.join('\n');
}

export async function importFromNetscapeHtml(
  htmlText: string,
  database: NotABookmarkDB = db,
): Promise<ImportSummary> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlText, 'text/html');
  const rootDl = doc.querySelector('dl');
  if (!rootDl) {
    throw new Error('Could not find bookmark list (<DL>) inside HTML file.');
  }

  let foldersAdded = 0;
  let linksAdded = 0;
  let linksSkipped = 0;

  const existingFolders = await database.folders.filter((f) => !f.deletedAt).toArray();
  const existingLinks = await database.links.filter((l) => !l.deletedAt).toArray();

  // Map "(parentId|root)::folderNameLower" -> folderId so re-imports merge folders cleanly
  const folderMap = new Map<string, string>();
  for (const f of existingFolders) {
    folderMap.set(`${f.parentId ?? 'ROOT'}::${f.name.toLowerCase()}`, f.id);
  }
  const existingCanonical = new Set(existingLinks.map((l) => l.canonicalUrl));

  const newFolders: Folder[] = [];
  const newLinks: LinkItem[] = [];
  const now = Date.now();

  const walkDl = (dlElement: Element, parentFolderId: string | null) => {
    const children = Array.from(dlElement.children);
    for (let i = 0; i < children.length; i++) {
      const el = children[i];
      if (!el) continue;
      const tagName = el.tagName.toUpperCase();

      if (tagName === 'P') {
        // HTML parser sometimes nests <DT>/<DL> inside implicit <P> wrappers
        walkDl(el, parentFolderId);
        continue;
      }

      if (tagName === 'DT') {
        const directH3 = Array.from(el.children).find((c) => c.tagName.toUpperCase() === 'H3');
        const directA = Array.from(el.children).find((c) => c.tagName.toUpperCase() === 'A');
        const nestedDl = Array.from(el.children).find((c) => c.tagName.toUpperCase() === 'DL');

        if (directH3) {
          const folderName = directH3.textContent?.trim() || 'Imported folder';
          const key = `${parentFolderId ?? 'ROOT'}::${folderName.toLowerCase()}`;
          let folderId = folderMap.get(key);
          if (!folderId) {
            folderId = generateId();
            folderMap.set(key, folderId);
            newFolders.push({
              id: folderId,
              name: folderName,
              parentId: parentFolderId,
              sortOrder: foldersAdded++,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            });
          }

          if (nestedDl) {
            walkDl(nestedDl, folderId);
          } else {
            // Sibling DL immediately following DT
            const nextSibling = children[i + 1];
            if (nextSibling && nextSibling.tagName.toUpperCase() === 'DL') {
              walkDl(nextSibling, folderId);
              i++;
            }
          }
          continue;
        }

        if (directA) {
          const href = directA.getAttribute('href')?.trim() || '';
          if (!href || (!href.startsWith('http://') && !href.startsWith('https://'))) {
            continue;
          }
          const canonicalUrl = canonicalizeUrl(href);
          if (existingCanonical.has(canonicalUrl)) {
            linksSkipped++;
            continue;
          }

          const title = directA.textContent?.trim() || extractDomain(href);
          const rawTags = (directA.getAttribute('tags') || '').split(',').filter(Boolean);
          const addDateSec = Number(directA.getAttribute('add_date'));
          const createdAt =
            Number.isFinite(addDateSec) && addDateSec > 0 ? addDateSec * 1000 : now;

          // Check for optional <DD> note right inside DT or as next sibling
          let note = '';
          const inlineDd = Array.from(el.children).find((c) => c.tagName.toUpperCase() === 'DD');
          const nextEl = children[i + 1];
          if (inlineDd?.textContent) {
            note = inlineDd.textContent.trim();
          } else if (nextEl && nextEl.tagName.toUpperCase() === 'DD') {
            note = nextEl.textContent?.trim() || '';
            i++;
          }

          existingCanonical.add(canonicalUrl);
          newLinks.push({
            id: generateId(),
            url: href,
            canonicalUrl,
            domain: extractDomain(href),
            title,
            description: '',
            note,
            faviconUrl: '',
            imageUrl: '',
            folderId: parentFolderId,
            tags: normalizeTags(rawTags),
            expiresAt: null,
            archivedAt: null,
            deletedAt: null,
            linkStatus: 'unchecked',
            statusCode: null,
            lastCheckedAt: null,
            createdAt,
            updatedAt: createdAt,
          });
          linksAdded++;
        }
      }
    }
  };

  walkDl(rootDl, null);

  await database.transaction('rw', database.folders, database.links, async () => {
    if (newFolders.length > 0) await database.folders.bulkPut(newFolders);
    if (newLinks.length > 0) await database.links.bulkPut(newLinks);
  });

  notifyVaultChanged();
  return { foldersAdded, linksAdded, linksSkipped };
}
