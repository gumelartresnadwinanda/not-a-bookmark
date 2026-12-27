import type { Folder, LinkItem, SortDirection, SortField } from './types';

export interface FolderLookup {
  byId: Map<string, Folder>;
  pathById: Map<string, string>;
}

export function buildFolderLookup(folders: Folder[]): FolderLookup {
  const byId = new Map<string, Folder>();
  for (const folder of folders) {
    if (!folder.deletedAt) {
      byId.set(folder.id, folder);
    }
  }

  const pathById = new Map<string, string>();
  const resolvePath = (id: string, visited = new Set<string>()): string => {
    const cached = pathById.get(id);
    if (cached) return cached;
    if (visited.has(id)) return '';
    visited.add(id);
    const folder = byId.get(id);
    if (!folder) return '';
    if (!folder.parentId) {
      pathById.set(id, folder.name);
      return folder.name;
    }
    const parentPath = resolvePath(folder.parentId, visited);
    const full = parentPath ? `${parentPath} / ${folder.name}` : folder.name;
    pathById.set(id, full);
    return full;
  };

  for (const id of byId.keys()) {
    resolvePath(id);
  }

  return { byId, pathById };
}

/**
 * Returns all descendant folder IDs (inclusive of rootFolderId).
 */
export function getFolderSubtreeIds(rootFolderId: string, folders: Folder[]): Set<string> {
  const result = new Set<string>([rootFolderId]);
  let added = true;
  while (added) {
    added = false;
    for (const folder of folders) {
      if (!folder.deletedAt && folder.parentId && result.has(folder.parentId) && !result.has(folder.id)) {
        result.add(folder.id);
        added = true;
      }
    }
  }
  return result;
}

function fuzzySubsequenceScore(query: string, target: string): number {
  if (!query || !target) return 0;
  const q = query.toLowerCase();
  const t = target.toLowerCase();

  if (t === q) return 100;
  if (t.startsWith(q)) return 85;
  const idx = t.indexOf(q);
  if (idx !== -1) {
    const prevChar = idx > 0 ? (t[idx - 1] ?? '') : '';
    const wordBoundary = idx === 0 || /[\s/_.-]/.test(prevChar);
    return wordBoundary ? 72 : 58;
  }

  // Subsequence fuzzy match
  let qi = 0;
  let consecutive = 0;
  let bonus = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      consecutive++;
      bonus += consecutive * 2;
      const prevChar = ti > 0 ? (t[ti - 1] ?? '') : '';
      if (ti === 0 || /[\s/_.-]/.test(prevChar)) bonus += 4;
    } else {
      consecutive = 0;
    }
  }
  if (qi < q.length) return 0;
  return Math.min(48, 16 + bonus);
}

/**
 * Scores a link against a search query.
 * Supports prefixes: `#tag` to match tags, `folder:name` or `/folder` to match folders,
 * and space-separated multi-token fuzzy search across title, url, domain, folder path, tags, and note.
 */
export function scoreLinkMatch(
  link: LinkItem,
  rawQuery: string,
  folderLookup: FolderLookup,
): number {
  const trimmed = rawQuery.trim();
  if (!trimmed) return 1;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const folderPath = link.folderId ? folderLookup.pathById.get(link.folderId) ?? '' : 'Unsorted';

  let totalScore = 0;
  for (const token of tokens) {
    if (token.startsWith('#') && token.length > 1) {
      const tagQuery = token.slice(1).toLowerCase();
      const tagScore = link.tags.reduce(
        (best, tag) => Math.max(best, fuzzySubsequenceScore(tagQuery, tag)),
        0,
      );
      if (tagScore === 0) return 0;
      totalScore += tagScore * 1.4;
      continue;
    }

    if (token.startsWith('in:') && token.length > 3) {
      const folderQuery = token.slice(3).toLowerCase();
      const folderScore = fuzzySubsequenceScore(folderQuery, folderPath);
      if (folderScore === 0) return 0;
      totalScore += folderScore * 1.2;
      continue;
    }

    const titleScore = fuzzySubsequenceScore(token, link.title) * 1.6;
    const domainScore = fuzzySubsequenceScore(token, link.domain) * 1.25;
    const tagScore =
      link.tags.reduce((best, tag) => Math.max(best, fuzzySubsequenceScore(token, tag)), 0) * 1.35;
    const urlScore = fuzzySubsequenceScore(token, link.url) * 1.0;
    const folderScore = fuzzySubsequenceScore(token, folderPath) * 0.9;
    const noteScore = fuzzySubsequenceScore(token, link.note) * 0.85;
    const descScore = fuzzySubsequenceScore(token, link.description) * 0.65;

    const bestTokenScore = Math.max(
      titleScore,
      domainScore,
      tagScore,
      urlScore,
      folderScore,
      noteScore,
      descScore,
    );

    if (bestTokenScore === 0) return 0;
    totalScore += bestTokenScore;
  }

  return totalScore;
}

export function searchLinks(
  links: LinkItem[],
  query: string,
  folders: Folder[],
): LinkItem[] {
  const trimmed = query.trim();
  if (!trimmed) return links;
  const lookup = buildFolderLookup(folders);

  const scored: { link: LinkItem; score: number }[] = [];
  for (const link of links) {
    const score = scoreLinkMatch(link, trimmed, lookup);
    if (score > 0) {
      scored.push({ link, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.link.updatedAt - a.link.updatedAt;
  });

  return scored.map((entry) => entry.link);
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export function sortLinks(
  links: LinkItem[],
  field: SortField,
  direction: SortDirection,
): LinkItem[] {
  const dir = direction === 'asc' ? 1 : -1;
  return [...links].sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case 'title':
        cmp = collator.compare(a.title || a.url, b.title || b.url);
        break;
      case 'url':
        cmp = collator.compare(a.canonicalUrl || a.url, b.canonicalUrl || b.url);
        break;
      case 'tags': {
        const aKey = [...a.tags].sort(collator.compare).join(', ');
        const bKey = [...b.tags].sort(collator.compare).join(', ');
        // Keep untagged items consistently at the end for asc, or start for desc
        if (!aKey && bKey) return 1;
        if (aKey && !bKey) return -1;
        cmp = collator.compare(aKey, bKey);
        break;
      }
      case 'createdAt':
        cmp = a.createdAt - b.createdAt;
        break;
      case 'updatedAt':
        cmp = a.updatedAt - b.updatedAt;
        break;
    }
    if (cmp !== 0) return cmp * dir;
    return b.createdAt - a.createdAt;
  });
}

export function extractTagCounts(links: LinkItem[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const link of links) {
    if (link.deletedAt || link.archivedAt) continue;
    for (const tag of link.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return collator.compare(a.tag, b.tag);
    });
}
