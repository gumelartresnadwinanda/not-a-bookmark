import { useEffect, useMemo, useRef, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { Favicon } from './Favicon';
import { buildFolderLookup, searchLinks } from '@/lib/search';
import type { Folder, LinkItem, SmartView, UiMode } from '@/lib/types';
import { formatDisplayUrl } from '@/lib/url';

interface DashboardPaletteModalProps {
  open: boolean;
  uiMode: UiMode;
  onClose: () => void;
  links: LinkItem[];
  folders: Folder[];
  onNavigateView: (view: SmartView) => void;
  onSelectFolder: (folderId: string) => void;
  onOpenAddLink: () => void;
  onOpenImport: () => void;
  onOpenBackup: () => void;
}

type PaletteItem =
  | { kind: 'link'; id: string; link: LinkItem; folderPath: string }
  | { kind: 'action'; id: string; title: string; subtitle: string; run: () => void };

export function DashboardPaletteModal({
  open,
  uiMode,
  onClose,
  links,
  folders,
  onNavigateView,
  onSelectFolder,
  onOpenAddLink,
  onOpenImport,
  onOpenBackup,
}: DashboardPaletteModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setQuery('');
      setSelectedIndex(0);
      dialog.showModal();
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  const folderLookup = useMemo(() => buildFolderLookup(folders), [folders]);

  const activeLinks = useMemo(
    () => links.filter((l) => !l.deletedAt && !l.archivedAt),
    [links],
  );

  const actions = useMemo<PaletteItem[]>(
    () => [
      {
        kind: 'action',
        id: 'act-add',
        title: 'Save a new URL',
        subtitle: 'Add a link manually to your private vault',
        run: () => {
          onClose();
          onOpenAddLink();
        },
      },
      {
        kind: 'action',
        id: 'act-import',
        title: 'Import and evict native bookmarks',
        subtitle: 'Migrate Chrome or Firefox bookmarks out of the address bar',
        run: () => {
          onClose();
          onOpenImport();
        },
      },
      {
        kind: 'action',
        id: 'act-duplicates',
        title: 'Review duplicate links',
        subtitle: 'Merge repeated canonical URLs cleanly',
        run: () => {
          onClose();
          onNavigateView('duplicates');
        },
      },
      {
        kind: 'action',
        id: 'act-broken',
        title: 'Open Broken Link Scanner',
        subtitle: 'Find 404 or unreachable pages in your vault',
        run: () => {
          onClose();
          onNavigateView('broken');
        },
      },
      {
        kind: 'action',
        id: 'act-settings',
        title: 'Settings and backup (JSON / HTML)',
        subtitle: 'Theme preference, export, and restore',
        run: () => {
          onClose();
          onOpenBackup();
        },
      },
      ...folders.slice(0, 8).map(
        (f): PaletteItem => ({
          kind: 'action',
          id: `act-folder-${f.id}`,
          title: `Jump to folder: ${folderLookup.pathById.get(f.id) ?? f.name}`,
          subtitle: 'Filter dashboard to this folder',
          run: () => {
            onClose();
            onSelectFolder(f.id);
          },
        }),
      ),
    ],
    [folders, folderLookup, onClose, onNavigateView, onOpenAddLink, onOpenBackup, onOpenImport, onSelectFolder],
  );

  const items = useMemo<PaletteItem[]>(() => {
    const trimmed = query.trim();
    const commandOnly = trimmed.startsWith('>');
    const clean = commandOnly ? trimmed.slice(1).trim().toLowerCase() : trimmed;

    const matchingActions = actions.filter((a) => {
      if (a.kind !== 'action') return false;
      if (!clean) return true;
      return (
        a.title.toLowerCase().includes(clean) || a.subtitle.toLowerCase().includes(clean)
      );
    });

    if (commandOnly) return matchingActions;

    const matchedLinks = clean
      ? searchLinks(activeLinks, clean, folders)
      : [...activeLinks].sort((a, b) => b.updatedAt - a.updatedAt);

    const linkItems: PaletteItem[] = matchedLinks.slice(0, 40).map((link) => ({
      kind: 'link',
      id: link.id,
      link,
      folderPath: link.folderId ? folderLookup.pathById.get(link.folderId) ?? 'Folder' : 'Unsorted',
    }));

    return [...linkItems, ...matchingActions.slice(0, 8)];
  }, [activeLinks, actions, folders, folderLookup, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[data-selected="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const execute = (item: PaletteItem | undefined, newTab: boolean) => {
    if (!item) return;
    if (item.kind === 'action') {
      item.run();
      return;
    }
    onClose();
    if (newTab) {
      window.open(item.link.url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = item.link.url;
    }
  };

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Command Palette"
      className="max-w-[620px]"
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          dialogRef.current?.close();
        }
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) {
            e.preventDefault();
            setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
          } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) {
            e.preventDefault();
            setSelectedIndex((prev) =>
              items.length ? (prev - 1 + items.length) % items.length : 0,
            );
          } else if (e.key === 'Enter') {
            e.preventDefault();
            execute(items[selectedIndex], e.shiftKey || e.ctrlKey || e.metaKey);
          }
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3">
          <MagnifyingGlass size={17} className="shrink-0 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved pages, #tags, in:folder, or >commands..."
            className="min-w-0 flex-1 bg-transparent text-[14px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="nab-kbd">Esc</kbd>
        </div>

        <div ref={listRef} className="max-h-[380px] overflow-y-auto p-1.5" role="listbox">
          {items.length === 0 ? (
            <div className="py-10 text-center text-[12.5px] text-[var(--text-secondary)]">
              No matching links or commands.
            </div>
          ) : (
            items.map((item, idx) => {
              const selected = idx === selectedIndex;
              const prev = items[idx - 1];
              const showHeader = !prev || prev.kind !== item.kind;

              return (
                <div key={item.id}>
                  {showHeader && (
                    <div className="px-2.5 pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      {item.kind === 'link' ? 'Saved Pages' : 'Commands'}
                    </div>
                  )}
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-selected={selected}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={(e) => execute(item, e.shiftKey || e.ctrlKey || e.metaKey)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left ${
                      selected ? 'bg-[var(--surface-subtle)]' : 'hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {item.kind === 'link' ? (
                      <>
                        <Favicon url={item.link.url} faviconUrl={item.link.faviconUrl} size={18} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-[var(--text)]">
                            {item.link.title}
                          </div>
                          {uiMode === 'complex' && (
                            <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-[var(--text-muted)]">
                              <span className="font-mono-meta truncate">
                                {formatDisplayUrl(item.link.url)}
                              </span>
                              <span>&middot;</span>
                              <span className="shrink-0">{item.folderPath}</span>
                            </div>
                          )}
                        </div>
                        {uiMode === 'complex' &&
                          item.link.tags.slice(0, 2).map((t) => (
                            <span
                              key={t}
                              className="shrink-0 rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-secondary)]"
                            >
                              #{t}
                            </span>
                          ))}
                      </>
                    ) : (
                      <>
                        <span className="font-mono-meta flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[var(--border)] bg-[var(--bg)] text-[11px] text-[var(--text-secondary)]">
                          &gt;
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-[var(--text)]">
                            {item.title}
                          </div>
                          <div className="truncate text-[11px] text-[var(--text-muted)]">
                            {item.subtitle}
                          </div>
                        </div>
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="nab-kbd">&crarr;</kbd> Open
            </span>
            <span>
              <kbd className="nab-kbd">&#8679;&crarr;</kbd> New tab
            </span>
            <span>
              <kbd className="nab-kbd">&uarr;&darr;</kbd> Move
            </span>
          </div>
          <span className="font-mono-meta">
            {items.filter((i) => i.kind === 'link').length} links
          </span>
        </div>
      </div>
    </dialog>
  );
}
