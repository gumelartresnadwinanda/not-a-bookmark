import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import './palette.css';
import type {
  ExtensionMessage,
  PaletteDataResponse,
  SaveFromContentResponse,
} from '@/lib/messaging';
import { buildFolderLookup, extractTagCounts, searchLinks } from '@/lib/search';
import { resolveEffectiveTheme } from '@/lib/theme';
import type { Folder, LinkItem, ThemePreference, UiMode } from '@/lib/types';
import { extractDomain, formatDisplayUrl, isSaveableUrl } from '@/lib/url';

interface ToastState {
  id: number;
  title: string;
  subtitle?: string;
  variant: 'saved' | 'existing' | 'error';
}

type PaletteEntry =
  | {
      kind: 'action';
      id: string;
      title: string;
      subtitle: string;
      badge: string;
      run: () => Promise<void> | void;
    }
  | {
      kind: 'link';
      id: string;
      link: LinkItem;
      folderPath: string;
    };

function scrapeCurrentPageMeta() {
  const getMeta = (selectors: string[]): string => {
    for (const sel of selectors) {
      const el = document.querySelector<HTMLMetaElement>(sel);
      const val = el?.getAttribute('content')?.trim();
      if (val) return val;
    }
    return '';
  };

  const resolveUrl = (raw: string): string => {
    if (!raw) return '';
    try {
      const u = new URL(raw, location.href);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
    } catch {
      return '';
    }
  };

  const iconEl =
    document.querySelector<HTMLLinkElement>('link[rel="icon"][sizes*="32"]') ??
    document.querySelector<HTMLLinkElement>('link[rel="shortcut icon"]') ??
    document.querySelector<HTMLLinkElement>('link[rel="icon"]');

  return {
    url: location.href,
    title: document.title.trim() || location.href,
    description: getMeta([
      'meta[property="og:description"]',
      'meta[name="description"]',
      'meta[name="twitter:description"]',
    ]).slice(0, 320),
    imageUrl: resolveUrl(
      getMeta([
        'meta[property="og:image"]',
        'meta[property="og:image:secure_url"]',
        'meta[name="twitter:image"]',
      ]),
    ),
    faviconUrl: resolveUrl(iconEl?.getAttribute('href')?.trim() || ''),
  };
}

interface OverlayProps {
  controller: {
    register: (handlers: {
      togglePalette: () => void;
      showToast: (toast: Omit<ToastState, 'id'>) => void;
      setTheme: (theme: ThemePreference) => void;
      setUiMode: (mode: UiMode) => void;
    }) => void;
  };
}

function PaletteOverlay({ controller }: OverlayProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [activeFolderFilter, setActiveFolderFilter] = useState<string | null>(null);
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [uiMode, setUiMode] = useState<UiMode>('simple');
  const [themePref, setThemePref] = useState<ThemePreference>('system');
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() =>
    resolveEffectiveTheme('system'),
  );
  const [toast, setToast] = useState<ToastState | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const triggerToast = (next: Omit<ToastState, 'id'>) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ ...next, id: Date.now() });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3400);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const response = (await browser.runtime.sendMessage({
        type: 'GET_PALETTE_DATA',
      } satisfies ExtensionMessage)) as PaletteDataResponse | undefined;
      if (response) {
        setLinks(response.links ?? []);
        setFolders(response.folders ?? []);
        if (response.uiMode) {
          setUiMode(response.uiMode);
        }
        if (response.theme) {
          setThemePref(response.theme);
          setEffectiveTheme(resolveEffectiveTheme(response.theme));
        }
      }
    } catch {
      // Extension context may be reloading
    } finally {
      setLoading(false);
    }
  };

  const closePalette = () => {
    setOpen(false);
    setQuery('');
    setActiveFolderFilter(null);
    setActiveTagFilter(null);
    setSelectedIndex(0);
    const prev = previousFocusRef.current;
    if (prev && typeof prev.focus === 'function') {
      requestAnimationFrame(() => prev.focus());
    }
  };

  useEffect(() => {
    controller.register({
      togglePalette: () => {
        setOpen((prev) => {
          if (prev) {
            return false;
          }
          previousFocusRef.current = document.activeElement as HTMLElement | null;
          setQuery('');
          setActiveFolderFilter(null);
          setActiveTagFilter(null);
          setSelectedIndex(0);
          void loadData();
          return true;
        });
      },
      showToast: triggerToast,
      setTheme: (nextTheme) => {
        setThemePref(nextTheme);
        setEffectiveTheme(resolveEffectiveTheme(nextTheme));
      },
      setUiMode: (nextMode) => {
        setUiMode(nextMode);
      },
    });
  }, [controller]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      setEffectiveTheme(resolveEffectiveTheme(themePref));
    };
    mq.addEventListener('change', onChange);
    setEffectiveTheme(resolveEffectiveTheme(themePref));
    return () => mq.removeEventListener('change', onChange);
  }, [themePref]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [open]);

  const folderLookup = useMemo(() => buildFolderLookup(folders), [folders]);
  const topTags = useMemo(() => extractTagCounts(links).slice(0, 6), [links]);

  const quickActions = useMemo<PaletteEntry[]>(() => {
    const list: PaletteEntry[] = [];
    if (isSaveableUrl(location.href)) {
      list.push({
        kind: 'action',
        id: 'action-save-current',
        title: 'Save current page to Not a Bookmark',
        subtitle: document.title || location.href,
        badge: 'Alt+S',
        run: async () => {
          const meta = scrapeCurrentPageMeta();
          const res = (await browser.runtime.sendMessage({
            type: 'SAVE_LINK_FROM_CONTENT',
            input: { ...meta, folderId: null },
          } satisfies ExtensionMessage)) as SaveFromContentResponse | undefined;
          closePalette();
          if (res) {
            triggerToast({
              title: res.alreadyExisted
                ? 'Already in Not a Bookmark'
                : 'Saved to Not a Bookmark',
              subtitle: res.link.title,
              variant: res.alreadyExisted ? 'existing' : 'saved',
            });
          }
        },
      });
    }

    list.push(
      {
        kind: 'action',
        id: 'action-open-dashboard',
        title: 'Open Full-Page Dashboard',
        subtitle: 'Manage folders, bulk actions, duplicates, and broken links',
        badge: 'Manager',
        run: async () => {
          closePalette();
          await browser.runtime.sendMessage({
            type: 'OPEN_DASHBOARD',
          } satisfies ExtensionMessage);
        },
      },
      {
        kind: 'action',
        id: 'action-open-sidepanel',
        title: 'Open Side Panel',
        subtitle: 'Browse saved pages beside the active tab',
        badge: 'Alt+Shift+B',
        run: async () => {
          closePalette();
          await browser.runtime.sendMessage({
            type: 'OPEN_SIDE_PANEL',
          } satisfies ExtensionMessage);
        },
      },
    );

    return list;
  }, []);

  const entries = useMemo<PaletteEntry[]>(() => {
    const trimmed = query.trim();
    const commandOnly = trimmed.startsWith('>');
    const cleanQuery = commandOnly ? trimmed.slice(1).trim().toLowerCase() : trimmed;

    const matchingActions = quickActions.filter((action) => {
      if (action.kind !== 'action') return false;
      if (!cleanQuery) return true;
      return (
        action.title.toLowerCase().includes(cleanQuery) ||
        action.subtitle.toLowerCase().includes(cleanQuery)
      );
    });

    if (commandOnly) {
      return matchingActions;
    }

    let pool = links;
    if (activeFolderFilter === '__unsorted__') {
      pool = pool.filter((l) => l.folderId === null);
    } else if (activeFolderFilter) {
      pool = pool.filter((l) => l.folderId === activeFolderFilter);
    }
    if (activeTagFilter) {
      pool = pool.filter((l) => l.tags.includes(activeTagFilter));
    }

    const searched = cleanQuery
      ? searchLinks(pool, cleanQuery, folders)
      : [...pool].sort((a, b) => b.updatedAt - a.updatedAt);

    const linkEntries: PaletteEntry[] = searched.slice(0, 40).map((link) => ({
      kind: 'link',
      id: link.id,
      link,
      folderPath: link.folderId ? folderLookup.pathById.get(link.folderId) ?? 'Folder' : 'Unsorted',
    }));

    // When query is empty and no filter selected, show links first then quick actions below,
    // or show save action at top if vault is empty
    if (linkEntries.length === 0) {
      return matchingActions;
    }
    if (!cleanQuery) {
      return [...linkEntries, ...matchingActions];
    }
    return [...linkEntries, ...matchingActions];
  }, [query, quickActions, links, folders, folderLookup, activeFolderFilter, activeTagFilter]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, activeFolderFilter, activeTagFilter]);

  useEffect(() => {
    const selectedEl = listRef.current?.querySelector<HTMLElement>('[data-selected="true"]');
    selectedEl?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const executeEntry = async (entry: PaletteEntry | undefined, newTab: boolean) => {
    if (!entry) return;
    if (entry.kind === 'action') {
      await entry.run();
      return;
    }
    closePalette();
    await browser.runtime.sendMessage({
      type: 'OPEN_URL',
      url: entry.link.url,
      newTab,
    } satisfies ExtensionMessage);
  };

  return (
    <div className="nab-root" data-theme={effectiveTheme}>
      {open && (
        <div
          className="nab-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              closePalette();
            }
          }}
        >
          <div
            className="nab-palette"
            role="dialog"
            aria-modal="true"
            aria-label="Not a Bookmark Command Palette"
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                e.preventDefault();
                closePalette();
              } else if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) {
                e.preventDefault();
                setSelectedIndex((prev) =>
                  entries.length > 0 ? (prev + 1) % entries.length : 0,
                );
              } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) {
                e.preventDefault();
                setSelectedIndex((prev) =>
                  entries.length > 0 ? (prev - 1 + entries.length) % entries.length : 0,
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const openInNewTab = e.shiftKey || e.ctrlKey || e.metaKey;
                void executeEntry(entries[selectedIndex], openInNewTab);
              }
            }}
          >
            {/* Search bar */}
            <div className="nab-search-row">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="#181715" stroke="#3B3833" strokeWidth="1" />
                <path
                  d="M7.5 5.25H16.5C17.05 5.25 17.5 5.7 17.5 6.25V18.75L12 15.1L6.5 18.75V6.25C6.5 5.7 6.95 5.25 7.5 5.25Z"
                  fill="#E86A33"
                />
                <line x1="4.75" y1="5.5" x2="19.25" y2="18.5" stroke="#181715" strokeWidth="3.2" strokeLinecap="round" />
                <line x1="4.75" y1="5.5" x2="19.25" y2="18.5" stroke="#F7F6F3" strokeWidth="1.75" strokeLinecap="round" />
              </svg>
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search saved pages, #tags, in:folder, or >commands..."
                className="nab-search-input"
              />
              <kbd className="nab-kbd">Esc</kbd>
            </div>

            {/* Quick filter chips (Complex mode only) */}
            {uiMode === 'complex' && (folders.length > 0 || topTags.length > 0) && (
              <div className="nab-filter-strip">
                <button
                  type="button"
                  className="nab-chip"
                  data-active={activeFolderFilter === null && activeTagFilter === null}
                  onClick={() => {
                    setActiveFolderFilter(null);
                    setActiveTagFilter(null);
                  }}
                >
                  All ({links.length})
                </button>
                <button
                  type="button"
                  className="nab-chip"
                  data-active={activeFolderFilter === '__unsorted__'}
                  onClick={() => {
                    setActiveFolderFilter((prev) =>
                      prev === '__unsorted__' ? null : '__unsorted__',
                    );
                  }}
                >
                  Unsorted
                </button>
                {folders.slice(0, 5).map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    className="nab-chip"
                    data-active={activeFolderFilter === folder.id}
                    onClick={() =>
                      setActiveFolderFilter((prev) => (prev === folder.id ? null : folder.id))
                    }
                  >
                    {folder.name}
                  </button>
                ))}
                {topTags.map((item) => (
                  <button
                    key={item.tag}
                    type="button"
                    className="nab-chip"
                    data-active={activeTagFilter === item.tag}
                    onClick={() =>
                      setActiveTagFilter((prev) => (prev === item.tag ? null : item.tag))
                    }
                  >
                    #{item.tag}
                  </button>
                ))}
              </div>
            )}

            {/* Results */}
            <div ref={listRef} className="nab-list" role="listbox">
              {loading && links.length === 0 ? (
                <div className="nab-empty">
                  <div className="nab-empty-title">Loading private vault...</div>
                </div>
              ) : entries.length === 0 ? (
                <div className="nab-empty">
                  <div className="nab-empty-title">No matching pages</div>
                  <div className="nab-empty-sub">
                    Try a different search term or type &ldquo;&gt;&rdquo; for quick commands.
                  </div>
                </div>
              ) : (
                entries.map((entry, idx) => {
                  const selected = idx === selectedIndex;
                  const prevEntry = entries[idx - 1];
                  const showSectionHeader = !prevEntry || prevEntry.kind !== entry.kind;

                  return (
                    <React.Fragment key={entry.id}>
                      {showSectionHeader && (
                        <div className="nab-section-label">
                          {entry.kind === 'link' ? 'Saved Pages' : 'Quick Actions'}
                        </div>
                      )}
                      {entry.kind === 'action' ? (
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          data-selected={selected}
                          className="nab-row"
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => void executeEntry(entry, false)}
                        >
                          <span className="nab-row-icon">&gt;</span>
                          <span className="nab-row-body">
                            <div className="nab-row-title">{entry.title}</div>
                            <div className="nab-row-meta">{entry.subtitle}</div>
                          </span>
                          <span className="nab-kbd">{entry.badge}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          data-selected={selected}
                          className="nab-row"
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={(e) =>
                            void executeEntry(entry, e.shiftKey || e.ctrlKey || e.metaKey)
                          }
                        >
                          <span className="nab-row-icon">
                            {entry.link.faviconUrl ? (
                              <img src={entry.link.faviconUrl} alt="" />
                            ) : (
                              extractDomain(entry.link.url)[0]?.toUpperCase() || '?'
                            )}
                          </span>
                          <span className="nab-row-body">
                            <div className="nab-row-title">{entry.link.title}</div>
                            {uiMode === 'complex' && (
                              <div className="nab-row-meta">
                                <span className="nab-mono">{formatDisplayUrl(entry.link.url)}</span>
                                <span>&middot;</span>
                                <span>{entry.folderPath}</span>
                                {entry.link.note && (
                                  <>
                                    <span>&middot;</span>
                                    <span>{entry.link.note}</span>
                                  </>
                                )}
                              </div>
                            )}
                          </span>
                          {uiMode === 'complex' &&
                            entry.link.tags.slice(0, 2).map((tag) => (
                              <span key={tag} className="nab-tag-pill">
                                #{tag}
                              </span>
                            ))}
                        </button>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="nab-footer">
              <div className="nab-footer-hints">
                <span>
                  <kbd className="nab-kbd">&crarr;</kbd> Open
                </span>
                <span>
                  <kbd className="nab-kbd">&#8679;&crarr;</kbd> New tab
                </span>
                <span>
                  <kbd className="nab-kbd">&uarr;&darr;</kbd> Navigate
                </span>
              </div>
              <span className="nab-mono">
                {entries.filter((e) => e.kind === 'link').length} shown
              </span>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="nab-toast" data-variant={toast.variant} role="status" aria-live="polite">
          <span className="nab-toast-dot" aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <div className="nab-toast-title">{toast.title}</div>
            {toast.subtitle && <div className="nab-toast-sub">{toast.subtitle}</div>}
            <button
              type="button"
              className="nab-toast-btn"
              onClick={() => {
                setToast(null);
                void browser.runtime.sendMessage({
                  type: 'OPEN_DASHBOARD',
                } satisfies ExtensionMessage);
              }}
            >
              Open Dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    let handlers: {
      togglePalette: () => void;
      showToast: (toast: Omit<ToastState, 'id'>) => void;
      setTheme: (theme: ThemePreference) => void;
      setUiMode: (mode: UiMode) => void;
    } | null = null;

    const controller = {
      register: (next: NonNullable<typeof handlers>) => {
        handlers = next;
      },
    };

    const ui = await createShadowRootUi(ctx, {
      name: 'not-a-bookmark-palette',
      position: 'overlay',
      zIndex: 2147483647,
      onMount: (container) => {
        const wrapper = document.createElement('div');
        container.append(wrapper);
        const root = ReactDOM.createRoot(wrapper);
        root.render(<PaletteOverlay controller={controller} />);
        return root;
      },
      onRemove: (root) => {
        root?.unmount();
      },
    });

    ui.mount();

    const onMessage = (rawMessage: unknown) => {
      const msg = rawMessage as ExtensionMessage | undefined;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

      if (msg.type === 'TOGGLE_PALETTE') {
        handlers?.togglePalette();
      } else if (msg.type === 'SHOW_TOAST') {
        handlers?.showToast({
          title: msg.title,
          subtitle: msg.subtitle,
          variant: msg.variant ?? 'saved',
        });
      } else if (msg.type === 'THEME_CHANGED') {
        handlers?.setTheme(msg.theme);
      } else if (msg.type === 'UI_MODE_CHANGED') {
        handlers?.setUiMode(msg.uiMode);
      }
    };

    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => {
      browser.runtime.onMessage.removeListener(onMessage);
    });
  },
});
