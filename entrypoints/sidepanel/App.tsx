import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowSquareOut,
  ArrowUp,
  CaretDown,
  CaretRight,
  Check,
  Clock,
  Copy,
  Folder as FolderIcon,
  FolderOpen,
  Hash,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  SquaresFour,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react';
import { BrandMark } from '@/components/BrandMark';
import { EmptyState } from '@/components/EmptyState';
import { Favicon } from '@/components/Favicon';
import { LinkEditModal } from '@/components/LinkEditModal';
import { ModeSwitch } from '@/components/ModeSwitch';
import { usePreferences } from '@/hooks/usePreferences';
import { useTheme } from '@/hooks/useTheme';
import { useVault } from '@/hooks/useVault';
import { extractTabMetadata, openDashboardTab } from '@/lib/browser-actions';
import { archiveLinks, saveLink, trashLinks, unarchiveLinks } from '@/lib/db';
import { formatExpiryCountdown, formatRelativeTime } from '@/lib/format';
import {
  buildFolderLookup,
  extractTagCounts,
  getFolderSubtreeIds,
  searchLinks,
  sortLinks,
} from '@/lib/search';
import type { Folder, LinkItem, SortField } from '@/lib/types';
import { formatDisplayUrl, isSaveableUrl } from '@/lib/url';

type PanelTab = 'all' | 'unsorted' | 'temp' | 'archive';

export function SidePanelApp() {
  useTheme();
  const { links, folders, loading, error, refresh } = useVault();
  const { prefs, updatePrefs } = usePreferences();

  const isSimple = prefs.uiMode === 'simple';

  const [tab, setTab] = useState<PanelTab>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [editingLink, setEditingLink] = useState<LinkItem | null>(null);
  const [savingTab, setSavingTab] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const folderLookup = useMemo(() => buildFolderLookup(folders), [folders]);
  const tagCounts = useMemo(() => extractTagCounts(links), [links]);
  const allTags = useMemo(() => tagCounts.map((t) => t.tag), [tagCounts]);

  const activeLinks = useMemo(
    () => links.filter((l) => !l.deletedAt && !l.archivedAt),
    [links],
  );

  // Nested tree lookup for Simple Mode native-bookmark sidebar
  const foldersByParent = useMemo(() => {
    const map = new Map<string | null, Folder[]>();
    for (const folder of folders) {
      const key = folder.parentId ?? null;
      const list = map.get(key) ?? [];
      list.push(folder);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    }
    return map;
  }, [folders]);

  const linksByFolder = useMemo(() => {
    const map = new Map<string | null, LinkItem[]>();
    const sorted = sortLinks(activeLinks, prefs.sortField, prefs.sortDirection);
    for (const link of sorted) {
      const key = link.folderId ?? null;
      const list = map.get(key) ?? [];
      list.push(link);
      map.set(key, list);
    }
    return map;
  }, [activeLinks, prefs.sortField, prefs.sortDirection]);

  const simpleSearchResults = useMemo(() => {
    if (!query.trim()) return [];
    return searchLinks(activeLinks, query, folders);
  }, [activeLinks, folders, query]);

  const counts = useMemo(() => {
    let all = 0;
    let unsorted = 0;
    let temp = 0;
    let archive = 0;
    for (const l of links) {
      if (l.deletedAt) continue;
      if (l.archivedAt) {
        archive++;
        continue;
      }
      all++;
      if (!l.folderId) unsorted++;
      if (l.expiresAt) temp++;
    }
    return { all, unsorted, temp, archive };
  }, [links]);

  const visibleComplexLinks = useMemo(() => {
    let pool = links.filter((l) => !l.deletedAt);

    if (tab === 'archive') {
      pool = pool.filter((l) => l.archivedAt !== null);
    } else {
      pool = pool.filter((l) => l.archivedAt === null);
      if (tab === 'unsorted') {
        pool = pool.filter((l) => l.folderId === null);
      } else if (tab === 'temp') {
        pool = pool.filter((l) => l.expiresAt !== null);
      }
    }

    if (selectedFolderId) {
      const subtree = getFolderSubtreeIds(selectedFolderId, folders);
      pool = pool.filter((l) => l.folderId !== null && subtree.has(l.folderId));
    }

    if (selectedTag) {
      pool = pool.filter((l) => l.tags.includes(selectedTag));
    }

    if (query.trim()) {
      return searchLinks(pool, query, folders);
    }

    return sortLinks(pool, prefs.sortField, prefs.sortDirection);
  }, [
    links,
    folders,
    tab,
    selectedFolderId,
    selectedTag,
    query,
    prefs.sortField,
    prefs.sortDirection,
  ]);

  const handleSaveCurrentTab = async () => {
    if (savingTab) return;
    setSavingTab(true);
    try {
      const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (!activeTab || !isSaveableUrl(activeTab.url)) {
        showNotice('Only http/https tabs can be saved');
        return;
      }
      const meta = await extractTabMetadata(activeTab);
      const res = await saveLink({
        url: meta.url,
        title: meta.title,
        description: meta.description,
        imageUrl: meta.imageUrl,
        faviconUrl: meta.faviconUrl,
        folderId: !isSimple && selectedFolderId ? selectedFolderId : null,
      });
      showNotice(res.alreadyExisted ? 'Already saved' : 'Saved current tab');
    } catch {
      showNotice('Could not read active tab');
    } finally {
      setSavingTab(false);
    }
  };

  const handleCopy = async (link: LinkItem) => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedId(link.id);
      setTimeout(() => setCopiedId((prev) => (prev === link.id ? null : prev)), 1400);
    } catch {
      // Ignore
    }
  };

  const handleOpenLink = (link: LinkItem, newTab: boolean) => {
    if (newTab) {
      void browser.tabs.create({ url: link.url });
    } else {
      void (async () => {
        const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });
        if (activeTab?.id !== undefined) {
          await browser.tabs.update(activeTab.id, { url: link.url });
        } else {
          await browser.tabs.create({ url: link.url });
        }
      })();
    }
  };

  // Classic bookmark row: ONLY logo (favicon) + title, hover reveals subtle quick icons
  const renderSimpleBookmarkRow = (link: LinkItem, depth: number) => (
    <div
      key={link.id}
      className="group flex h-8 items-center gap-2 rounded-md pr-1 transition-colors hover:bg-[var(--surface-hover)]"
      style={{ paddingLeft: `${8 + depth * 16}px` }}
    >
      <button
        type="button"
        title={link.title}
        onClick={(e) => handleOpenLink(link, e.ctrlKey || e.metaKey || e.shiftKey)}
        onAuxClick={(e) => {
          if (e.button === 1) handleOpenLink(link, true);
        }}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <Favicon url={link.url} faviconUrl={link.faviconUrl} size={16} />
        <span className="truncate text-[13px] text-[var(--text)]">{link.title}</span>
      </button>

      <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
        <button
          type="button"
          onClick={() => handleOpenLink(link, true)}
          title="Open in new tab"
          aria-label={`Open ${link.title} in new tab`}
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
        >
          <ArrowSquareOut size={12} />
        </button>
        <button
          type="button"
          onClick={() => setEditingLink(link)}
          title="Edit bookmark"
          aria-label={`Edit ${link.title}`}
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
        >
          <PencilSimple size={12} />
        </button>
        <button
          type="button"
          onClick={() =>
            void (async () => {
              await trashLinks([link.id]);
              showNotice('Moved to Trash');
            })()
          }
          title="Remove"
          aria-label={`Remove ${link.title}`}
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
        >
          <Trash size={12} />
        </button>
      </div>
    </div>
  );

  // Classic expandable bookmark folder tree for Simple Mode
  const renderSimpleTree = (parentId: string | null, depth: number) => {
    const childFolders = foldersByParent.get(parentId) ?? [];
    const childLinks = linksByFolder.get(parentId) ?? [];

    return (
      <>
        {childFolders.map((folder) => {
          const isOpen = expandedFolders[folder.id] ?? true;
          return (
            <div key={folder.id}>
              <button
                type="button"
                onClick={() =>
                  setExpandedFolders((prev) => ({ ...prev, [folder.id]: !isOpen }))
                }
                aria-expanded={isOpen}
                className="flex h-8 w-full items-center gap-1.5 rounded-md pr-2 text-left text-[13px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
                style={{ paddingLeft: `${4 + depth * 16}px` }}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center text-[var(--text-muted)]">
                  {isOpen ? (
                    <CaretDown size={11} weight="bold" />
                  ) : (
                    <CaretRight size={11} weight="bold" />
                  )}
                </span>
                {isOpen ? (
                  <FolderOpen size={15} weight="duotone" className="shrink-0 text-[var(--accent)]" />
                ) : (
                  <FolderIcon size={15} weight="duotone" className="shrink-0 text-[var(--text-secondary)]" />
                )}
                <span className="truncate">{folder.name}</span>
              </button>
              {isOpen && renderSimpleTree(folder.id, depth + 1)}
            </div>
          );
        })}

        {childLinks.map((link) => renderSimpleBookmarkRow(link, depth))}
      </>
    );
  };

  return (
    <div className="flex h-screen flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between gap-1.5 border-b border-[var(--border)] bg-[var(--surface)] px-2.5 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <BrandMark size={18} />
          <ModeSwitch
            mode={prefs.uiMode}
            compact
            onChange={(uiMode) => updatePrefs({ uiMode })}
          />
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={savingTab}
            onClick={() => void handleSaveCurrentTab()}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--accent)] px-2 text-[11.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Plus size={13} weight="bold" />
            <span>{savingTab ? 'Saving...' : 'Save'}</span>
          </button>
          <button
            type="button"
            onClick={() => void openDashboardTab()}
            title="Open Full Manager"
            aria-label="Open Full Manager"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <SquaresFour size={15} />
          </button>
        </div>
      </header>

      {/* Search & Controls */}
      <div className="shrink-0 space-y-2 border-b border-[var(--border)] bg-[var(--surface)] px-2.5 py-2">
        <div className="relative">
          <MagnifyingGlass
            size={14}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--text-muted)]"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isSimple ? 'Search bookmarks...' : 'Search title, URL, #tag...'}
            aria-label="Search saved links"
            className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-[12px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        {/* Complex-only filter tabs, folder select, sort, and tags */}
        {!isSimple && (
          <>
            <div className="grid grid-cols-4 gap-1 rounded-md bg-[var(--surface-subtle)] p-0.5 text-[11px]">
              {(
                [
                  ['all', 'All', counts.all],
                  ['unsorted', 'Unsorted', counts.unsorted],
                  ['temp', 'Temp', counts.temp],
                  ['archive', 'Archive', counts.archive],
                ] as const
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`rounded px-1.5 py-1 font-medium transition-colors ${
                    tab === key
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text)]'
                  }`}
                >
                  {label} <span className="font-mono-meta opacity-70">{count}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <select
                  aria-label="Filter by folder"
                  value={selectedFolderId}
                  onChange={(e) => setSelectedFolderId(e.target.value)}
                  className="h-7 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 text-[11.5px] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <option value="">All folders</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folderLookup.pathById.get(folder.id) ?? folder.name}
                    </option>
                  ))}
                </select>
              </div>

              <select
                aria-label="Sort links by"
                value={prefs.sortField}
                onChange={(e) => updatePrefs({ sortField: e.target.value as SortField })}
                className="h-7 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 text-[11.5px] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="createdAt">Date added</option>
                <option value="updatedAt">Updated</option>
                <option value="title">Title</option>
                <option value="url">URL</option>
                <option value="tags">Tags</option>
              </select>

              <button
                type="button"
                onClick={() =>
                  updatePrefs({ sortDirection: prefs.sortDirection === 'asc' ? 'desc' : 'asc' })
                }
                title={prefs.sortDirection === 'asc' ? 'Ascending order' : 'Descending order'}
                aria-label="Toggle sort direction"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                {prefs.sortDirection === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
              </button>
            </div>

            {tagCounts.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {selectedTag && (
                  <button
                    type="button"
                    onClick={() => setSelectedTag(null)}
                    className="shrink-0 rounded border border-[var(--accent)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)]"
                  >
                    #{selectedTag} &times;
                  </button>
                )}
                {tagCounts
                  .filter((t) => t.tag !== selectedTag)
                  .slice(0, 10)
                  .map((item) => (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => setSelectedTag(item.tag)}
                      className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    >
                      <Hash size={9} />
                      <span>{item.tag}</span>
                    </button>
                  ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-1.5">
        {loading ? (
          <p className="py-10 text-center text-[12px] text-[var(--text-secondary)]">
            Loading bookmarks...
          </p>
        ) : error ? (
          <EmptyState
            compact
            icon={<WarningCircle size={20} />}
            title="Could not load vault"
            description={error}
            action={
              <button
                type="button"
                onClick={() => void refresh()}
                className="h-8 rounded-md bg-[var(--accent)] px-3 text-[12px] font-semibold text-[var(--accent-fg)]"
              >
                Retry
              </button>
            }
          />
        ) : isSimple ? (
          query.trim() ? (
            simpleSearchResults.length === 0 ? (
              <EmptyState
                compact
                title="No matching bookmarks"
                description="Try another search term or clear the search box."
                action={
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="h-7 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                  >
                    Clear search
                  </button>
                }
              />
            ) : (
              <div className="space-y-0.5">
                {simpleSearchResults.map((link) => renderSimpleBookmarkRow(link, 0))}
              </div>
            )
          ) : activeLinks.length === 0 && folders.length === 0 ? (
            <EmptyState
              compact
              title="No saved bookmarks yet"
              description='Click "Save" above or press Alt+S on any page to save privately.'
              action={
                <button
                  type="button"
                  onClick={() => void handleSaveCurrentTab()}
                  className="h-7 rounded-md bg-[var(--accent)] px-3 text-[11.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                >
                  Save active tab
                </button>
              }
            />
          ) : (
            <div className="space-y-0.5">{renderSimpleTree(null, 0)}</div>
          )
        ) : visibleComplexLinks.length === 0 ? (
          <EmptyState
            compact
            title={
              query || selectedFolderId || selectedTag ? 'No matching links' : 'Nothing here yet'
            }
            description={
              query || selectedFolderId || selectedTag
                ? 'Clear your search or filters to see other saved pages.'
                : 'Click "Save" above or press Alt+S on any webpage to save it privately.'
            }
            action={
              query || selectedFolderId || selectedTag ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSelectedFolderId('');
                    setSelectedTag(null);
                  }}
                  className="h-7 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                >
                  Reset filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSaveCurrentTab()}
                  className="h-7 rounded-md bg-[var(--accent)] px-3 text-[11.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                >
                  Save active tab
                </button>
              )
            }
          />
        ) : (
          <ul className="space-y-1 p-0.5">
            {visibleComplexLinks.map((link) => {
              const folderPath = link.folderId ? folderLookup.pathById.get(link.folderId) : null;
              return (
                <li
                  key={link.id}
                  className="group rounded-md border border-transparent bg-[var(--surface)] p-2 transition-colors hover:border-[var(--border)]"
                >
                  <div className="flex items-start gap-2">
                    <Favicon
                      url={link.url}
                      faviconUrl={link.faviconUrl}
                      size={16}
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={(e) => handleOpenLink(link, e.ctrlKey || e.metaKey || e.shiftKey)}
                        onAuxClick={(e) => {
                          if (e.button === 1) handleOpenLink(link, true);
                        }}
                        className="block w-full truncate text-left text-[12.5px] font-medium text-[var(--text)] hover:text-[var(--accent)]"
                      >
                        {link.title}
                      </button>

                      <div className="font-mono-meta mt-0.5 truncate text-[10.5px] text-[var(--text-muted)]">
                        {formatDisplayUrl(link.url)}
                      </div>

                      {link.note && (
                        <p className="mt-1 line-clamp-2 text-[11.5px] text-[var(--text-secondary)]">
                          {link.note}
                        </p>
                      )}

                      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10.5px]">
                        {folderPath && (
                          <span className="inline-flex items-center gap-1 rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[var(--text-secondary)]">
                            <FolderIcon size={10} weight="duotone" />
                            <span className="max-w-[120px] truncate">{folderPath}</span>
                          </span>
                        )}
                        {link.expiresAt && !link.archivedAt && (
                          <span className="font-mono-meta inline-flex items-center gap-0.5 rounded bg-[var(--warn-soft)] px-1.5 py-0.5 text-[var(--warn)]">
                            <Clock size={10} />
                            {formatExpiryCountdown(link.expiresAt)}
                          </span>
                        )}
                        {(link.linkStatus === 'broken' || link.linkStatus === 'unreachable') && (
                          <span className="font-mono-meta inline-flex items-center gap-0.5 rounded bg-[var(--danger-soft)] px-1.5 py-0.5 text-[var(--danger)]">
                            {link.statusCode ?? 'Offline'}
                          </span>
                        )}
                        {link.tags.slice(0, 3).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setSelectedTag(t)}
                            className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                          >
                            #{t}
                          </button>
                        ))}
                        <span className="ml-auto text-[10px] text-[var(--text-muted)]">
                          {formatRelativeTime(link.createdAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-1.5 flex items-center justify-end gap-1 border-t border-[var(--border)] pt-1.5 opacity-85 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => handleOpenLink(link, true)}
                      title="Open in new tab"
                      aria-label={`Open ${link.title} in new tab`}
                      className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    >
                      <ArrowSquareOut size={12} />
                      <span>New tab</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(link)}
                      title="Copy URL"
                      aria-label={`Copy URL for ${link.title}`}
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    >
                      {copiedId === link.id ? (
                        <Check size={12} className="text-[var(--ok)]" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingLink(link)}
                      title="Edit link"
                      aria-label={`Edit ${link.title}`}
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    >
                      <PencilSimple size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void (async () => {
                          if (link.archivedAt) {
                            await unarchiveLinks([link.id]);
                            showNotice('Restored from Archive');
                          } else {
                            await archiveLinks([link.id]);
                            showNotice('Moved to Archive');
                          }
                        })()
                      }
                      title={link.archivedAt ? 'Restore from Archive' : 'Move to Archive'}
                      aria-label={link.archivedAt ? 'Restore from Archive' : 'Move to Archive'}
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    >
                      <Archive size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void (async () => {
                          await trashLinks([link.id]);
                          showNotice('Moved to Trash');
                        })()
                      }
                      title="Move to Trash"
                      aria-label={`Move ${link.title} to Trash`}
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash size={12} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-3 bottom-3 left-3 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-center text-[12px] font-medium text-[var(--text)] shadow-lg"
        >
          {notice}
        </div>
      )}

      <LinkEditModal
        link={editingLink}
        folders={folders}
        allTags={allTags}
        onClose={() => setEditingLink(null)}
        onSaved={showNotice}
      />
    </div>
  );
}
