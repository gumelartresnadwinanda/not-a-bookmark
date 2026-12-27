import { useEffect, useState } from 'react';
import { CheckCircle, DownloadSimple, Warning } from '@phosphor-icons/react';
import { Dialog } from './Dialog';
import {
  importAndOptionallyEvictNativeBookmarks,
  previewNativeBookmarks,
  type NativeImportResult,
} from '@/lib/native-bookmarks';
import type { NativeBookmarkPreview } from '@/lib/types';

interface ImportEvictModalProps {
  open: boolean;
  onClose: () => void;
  onComplete?: (message: string) => void;
}

export function ImportEvictModal({ open, onClose, onComplete }: ImportEvictModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<NativeBookmarkPreview | null>(null);
  const [evictNative, setEvictNative] = useState(false);
  const [confirmEvict, setConfirmEvict] = useState(false);
  const [keepRoots, setKeepRoots] = useState(true);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<NativeImportResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setError(null);
    setEvictNative(false);
    setConfirmEvict(false);
    setLoading(true);
    void (async () => {
      try {
        const data = await previewNativeBookmarks();
        setPreview(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to read native bookmarks.');
      } finally {
        setLoading(false);
      }
    })();
  }, [open]);

  const handleRun = async () => {
    if (running) return;
    if (evictNative && !confirmEvict) return;
    setRunning(true);
    setError(null);
    try {
      const res = await importAndOptionallyEvictNativeBookmarks({
        evictNative,
        preserveRootContainersAsFolders: keepRoots,
      });
      setResult(res);
      onComplete?.(
        res.evictedCount > 0
          ? `Imported ${res.linksImported} links and evicted ${res.evictedCount} native bookmarks`
          : `Imported ${res.linksImported} links from browser bookmarks`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Import and evict native bookmarks"
      subtitle="Move links out of Chrome or Firefox bookmarks so they stop showing in the address bar."
      footer={
        result ? (
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-md bg-[var(--accent)] px-4 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
          >
            Done
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              autoFocus
              className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                loading ||
                running ||
                !preview ||
                preview.totalBookmarks === 0 ||
                (evictNative && !confirmEvict)
              }
              onClick={() => void handleRun()}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 text-[12px] font-semibold disabled:opacity-50 ${
                evictNative
                  ? 'bg-[var(--danger)] text-white hover:opacity-90'
                  : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
              }`}
            >
              <DownloadSimple size={14} weight="bold" />
              {running
                ? 'Importing...'
                : evictNative
                  ? 'Import and remove native bookmarks'
                  : 'Import to vault'}
            </button>
          </>
        )
      }
    >
      {loading ? (
        <p className="py-6 text-center text-[12.5px] text-[var(--text-secondary)]">
          Scanning browser bookmarks...
        </p>
      ) : error ? (
        <div className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-[12.5px] text-[var(--danger)]">
          {error}
        </div>
      ) : result ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5 rounded-md border border-[var(--ok)] bg-[var(--ok-soft)] p-3 text-[var(--ok)]">
            <CheckCircle size={18} weight="fill" className="mt-0.5 shrink-0" />
            <div className="text-[12.5px]">
              <p className="font-semibold">Migration complete</p>
              <p className="mt-0.5 opacity-90">
                Imported {result.linksImported} new links and {result.foldersCreated} folders
                {result.linksSkipped > 0 ? ` (${result.linksSkipped} duplicates skipped)` : ''}.
                {result.evictedCount > 0
                  ? ` Removed ${result.evictedCount} native bookmarks from your browser.`
                  : ''}
              </p>
            </div>
          </div>
          {result.evictionErrors > 0 && (
            <p className="text-[12px] text-[var(--text-secondary)]">
              {result.evictionErrors} protected browser items could not be removed automatically.
            </p>
          )}
        </div>
      ) : preview && preview.totalBookmarks === 0 ? (
        <p className="py-4 text-[12.5px] text-[var(--text-secondary)]">
          No native browser bookmarks were found. Your address bar is already clean.
        </p>
      ) : preview ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
              <div className="font-mono-meta text-[17px] font-semibold text-[var(--text)]">
                {preview.totalBookmarks}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">Native bookmarks</div>
            </div>
            <div className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
              <div className="font-mono-meta text-[17px] font-semibold text-[var(--accent)]">
                {preview.newCount}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">New to import</div>
            </div>
            <div className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
              <div className="font-mono-meta text-[17px] font-semibold text-[var(--text)]">
                {preview.totalFolders}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">Nested folders</div>
            </div>
          </div>

          {preview.alreadySavedCount > 0 && (
            <p className="text-[12px] text-[var(--text-secondary)]">
              {preview.alreadySavedCount} links are already in your vault and will not be duplicated.
            </p>
          )}

          <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5">
            <input
              type="checkbox"
              checked={keepRoots}
              onChange={(e) => setKeepRoots(e.target.checked)}
              className="mt-0.5"
            />
            <span className="text-[12px]">
              <span className="block font-medium text-[var(--text)]">
                Keep browser sections as top-level folders
              </span>
              <span className="text-[var(--text-secondary)]">
                {preview.rootNames.length > 0
                  ? `Preserves ${preview.rootNames.join(', ')} as parent folders.`
                  : 'Places imported folders at top level.'}
              </span>
            </span>
          </label>

          <div className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={evictNative}
                onChange={(e) => {
                  setEvictNative(e.target.checked);
                  if (!e.target.checked) setConfirmEvict(false);
                }}
                className="mt-0.5"
              />
              <span className="text-[12px]">
                <span className="block font-semibold text-[var(--text)]">
                  Evict from native browser bookmarks after importing
                </span>
                <span className="text-[var(--text-secondary)]">
                  Removes imported items from Chrome/Firefox bookmarks so they stop showing up in
                  the address bar.
                </span>
              </span>
            </label>

            {evictNative && (
              <div className="mt-2 rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] p-2.5">
                <div className="flex items-start gap-2 text-[12px] text-[var(--danger)]">
                  <Warning size={15} weight="bold" className="mt-0.5 shrink-0" />
                  <span>
                    Tip: Export a JSON backup afterward if you want a portable copy. Native browser
                    eviction cannot be undone automatically.
                  </span>
                </div>
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[var(--text)]">
                  <input
                    type="checkbox"
                    checked={confirmEvict}
                    onChange={(e) => setConfirmEvict(e.target.checked)}
                  />
                  <span>I confirm removing these native bookmarks after vault import</span>
                </label>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
