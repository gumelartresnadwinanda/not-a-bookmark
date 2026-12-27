import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowCounterClockwise,
  ArrowDown,
  ArrowUp,
  Bookmarks,
  Clock,
  Command,
  CopySimple,
  DownloadSimple,
  GearSix,
  Hash,
  LinkBreak,
  List as ListIcon,
  MagnifyingGlass,
  Moon,
  Plus,
  Rows,
  SidebarSimple,
  SquaresFour,
  StopCircle,
  Sun,
  Tag,
  Trash,
  Tray,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { AddLinkModal } from '@/components/AddLinkModal';
import { BackupModal } from '@/components/BackupModal';
import { BrandMark } from '@/components/BrandMark';
import { DashboardPaletteModal } from '@/components/DashboardPaletteModal';
import { Dialog } from '@/components/Dialog';
import { DuplicatesPanel } from '@/components/DuplicatesPanel';
import { EmptyState } from '@/components/EmptyState';
import { FolderPicker } from '@/components/FolderPicker';
import { DRAG_LINK_IDS_MIME, FolderTree } from '@/components/FolderTree';
import { ImportEvictModal } from '@/components/ImportEvictModal';
import { LinkCollection } from '@/components/LinkCollection';
import { LinkEditModal } from '@/components/LinkEditModal';
import { ModeSwitch } from '@/components/ModeSwitch';
import { TagInput } from '@/components/TagInput';
import { usePreferences } from '@/hooks/usePreferences';
import { useTheme } from '@/hooks/useTheme';
import { useVault } from '@/hooks/useVault';
import {
  archiveLinks,
  batchUpdateTags,
  emptyTrash,
  findDuplicateGroups,
  moveLinksToFolder,
  permanentlyDeleteLinks,
  restoreLinksFromTrash,
  trashLinks,
  unarchiveLinks,
} from '@/lib/db';
import {
  getScanProgress,
  INITIAL_SCAN_PROGRESS,
  requestCancelScan,
  runBrokenLinkScan,
} from '@/lib/link-checker';
import type { ExtensionMessage } from '@/lib/messaging';
import {
  buildFolderLookup,
  extractTagCounts,
  getFolderSubtreeIds,
  searchLinks,
  sortLinks,
} from '@/lib/search';
import type { BrokenScanProgress, LinkItem, SmartView, SortField } from '@/lib/types';

export function DashboardApp() {
  const { preference: themePreference, effectiveTheme, systemTheme, setTheme } = useTheme();
  const { links, folders, loading, error, refresh } = useVault();
  const { prefs, updatePrefs } = usePreferences();

  const isSimple = prefs.uiMode === 'simple';

  const [activeView, setActiveView] = useState<SmartView>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [editingLink, setEditingLink] = useState<LinkItem | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [emptyTrashConfirmOpen, setEmptyTrashConfirmOpen] = useState(false);

  // Bulk popovers
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [bulkMoveTarget, setBulkMoveTarget] = useState<string | null>(null);
  const [bulkTagOpen, setBulkTagOpen] = useState(false);
  const [bulkAddTags, setBulkAddTags] = useState<string[]>([]);
  const [bulkRemoveTags, setBulkRemoveTags] = useState<string[]>([]);

  // Drag target highlights on smart views
  const [dropTargetView, setDropTargetView] = useState<'unsorted' | 'archive' | 'trash' | null>(
    null,
  );

  // Broken link scanner progress
  const [scanProgress, setScanProgress] = useState<BrokenScanProgress>(INITIAL_SCAN_PROGRESS);
  const [notice, setNotice] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => {
      setNotice((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  // Reset complex-only views when switching to Simple mode
  useEffect(() => {
    if (isSimple) {
      setSelectedIds(new Set());
      setSelectedTag(null);
      if (
        activeView === 'temp' ||
        activeView === 'duplicates' ||
        activeView === 'broken' ||
        activeView === 'archive' ||
        activeView === 'trash'
      ) {
        setActiveView('all');
      }
    }
  }, [isSimple, activeView]);

  // Open Command Palette when navigated with #palette (restricted-page fallback)
  useEffect(() => {
    const checkHash = () => {
      if (window.location.hash === '#palette') {
        setPaletteOpen(true);
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  // Global keyboard shortcuts inside dashboard: Ctrl/Alt+K for palette, / for search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey || e.altKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (e.key === '/' && !inInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Sync broken-link scan progress from storage/background
  useEffect(() => {
    let active = true;
    const poll = async () => {
      const progress = await getScanProgress();
      if (active) setScanProgress(progress);
    };
    void poll();
    const interval = window.setInterval(() => {
      void poll();
    }, 1200);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const folderLookup = useMemo(() => buildFolderLookup(folders), [folders]);
  const activeLinks = useMemo(
    () => links.filter((l) => !l.deletedAt && !l.archivedAt),
    [links],
  );
  const tagCounts = useMemo(() => extractTagCounts(links), [links]);
  const allTags = useMemo(() => tagCounts.map((t) => t.tag), [tagCounts]);
  const duplicateGroups = useMemo(() => findDuplicateGroups(links), [links]);

  const counts = useMemo(() => {
    let unsorted = 0;
    let temp = 0;
    let broken = 0;
    let archive = 0;
    let trash = 0;

    for (const l of links) {
      if (l.deletedAt) {
        trash++;
        continue;
      }
      if (l.archivedAt) {
        archive++;
        continue;
      }
      if (!l.folderId) unsorted++;
      if (l.expiresAt) temp++;
      if (l.linkStatus === 'broken' || l.linkStatus === 'unreachable') broken++;
    }

    return {
      all: activeLinks.length,
      unsorted,
      temp,
      duplicates: duplicateGroups.length,
      broken,
      archive,
      trash,
    };
  }, [links, activeLinks.length, duplicateGroups.length]);

  const visibleLinks = useMemo(() => {
    let pool: LinkItem[];

    if (selectedFolderId) {
      const subtree = getFolderSubtreeIds(selectedFolderId, folders);
      pool = activeLinks.filter((l) => l.folderId !== null && subtree.has(l.folderId));
    } else {
      switch (activeView) {
        case 'unsorted':
          pool = activeLinks.filter((l) => l.folderId === null);
          break;
        case 'temp':
          pool = activeLinks.filter((l) => l.expiresAt !== null);
          break;
        case 'broken':
          pool = activeLinks.filter(
            (l) => l.linkStatus === 'broken' || l.linkStatus === 'unreachable',
          );
          break;
        case 'archive':
          pool = links.filter((l) => !l.deletedAt && l.archivedAt !== null);
          break;
        case 'trash':
          pool = links.filter((l) => l.deletedAt !== null);
          break;
        case 'all':
        case 'duplicates':
        default:
          pool = activeLinks;
          break;
      }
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
    activeLinks,
    folders,
    selectedFolderId,
    activeView,
    selectedTag,
    query,
    prefs.sortField,
    prefs.sortDirection,
  ]);

  // Prune selection when items leave view
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const visibleSet = new Set(visibleLinks.map((l) => l.id));
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleSet.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [visibleLinks]);

  const selectView = (view: SmartView) => {
    setActiveView(view);
    setSelectedFolderId(null);
    setSelectedIds(new Set());
    setMobileSidebarOpen(false);
  };

  const selectFolder = (folderId: string | null) => {
    if (folderId === null) {
      selectView('unsorted');
      return;
    }
    setSelectedFolderId(folderId);
    setActiveView('all');
    setSelectedIds(new Set());
    setMobileSidebarOpen(false);
  };

  const handleToggleSelect = (id: string, shiftKey: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastSelectedId) {
        const start = visibleLinks.findIndex((l) => l.id === lastSelectedId);
        const end = visibleLinks.findIndex((l) => l.id === id);
        if (start !== -1 && end !== -1) {
          const [lo, hi] = start < end ? [start, end] : [end, start];
          for (let i = lo; i <= hi; i++) {
            const row = visibleLinks[i];
            if (row) next.add(row.id);
          }
          return next;
        }
      }
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setLastSelectedId(id);
  };

  const handleSelectAllVisible = () => {
    if (selectedIds.size === visibleLinks.length && visibleLinks.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleLinks.map((l) => l.id)));
    }
  };

  const handleStartBrokenScan = async () => {
    try {
      if (typeof browser !== 'undefined' && browser.runtime?.sendMessage) {
        const res = (await browser.runtime.sendMessage({
          type: 'START_BROKEN_SCAN',
        } satisfies ExtensionMessage)) as BrokenScanProgress | undefined;
        if (res) setScanProgress(res);
        showNotice('Scanning saved links in background...');
        return;
      }
    } catch {
      // Fallback to direct scan (e.g., standalone preview)
    }
    showNotice('Scanning saved links...');
    const res = await runBrokenLinkScan();
    setScanProgress(res);
  };

  const handleStopBrokenScan = async () => {
    try {
      if (typeof browser !== 'undefined' && browser.runtime?.sendMessage) {
        await browser.runtime.sendMessage({
          type: 'CANCEL_BROKEN_SCAN',
        } satisfies ExtensionMessage);
      } else {
        await requestCancelScan();
      }
      showNotice('Stopping broken link scan...');
    } catch {
      await requestCancelScan();
    }
  };

  const handleDropOnSmartView = async (
    e: React.DragEvent,
    target: 'unsorted' | 'archive' | 'trash',
  ) => {
    e.preventDefault();
    setDropTargetView(null);
    const raw = e.dataTransfer.getData(DRAG_LINK_IDS_MIME);
    if (!raw) return;
    try {
      const ids = JSON.parse(raw) as string[];
      if (!Array.isArray(ids) || ids.length === 0) return;
      if (target === 'unsorted') {
        await moveLinksToFolder(ids, null);
        showNotice(`Moved ${ids.length} ${ids.length === 1 ? 'link' : 'links'} to Unsorted`);
      } else if (target === 'archive') {
        await archiveLinks(ids);
        showNotice(`Archived ${ids.length} ${ids.length === 1 ? 'link' : 'links'}`);
      } else if (target === 'trash') {
        await trashLinks(ids);
        showNotice(`Moved ${ids.length} ${ids.length === 1 ? 'link' : 'links'} to Trash`);
      }
      setSelectedIds(new Set());
    } catch {
      // Ignore invalid payload
    }
  };

  // Two-state quick theme toggle following Modern Web Guidance: switches between current opposite and system
  const handleQuickThemeToggle = () => {
    const target = effectiveTheme === 'dark' ? 'light' : 'dark';
    if (target === systemTheme) {
      void setTheme('system');
    } else {
      void setTheme(target);
    }
  };

  const headingTitle = selectedFolderId
    ? folderLookup.pathById.get(selectedFolderId) ?? 'Folder'
    : activeView === 'all'
      ? isSimple
        ? 'All bookmarks'
        : 'All links'
      : activeView === 'unsorted'
        ? 'Unsorted'
        : activeView === 'temp'
          ? 'Temp links'
          : activeView === 'duplicates'
            ? 'Duplicate links'
            : activeView === 'broken'
              ? 'Broken links'
              : activeView === 'archive'
                ? 'Archive'
                : 'Trash';

  const selectedArray = Array.from(selectedIds);
  const isTrashView = !selectedFolderId && activeView === 'trash';
  const isArchiveView = !selectedFolderId && activeView === 'archive';
  const isDuplicatesView = !selectedFolderId && activeView === 'duplicates';
  const isBrokenView = !selectedFolderId && activeView === 'broken';

  const navItems: {
    id: SmartView;
    label: string;
    count: number;
    icon: React.ReactNode;
    droppable?: 'unsorted' | 'archive' | 'trash';
    highlightCount?: boolean;
    complexOnly?: boolean;
  }[] = [
    { id: 'all', label: isSimple ? 'All bookmarks' : 'All links', count: counts.all, icon: <Bookmarks size={15} weight="duotone" /> },
    {
      id: 'unsorted',
      label: 'Unsorted',
      count: counts.unsorted,
      icon: <Tray size={15} weight="duotone" />,
      droppable: 'unsorted',
    },
    { id: 'temp', label: 'Temp', count: counts.temp, icon: <Clock size={15} weight="duotone" />, complexOnly: true },
    {
      id: 'duplicates',
      label: 'Duplicates',
      count: counts.duplicates,
      icon: <CopySimple size={15} weight="duotone" />,
      highlightCount: counts.duplicates > 0,
      complexOnly: true,
    },
    {
      id: 'broken',
      label: 'Broken links',
      count: counts.broken,
      icon: <LinkBreak size={15} weight="duotone" />,
      highlightCount: counts.broken > 0,
      complexOnly: true,
    },
    {
      id: 'archive',
      label: 'Archive',
      count: counts.archive,
      icon: <Archive size={15} weight="duotone" />,
      droppable: 'archive',
      complexOnly: true,
    },
    {
      id: 'trash',
      label: 'Trash',
      count: counts.trash,
      icon: <Trash size={15} weight="duotone" />,
      droppable: 'trash',
      complexOnly: true,
    },
  ];

  const visibleNavItems = isSimple ? navItems.filter((item) => !item.complexOnly) : navItems;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--surface)]">
      {/* Sidebar header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <BrandMark size={20} />
          <div className="min-w-0">
            <div className="truncate text-[13.5px] font-semibold tracking-tight text-[var(--text)]">
              Not a Bookmark
            </div>
            <div className="text-[10.5px] text-[var(--text-muted)]">Private link vault</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Close sidebar"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] md:hidden"
        >
          <X size={15} />
        </button>
      </div>

      {/* Primary action */}
      <div className="p-3 pb-2">
        <button
          type="button"
          onClick={() => setAddModalOpen(true)}
          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-[12px] font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
        >
          <Plus size={14} weight="bold" />
          <span>Save URL</span>
        </button>
      </div>

      {/* Scrollable navigation */}
      <nav aria-label="Vault navigation" className="flex-1 space-y-5 overflow-y-auto px-2.5 py-2">
        {/* Views */}
        <div className="space-y-0.5">
          {visibleNavItems.map((item) => {
            const active = !selectedFolderId && activeView === item.id;
            const isDropHighlight = item.droppable && dropTargetView === item.droppable;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectView(item.id)}
                onDragOver={(e) => {
                  if (item.droppable && e.dataTransfer.types.includes(DRAG_LINK_IDS_MIME)) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    setDropTargetView(item.droppable);
                  }
                }}
                onDragLeave={() => {
                  if (item.droppable && dropTargetView === item.droppable) {
                    setDropTargetView(null);
                  }
                }}
                onDrop={(e) => {
                  if (item.droppable) {
                    void handleDropOnSmartView(e, item.droppable);
                  }
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors ${
                  isDropHighlight
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]'
                    : active
                      ? 'bg-[var(--surface-hover)] font-medium text-[var(--text)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className={active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  className={`font-mono-meta rounded px-1.5 py-0.5 text-[11px] ${
                    item.highlightCount
                      ? 'bg-[var(--warn-soft)] font-semibold text-[var(--warn)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Nested Folder Tree */}
        <FolderTree
          folders={folders}
          activeLinks={activeLinks}
          selectedFolderId={selectedFolderId}
          onSelectFolder={(id) => selectFolder(id)}
          onActionNotice={showNotice}
        />

        {/* Tags (Complex mode only) */}
        {!isSimple && (
          <div>
            <div className="mb-1 flex items-center justify-between px-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Tags
              </span>
              {selectedTag && (
                <button
                  type="button"
                  onClick={() => setSelectedTag(null)}
                  className="text-[10.5px] font-medium text-[var(--accent)] hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            {tagCounts.length === 0 ? (
              <p className="px-2 py-1 text-[11.5px] text-[var(--text-muted)]">
                Tags added to links will appear here.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1 px-1.5 py-1">
                {tagCounts.map((item) => {
                  const active = selectedTag === item.tag;
                  return (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => {
                        setSelectedTag((prev) => (prev === item.tag ? null : item.tag));
                        setMobileSidebarOpen(false);
                      }}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11.5px] transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
                      }`}
                    >
                      <Hash size={10} />
                      <span>{item.tag}</span>
                      <span className="font-mono-meta text-[10px] opacity-65">{item.count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </nav>

      {/* Bottom utilities */}
      <div className="space-y-1 border-t border-[var(--border)] p-2.5">
        <button
          type="button"
          onClick={() => {
            setImportModalOpen(true);
            setMobileSidebarOpen(false);
          }}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
        >
          <DownloadSimple size={15} />
          <span>Import &amp; Evict bookmarks</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setBackupModalOpen(true);
            setMobileSidebarOpen(false);
          }}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
        >
          <GearSix size={15} />
          <span>Settings &amp; Backup</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[252px] shrink-0 border-r border-[var(--border)] md:block">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-50 h-full w-[272px] max-w-[84vw] border-r border-[var(--border)] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Toolbar */}
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2.5">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label="Open navigation sidebar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] md:hidden"
          >
            <SidebarSimple size={16} />
          </button>

          {/* Search */}
          <div className="relative min-w-[180px] flex-1 max-w-[460px]">
            <MagnifyingGlass
              size={15}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isSimple
                  ? 'Search bookmarks... (/)'
                  : 'Search title, URL, #tag, in:folder... (/)'
              }
              aria-label="Search links"
              className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8 text-[12.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {/* Sort Field */}
            <div className="flex items-center">
              <select
                aria-label="Sort links by"
                value={prefs.sortField}
                onChange={(e) => updatePrefs({ sortField: e.target.value as SortField })}
                className="h-8 rounded-l-md border border-r-0 border-[var(--border)] bg-[var(--bg)] px-2.5 text-[12px] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="createdAt">Sort: Date added</option>
                <option value="updatedAt">Sort: Updated</option>
                <option value="title">Sort: Title</option>
                <option value="url">Sort: URL</option>
                <option value="tags">Sort: Tags</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  updatePrefs({ sortDirection: prefs.sortDirection === 'asc' ? 'desc' : 'asc' })
                }
                title={
                  prefs.sortDirection === 'asc'
                    ? 'Ascending (click to flip)'
                    : 'Descending (click to flip)'
                }
                aria-label="Toggle sort direction"
                className="inline-flex h-8 w-8 items-center justify-center rounded-r-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                {prefs.sortDirection === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
              </button>
            </div>

            {/* Mode Switch: Simple (default) vs Complex */}
            <ModeSwitch
              mode={prefs.uiMode}
              onChange={(uiMode) => updatePrefs({ uiMode })}
            />

            {/* View Toggle (Complex mode only) */}
            {!isSimple && (
              <div
                className="inline-flex h-8 items-center rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5"
                role="group"
                aria-label="View mode"
              >
                <button
                  type="button"
                  onClick={() => updatePrefs({ viewMode: 'compact' })}
                  aria-pressed={prefs.viewMode === 'compact'}
                  title="Classic bookmark view (logo and title only)"
                  className={`inline-flex h-full items-center gap-1 rounded px-2 text-[11.5px] font-medium ${
                    prefs.viewMode === 'compact'
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text)]'
                  }`}
                >
                  <Rows size={14} />
                  <span className="hidden lg:inline">Compact</span>
                </button>
                <button
                  type="button"
                  onClick={() => updatePrefs({ viewMode: 'list' })}
                  aria-pressed={prefs.viewMode === 'list'}
                  title="Detailed list view"
                  className={`inline-flex h-full items-center gap-1 rounded px-2 text-[11.5px] font-medium ${
                    prefs.viewMode === 'list'
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text)]'
                  }`}
                >
                  <ListIcon size={14} />
                  <span className="hidden sm:inline">List</span>
                </button>
                <button
                  type="button"
                  onClick={() => updatePrefs({ viewMode: 'cards' })}
                  aria-pressed={prefs.viewMode === 'cards'}
                  title="Visual cards view"
                  className={`inline-flex h-full items-center gap-1 rounded px-2 text-[11.5px] font-medium ${
                    prefs.viewMode === 'cards'
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text)]'
                  }`}
                >
                  <SquaresFour size={14} />
                  <span className="hidden sm:inline">Cards</span>
                </button>
              </div>
            )}

            {/* Command Palette trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              title="Open Command Palette (Ctrl+K or Alt+K)"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <Command size={14} />
              <span className="hidden lg:inline">Palette</span>
              <kbd className="nab-kbd hidden sm:inline-flex">Alt+K</kbd>
            </button>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={handleQuickThemeToggle}
              title={`Switch to ${effectiveTheme === 'dark' ? 'light' : 'dark'} theme`}
              aria-label={`Switch to ${effectiveTheme === 'dark' ? 'light' : 'dark'} theme`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              {effectiveTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          </div>
        </header>

        {/* Subheader: Title, active tag pill, and Bulk Actions */}
        <div className="shrink-0 border-b border-[var(--border)] bg-[var(--bg)] px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h1 className="truncate text-[16px] font-semibold tracking-tight text-[var(--text)]">
                {headingTitle}
              </h1>
              {!isDuplicatesView && (
                <span className="font-mono-meta rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                  {visibleLinks.length}
                </span>
              )}
              {selectedTag && (
                <button
                  type="button"
                  onClick={() => setSelectedTag(null)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--accent)]"
                >
                  #{selectedTag}
                  <X size={11} weight="bold" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isSimple && !isDuplicatesView && visibleLinks.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllVisible}
                  className="h-7 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                >
                  {selectedIds.size === visibleLinks.length ? 'Deselect all' : 'Select all'}
                </button>
              )}

              {isBrokenView && (
                <button
                  type="button"
                  onClick={() =>
                    void (scanProgress.running ? handleStopBrokenScan() : handleStartBrokenScan())
                  }
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[11.5px] font-semibold ${
                    scanProgress.running
                      ? 'border border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]'
                      : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
                  }`}
                >
                  {scanProgress.running ? (
                    <>
                      <StopCircle size={14} weight="bold" />
                      <span>
                        Stop scan ({scanProgress.checked}/{scanProgress.total})
                      </span>
                    </>
                  ) : (
                    <>
                      <LinkBreak size={14} weight="bold" />
                      <span>Scan all links</span>
                    </>
                  )}
                </button>
              )}

              {isTrashView && counts.trash > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void (async () => {
                        const ids = visibleLinks.map((l) => l.id);
                        await restoreLinksFromTrash(ids);
                        showNotice(`Restored ${ids.length} links from Trash`);
                      })()
                    }
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                  >
                    <ArrowCounterClockwise size={13} />
                    Restore all
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmptyTrashConfirmOpen(true)}
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--danger)] px-2.5 text-[11.5px] font-semibold text-white hover:opacity-90"
                  >
                    <Trash size={13} />
                    Empty Trash
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Scan progress bar */}
          {scanProgress.running && (
            <div className="mt-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="font-medium text-[var(--text)]">
                  Checking link health ({scanProgress.checked} of {scanProgress.total})
                </span>
                <span className="font-mono-meta text-[var(--danger)]">
                  {scanProgress.brokenCount} broken
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                <div
                  className="h-full bg-[var(--accent)] transition-all"
                  style={{
                    width: `${
                      scanProgress.total > 0
                        ? Math.round((scanProgress.checked / scanProgress.total) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Bulk Selection Bar */}
          {selectedArray.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2">
              <span className="font-mono-meta text-[12px] font-semibold text-[var(--accent)]">
                {selectedArray.length} selected
              </span>

              <div className="ml-1 flex flex-wrap items-center gap-1.5">
                {!isTrashView && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkMoveTarget(selectedFolderId);
                        setBulkMoveOpen(true);
                      }}
                      className="h-7 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                    >
                      Move folder
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkAddTags([]);
                        setBulkRemoveTags([]);
                        setBulkTagOpen(true);
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                    >
                      <Tag size={12} />
                      Batch tags
                    </button>
                    {isArchiveView ? (
                      <button
                        type="button"
                        onClick={() =>
                          void (async () => {
                            await unarchiveLinks(selectedArray);
                            setSelectedIds(new Set());
                            showNotice(`Restored ${selectedArray.length} links`);
                          })()
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                      >
                        <Archive size={12} />
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void (async () => {
                            await archiveLinks(selectedArray);
                            setSelectedIds(new Set());
                            showNotice(`Archived ${selectedArray.length} links`);
                          })()
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                      >
                        <Archive size={12} />
                        Archive
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void (async () => {
                          await trashLinks(selectedArray);
                          setSelectedIds(new Set());
                          showNotice(`Moved ${selectedArray.length} links to Trash`);
                        })()
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--danger)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                    >
                      <Trash size={12} />
                      Trash
                    </button>
                  </>
                )}

                {isTrashView && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void (async () => {
                          await restoreLinksFromTrash(selectedArray);
                          setSelectedIds(new Set());
                          showNotice(`Restored ${selectedArray.length} links`);
                        })()
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                    >
                      <ArrowCounterClockwise size={12} />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void (async () => {
                          await permanentlyDeleteLinks(selectedArray);
                          setSelectedIds(new Set());
                          showNotice(`Permanently deleted ${selectedArray.length} links`);
                        })()
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--danger)] px-2.5 text-[11.5px] font-semibold text-white hover:opacity-90"
                    >
                      <Trash size={12} />
                      Delete forever
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="ml-auto text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text)]"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {/* Main Content Canvas */}
        <main className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="py-16 text-center text-[13px] text-[var(--text-secondary)]">
              Loading your private vault...
            </div>
          ) : error ? (
            <EmptyState
              icon={<WarningCircle size={22} className="text-[var(--danger)]" />}
              title="Could not open vault database"
              description={error}
              action={
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="h-8 rounded-md bg-[var(--accent)] px-4 text-[12px] font-semibold text-[var(--accent-fg)]"
                >
                  Retry
                </button>
              }
            />
          ) : isDuplicatesView ? (
            <DuplicatesPanel
              groups={duplicateGroups}
              folderLookup={folderLookup}
              onNotice={showNotice}
            />
          ) : visibleLinks.length === 0 ? (
            <EmptyState
              icon={
                isBrokenView ? (
                  <LinkBreak size={22} />
                ) : isTrashView ? (
                  <Trash size={22} />
                ) : isArchiveView ? (
                  <Archive size={22} />
                ) : (
                  <Bookmarks size={22} />
                )
              }
              title={
                query || selectedTag
                  ? 'No links match your filter'
                  : isBrokenView
                    ? 'No broken links flagged'
                    : isTrashView
                      ? 'Trash is empty'
                      : isArchiveView
                        ? 'Archive is empty'
                        : activeView === 'temp'
                          ? 'No temporary links active'
                          : 'No saved links here yet'
              }
              description={
                query || selectedTag
                  ? 'Clear your search or active tag filter to view the rest of this section.'
                  : isBrokenView
                    ? 'Run an on-demand scan to detect 404 pages or unreachable domains across your vault.'
                    : isTrashView
                      ? 'Deleted links land here first so you can restore anything removed by mistake.'
                      : isArchiveView
                        ? 'Expired 7-day and 30-day Temp links automatically move here instead of disappearing.'
                        : activeView === 'temp'
                          ? 'Mark read-later pages as Temp 7d or Temp 30d when saving so they auto-archive later.'
                          : 'Save a page with Alt+S, add a URL manually, or import your existing Chrome/Firefox bookmarks.'
              }
              action={
                query || selectedTag ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setSelectedTag(null);
                    }}
                    className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                  >
                    Clear filters
                  </button>
                ) : isBrokenView ? (
                  <button
                    type="button"
                    disabled={scanProgress.running || activeLinks.length === 0}
                    onClick={() => void handleStartBrokenScan()}
                    className="h-8 rounded-md bg-[var(--accent)] px-3.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    {scanProgress.running ? 'Scanning...' : 'Run broken link scan'}
                  </button>
                ) : !isTrashView && !isArchiveView ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setAddModalOpen(true)}
                      className="h-8 rounded-md bg-[var(--accent)] px-3.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                    >
                      Save a URL
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportModalOpen(true)}
                      className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                    >
                      Import browser bookmarks
                    </button>
                  </>
                ) : undefined
              }
            />
          ) : (
            <LinkCollection
              links={visibleLinks}
              viewMode={isSimple ? 'compact' : prefs.viewMode}
              isTrashView={isTrashView}
              isArchiveView={isArchiveView}
              selectedIds={selectedIds}
              folderLookup={folderLookup}
              onToggleSelect={handleToggleSelect}
              onEdit={setEditingLink}
              onClickTag={(tag) => setSelectedTag(tag)}
              onClickFolder={(fid) => selectFolder(fid)}
              onArchive={async (ids) => {
                await archiveLinks(ids);
                showNotice('Moved to Archive');
              }}
              onUnarchive={async (ids) => {
                await unarchiveLinks(ids);
                showNotice('Restored to active vault');
              }}
              onTrash={async (ids) => {
                await trashLinks(ids);
                showNotice('Moved to Trash');
              }}
              onRestoreTrash={async (ids) => {
                await restoreLinksFromTrash(ids);
                showNotice('Restored from Trash');
              }}
              onDeleteForever={async (ids) => {
                await permanentlyDeleteLinks(ids);
                showNotice('Permanently deleted');
              }}
            />
          )}
        </main>
      </div>

      {/* Live status toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--text)] shadow-lg"
        >
          {notice}
        </div>
      )}

      {/* Modals */}
      <AddLinkModal
        open={addModalOpen}
        defaultFolderId={selectedFolderId}
        folders={folders}
        allTags={allTags}
        onClose={() => setAddModalOpen(false)}
        onSaved={showNotice}
      />

      <LinkEditModal
        link={editingLink}
        folders={folders}
        allTags={allTags}
        onClose={() => setEditingLink(null)}
        onSaved={showNotice}
      />

      <ImportEvictModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onComplete={showNotice}
      />

      <BackupModal
        open={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        uiMode={prefs.uiMode}
        onChangeUiMode={(uiMode) => updatePrefs({ uiMode })}
        themePreference={themePreference}
        systemTheme={systemTheme}
        onChangeTheme={setTheme}
        onNotice={showNotice}
      />

      <DashboardPaletteModal
        open={paletteOpen}
        uiMode={prefs.uiMode}
        onClose={() => setPaletteOpen(false)}
        links={links}
        folders={folders}
        onNavigateView={selectView}
        onSelectFolder={(fid) => selectFolder(fid)}
        onOpenAddLink={() => setAddModalOpen(true)}
        onOpenImport={() => setImportModalOpen(true)}
        onOpenBackup={() => setBackupModalOpen(true)}
      />

      {/* Bulk Move Folder Dialog */}
      <Dialog
        open={bulkMoveOpen}
        onClose={() => setBulkMoveOpen(false)}
        title={`Move ${selectedArray.length} links to folder`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setBulkMoveOpen(false)}
              className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                await moveLinksToFolder(selectedArray, bulkMoveTarget);
                setBulkMoveOpen(false);
                setSelectedIds(new Set());
                showNotice(`Moved ${selectedArray.length} links`);
              }}
              className="h-8 rounded-md bg-[var(--accent)] px-3.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
            >
              Move links
            </button>
          </>
        }
      >
        <div className="min-h-[240px]">
          <span className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
            Destination folder
          </span>
          <FolderPicker
            folders={folders}
            value={bulkMoveTarget}
            onChange={setBulkMoveTarget}
          />
        </div>
      </Dialog>

      {/* Bulk Tag Dialog */}
      <Dialog
        open={bulkTagOpen}
        onClose={() => setBulkTagOpen(false)}
        title={`Edit tags for ${selectedArray.length} links`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setBulkTagOpen(false)}
              className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={bulkAddTags.length === 0 && bulkRemoveTags.length === 0}
              onClick={async () => {
                await batchUpdateTags(selectedArray, bulkAddTags, bulkRemoveTags);
                setBulkTagOpen(false);
                setSelectedIds(new Set());
                showNotice(`Updated tags on ${selectedArray.length} links`);
              }}
              className="h-8 rounded-md bg-[var(--accent)] px-3.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              Apply tags
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <span className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">
              Add tags
            </span>
            <TagInput
              tags={bulkAddTags}
              onChange={setBulkAddTags}
              suggestions={allTags}
              placeholder="Tags to add..."
            />
          </div>
          <div>
            <span className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">
              Remove tags
            </span>
            <TagInput
              tags={bulkRemoveTags}
              onChange={setBulkRemoveTags}
              suggestions={allTags}
              placeholder="Tags to remove..."
            />
          </div>
        </div>
      </Dialog>

      {/* Empty Trash Confirmation Dialog (safe autofocus on Cancel) */}
      <Dialog
        open={emptyTrashConfirmOpen}
        onClose={() => setEmptyTrashConfirmOpen(false)}
        title="Empty Trash permanently?"
        subtitle={`This permanently removes ${counts.trash} trashed ${counts.trash === 1 ? 'link' : 'links'} and cannot be undone.`}
        footer={
          <>
            <button
              type="button"
              autoFocus
              onClick={() => setEmptyTrashConfirmOpen(false)}
              className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                const removed = await emptyTrash();
                setEmptyTrashConfirmOpen(false);
                setSelectedIds(new Set());
                showNotice(`Permanently removed ${removed} links`);
              }}
              className="h-8 rounded-md bg-[var(--danger)] px-3.5 text-[12px] font-semibold text-white hover:opacity-90"
            >
              Empty Trash
            </button>
          </>
        }
      >
        <p className="text-[12.5px] text-[var(--text-secondary)]">
          If you might need any of these links later, cancel and restore them or export a JSON
          backup first.
        </p>
      </Dialog>
    </div>
  );
}
