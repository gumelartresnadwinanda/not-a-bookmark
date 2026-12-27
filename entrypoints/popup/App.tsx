import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Command,
  Copy,
  Infinity as InfinityIcon,
  SidebarSimple,
  SquaresFour,
  Trash,
} from '@phosphor-icons/react';
import { BrandMark } from '@/components/BrandMark';
import { Favicon } from '@/components/Favicon';
import { FolderPicker } from '@/components/FolderPicker';
import { ModeSwitch } from '@/components/ModeSwitch';
import { TagInput } from '@/components/TagInput';
import { usePreferences } from '@/hooks/usePreferences';
import { useTheme } from '@/hooks/useTheme';
import { useVault } from '@/hooks/useVault';
import { extractTabMetadata, openDashboardTab, openSidePanel } from '@/lib/browser-actions';
import { saveLink, trashLinks, updateLink } from '@/lib/db';
import { DAYS_30_MS, DAYS_7_MS, formatExpiryCountdown } from '@/lib/format';
import { extractTagCounts } from '@/lib/search';
import type { LinkItem } from '@/lib/types';
import { formatDisplayUrl, isSaveableUrl } from '@/lib/url';

type SaveBannerState =
  | { kind: 'loading' }
  | { kind: 'saved' }
  | { kind: 'existing'; restored: boolean }
  | { kind: 'unsaveable'; reason: string }
  | { kind: 'error'; message: string };

export function PopupApp() {
  useTheme();
  const { links, folders } = useVault();
  const { prefs, updatePrefs } = usePreferences();

  const isSimple = prefs.uiMode === 'simple';

  const [banner, setBanner] = useState<SaveBannerState>({ kind: 'loading' });
  const [activeLink, setActiveLink] = useState<LinkItem | null>(null);
  const [activeWindowId, setActiveWindowId] = useState<number | undefined>(undefined);

  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [saveIndicator, setSaveIndicator] = useState<'idle' | 'saving' | 'synced'>('idle');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const initializedRef = useRef(false);
  const persistTimerRef = useRef<number | null>(null);

  const allTags = useMemo(() => extractTagCounts(links).map((t) => t.tag), [links]);

  const recentLinks = useMemo(
    () =>
      links
        .filter((l) => !l.deletedAt && !l.archivedAt)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 6),
    [links],
  );

  // Instant auto-save on popup open
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    void (async () => {
      try {
        const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
        setActiveWindowId(tab?.windowId);

        if (!tab || !isSaveableUrl(tab.url)) {
          setBanner({
            kind: 'unsaveable',
            reason: 'Browser system pages cannot be saved, but your saved links are ready below.',
          });
          return;
        }

        const meta = await extractTabMetadata(tab);
        const result = await saveLink({
          url: meta.url,
          title: meta.title,
          description: meta.description,
          imageUrl: meta.imageUrl,
          faviconUrl: meta.faviconUrl,
          folderId: null,
        });

        setActiveLink(result.link);
        setTitle(result.link.title);
        setFolderId(result.link.folderId);
        setTags(result.link.tags);
        setNote(result.link.note);
        setExpiresAt(result.link.expiresAt);

        if (result.alreadyExisted) {
          setBanner({ kind: 'existing', restored: result.wasRestoredFromArchiveOrTrash });
        } else {
          setBanner({ kind: 'saved' });
        }
      } catch (err) {
        setBanner({
          kind: 'error',
          message: err instanceof Error ? err.message : 'Failed to save current tab.',
        });
      }
    })();
  }, []);

  const schedulePersist = (
    linkId: string,
    patch: {
      title?: string;
      folderId?: string | null;
      tags?: string[];
      note?: string;
      expiresAt?: number | null;
    },
    immediate = false,
  ) => {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }

    const commit = async () => {
      setSaveIndicator('saving');
      const updated = await updateLink(linkId, patch);
      if (updated) {
        setActiveLink(updated);
      }
      setSaveIndicator('synced');
    };

    if (immediate) {
      void commit();
    } else {
      persistTimerRef.current = window.setTimeout(() => {
        void commit();
      }, 280);
    }
  };

  useEffect(() => {
    return () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }
    };
  }, []);

  const handleOpenSidePanel = async () => {
    const opened = await openSidePanel(activeWindowId);
    if (opened) {
      window.close();
    } else {
      await openDashboardTab();
      window.close();
    }
  };

  const handleOpenDashboard = async (hash?: string) => {
    await openDashboardTab(hash);
    window.close();
  };

  const handleRemove = async () => {
    if (!activeLink) return;
    await trashLinks([activeLink.id]);
    window.close();
  };

  const handleSaveDuplicateCopy = async () => {
    if (!activeLink) return;
    const dup = await saveLink({
      url: activeLink.url,
      title: activeLink.title,
      description: activeLink.description,
      imageUrl: activeLink.imageUrl,
      faviconUrl: activeLink.faviconUrl,
      folderId: null,
      allowDuplicate: true,
    });
    setActiveLink(dup.link);
    setTitle(dup.link.title);
    setFolderId(dup.link.folderId);
    setTags(dup.link.tags);
    setNote(dup.link.note);
    setExpiresAt(dup.link.expiresAt);
    setBanner({ kind: 'saved' });
  };

  const handleCopyUrl = async () => {
    if (!activeLink) return;
    try {
      await navigator.clipboard.writeText(activeLink.url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1400);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className={`${isSimple ? 'w-[348px]' : 'w-[388px]'} bg-[var(--bg)] text-[var(--text)]`}>
      {/* Header */}
      <header className="flex items-center justify-between gap-1.5 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <BrandMark size={18} />
          <span className="truncate text-[12.5px] font-semibold tracking-tight text-[var(--text)]">
            Not a Bookmark
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <ModeSwitch
            mode={prefs.uiMode}
            compact
            onChange={(uiMode) => updatePrefs({ uiMode })}
          />
          <button
            type="button"
            onClick={() => void handleOpenSidePanel()}
            title="Open Side Panel (Alt+Shift+B)"
            aria-label="Open Side Panel"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <SidebarSimple size={14} />
          </button>
          <button
            type="button"
            onClick={() => void handleOpenDashboard()}
            title="Open Full Manager"
            aria-label="Open Full Manager"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <SquaresFour size={14} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="p-3">
        {banner.kind === 'loading' && (
          <div className="py-8 text-center text-[12px] text-[var(--text-secondary)]">
            Saving active page...
          </div>
        )}

        {banner.kind === 'error' && (
          <div className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-[12px] text-[var(--danger)]">
            {banner.message}
          </div>
        )}

        {banner.kind === 'unsaveable' && (
          <div className="space-y-3">
            <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5">
              <p className="text-[12px] font-medium text-[var(--text)]">
                Nothing to save on this tab
              </p>
              <p className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">{banner.reason}</p>
              <div className="mt-2.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleOpenDashboard('#palette')}
                  className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-2.5 text-[11.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                >
                  <Command size={13} />
                  Quick Search
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenDashboard()}
                  className="inline-flex h-7 items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                >
                  <SquaresFour size={13} />
                  Manager
                </button>
              </div>
            </div>

            {recentLinks.length > 0 && (
              <div>
                <div className="mb-1 flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-medium text-[var(--text-muted)]">Recent</span>
                  <button
                    type="button"
                    onClick={() => void handleOpenDashboard()}
                    className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                  >
                    Open Manager
                  </button>
                </div>
                <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
                  {recentLinks.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          void browser.tabs.create({ url: item.url });
                          window.close();
                        }}
                        className="flex w-full items-center gap-2 px-2.5 py-2 text-left hover:bg-[var(--surface-subtle)]"
                      >
                        <Favicon url={item.url} faviconUrl={item.faviconUrl} size={15} />
                        <span className="truncate text-[12.5px] text-[var(--text)]">
                          {item.title}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {activeLink && (banner.kind === 'saved' || banner.kind === 'existing') && (
          <div className="space-y-2.5">
            {/* Status strip */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                    banner.kind === 'existing'
                      ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                      : 'bg-[var(--ok-soft)] text-[var(--ok)]'
                  }`}
                >
                  <Check size={11} weight="bold" />
                  {banner.kind === 'existing'
                    ? banner.restored
                      ? 'Restored'
                      : 'Already saved'
                    : 'Saved'}
                </span>
                {saveIndicator === 'saving' && (
                  <span className="text-[11px] text-[var(--text-muted)]">Saving...</span>
                )}
                {saveIndicator === 'synced' && (
                  <span className="text-[11px] text-[var(--text-muted)]">Updated</span>
                )}
              </div>

              {banner.kind === 'existing' && !isSimple && (
                <button
                  type="button"
                  onClick={() => void handleSaveDuplicateCopy()}
                  className="text-[11px] font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-2 hover:text-[var(--text)]"
                >
                  Save copy anyway
                </button>
              )}
            </div>

            {/* Title row (clean classic bookmark input in Simple; Title + URL in Complex) */}
            {isSimple ? (
              <div className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 focus-within:border-[var(--accent)]">
                <Favicon url={activeLink.url} faviconUrl={activeLink.faviconUrl} size={16} />
                <input
                  type="text"
                  aria-label="Page title"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    schedulePersist(activeLink.id, { title: e.target.value });
                  }}
                  className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-[var(--text)] focus:outline-none"
                />
              </div>
            ) : (
              <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5">
                <div className="flex items-start gap-2">
                  <Favicon
                    url={activeLink.url}
                    faviconUrl={activeLink.faviconUrl}
                    size={18}
                    className="mt-1"
                  />
                  <div className="min-w-0 flex-1">
                    <input
                      type="text"
                      aria-label="Page title"
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        schedulePersist(activeLink.id, { title: e.target.value });
                      }}
                      className="w-full rounded bg-transparent px-1 py-0.5 text-[13px] font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)] focus:bg-[var(--surface-subtle)] focus:outline-none"
                    />
                    <div className="mt-0.5 flex items-center gap-1.5 px-1">
                      <span className="font-mono-meta truncate text-[11px] text-[var(--text-muted)]">
                        {formatDisplayUrl(activeLink.url)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl()}
                        title="Copy URL"
                        aria-label="Copy URL"
                        className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        {copiedUrl ? (
                          <Check size={12} className="text-[var(--ok)]" />
                        ) : (
                          <Copy size={12} />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Folder */}
            <div>
              <span className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                Folder
              </span>
              <FolderPicker
                folders={folders}
                value={folderId}
                compact
                onChange={(nextFolderId) => {
                  setFolderId(nextFolderId);
                  schedulePersist(activeLink.id, { folderId: nextFolderId }, true);
                }}
              />
            </div>

            {/* Complex-only controls: Tags, Note, Temp Retention */}
            {!isSimple && (
              <>
                <div>
                  <span className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Tags
                  </span>
                  <TagInput
                    tags={tags}
                    suggestions={allTags}
                    compact
                    placeholder="Type tag, press Enter..."
                    onChange={(nextTags) => {
                      setTags(nextTags);
                      schedulePersist(activeLink.id, { tags: nextTags }, true);
                    }}
                  />
                </div>

                <div>
                  <label
                    htmlFor="popup-note"
                    className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    Note
                  </label>
                  <textarea
                    id="popup-note"
                    rows={2}
                    value={note}
                    onChange={(e) => {
                      setNote(e.target.value);
                      schedulePersist(activeLink.id, { note: e.target.value });
                    }}
                    placeholder="Why did you save this page?"
                    className="w-full resize-none rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[12px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Retention
                    </span>
                    {expiresAt && (
                      <span className="font-mono-meta text-[10.5px] text-[var(--warn)]">
                        Auto-archives ({formatExpiryCountdown(expiresAt)})
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setExpiresAt(null);
                        schedulePersist(activeLink.id, { expiresAt: null }, true);
                      }}
                      className={`inline-flex h-7 items-center justify-center gap-1 rounded-md border text-[11.5px] font-medium transition-colors ${
                        expiresAt === null
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <InfinityIcon size={12} />
                      Keep
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = Date.now() + DAYS_7_MS;
                        setExpiresAt(next);
                        schedulePersist(activeLink.id, { expiresAt: next }, true);
                      }}
                      className={`inline-flex h-7 items-center justify-center gap-1 rounded-md border text-[11.5px] font-medium transition-colors ${
                        expiresAt !== null && expiresAt - Date.now() <= DAYS_7_MS + 60_000
                          ? 'border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <Clock size={12} />
                      Temp 7d
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = Date.now() + DAYS_30_MS;
                        setExpiresAt(next);
                        schedulePersist(activeLink.id, { expiresAt: next }, true);
                      }}
                      className={`inline-flex h-7 items-center justify-center gap-1 rounded-md border text-[11.5px] font-medium transition-colors ${
                        expiresAt !== null && expiresAt - Date.now() > DAYS_7_MS + 60_000
                          ? 'border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <Clock size={12} />
                      Temp 30d
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Footer actions */}
            <div className="flex items-center justify-between border-t border-[var(--border)] pt-2.5">
              <button
                type="button"
                onClick={() => void handleRemove()}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                <Trash size={13} />
                Remove
              </button>

              <div className="flex items-center gap-1.5">
                {!isSimple && (
                  <span className="mr-1 flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                    <kbd className="nab-kbd">Alt+K</kbd>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => window.close()}
                  className="h-7 rounded-md bg-[var(--accent)] px-3 text-[11.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
