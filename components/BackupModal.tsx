import { useRef, useState } from 'react';
import {
  Desktop,
  DownloadSimple,
  FileCode,
  FileJs,
  Moon,
  Sun,
  UploadSimple,
} from '@phosphor-icons/react';
import { Dialog } from './Dialog';
import {
  exportToJson,
  exportToNetscapeHtml,
  importFromJson,
  importFromNetscapeHtml,
} from '@/lib/backup';
import type { ThemePreference, UiMode } from '@/lib/types';

interface BackupModalProps {
  open: boolean;
  onClose: () => void;
  uiMode: UiMode;
  onChangeUiMode: (mode: UiMode) => void;
  themePreference: ThemePreference;
  systemTheme: 'light' | 'dark';
  onChangeTheme: (pref: ThemePreference) => Promise<void>;
  onNotice?: (message: string) => void;
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function BackupModal({
  open,
  onClose,
  uiMode,
  onChangeUiMode,
  themePreference,
  systemTheme,
  onChangeTheme,
  onNotice,
}: BackupModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const dateStamp = new Date().toISOString().slice(0, 10);

  const handleExportJson = async () => {
    setBusy(true);
    try {
      const json = await exportToJson();
      downloadTextFile(`not-a-bookmark-${dateStamp}.json`, json, 'application/json');
      setStatus({ tone: 'ok', text: 'Exported full JSON vault backup.' });
      onNotice?.('Exported JSON backup');
    } catch (err) {
      setStatus({ tone: 'error', text: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExportHtml = async () => {
    setBusy(true);
    try {
      const html = await exportToNetscapeHtml();
      downloadTextFile(`not-a-bookmark-${dateStamp}.html`, html, 'text/html');
      setStatus({ tone: 'ok', text: 'Exported standard Netscape Bookmarks HTML.' });
      onNotice?.('Exported HTML bookmarks');
    } catch (err) {
      setStatus({ tone: 'error', text: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setStatus(null);
    try {
      const text = await file.text();
      const lowerName = file.name.toLowerCase();
      const summary =
        lowerName.endsWith('.html') || lowerName.endsWith('.htm')
          ? await importFromNetscapeHtml(text)
          : await importFromJson(text, importMode);

      const message = `Imported ${summary.linksAdded} links and ${summary.foldersAdded} folders${
        summary.linksSkipped > 0 ? ` (${summary.linksSkipped} duplicates skipped)` : ''
      }.`;
      setStatus({ tone: 'ok', text: message });
      onNotice?.(message);
    } catch (err) {
      setStatus({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not parse backup file.',
      });
    } finally {
      setBusy(false);
    }
  };

  const themeOptions: { value: ThemePreference; label: string; icon: React.ReactNode }[] = [
    {
      value: 'system',
      label: `System (${systemTheme})`,
      icon: <Desktop size={14} />,
    },
    { value: 'light', label: 'Light', icon: <Sun size={14} /> },
    { value: 'dark', label: 'Dark', icon: <Moon size={14} /> },
  ];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Settings and backup"
      subtitle="Appearance, portable exports, and keyboard shortcuts."
      footer={
        <button
          type="button"
          onClick={onClose}
          className="h-8 rounded-md bg-[var(--accent)] px-4 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
        >
          Done
        </button>
      }
    >
      <div className="space-y-5">
        <section>
          <h2 className="mb-2 text-[12px] font-semibold text-[var(--text)]">Interface mode</h2>
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Interface mode">
            <button
              type="button"
              role="radio"
              aria-checked={uiMode === 'simple'}
              onClick={() => onChangeUiMode('simple')}
              className={`rounded-md border p-2.5 text-left transition-colors ${
                uiMode === 'simple'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <div
                className={`text-[12.5px] font-semibold ${
                  uiMode === 'simple' ? 'text-[var(--accent)]' : 'text-[var(--text)]'
                }`}
              >
                Simple (default)
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Classic bookmark look: logo, title, and folders only.
              </div>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={uiMode === 'complex'}
              onClick={() => onChangeUiMode('complex')}
              className={`rounded-md border p-2.5 text-left transition-colors ${
                uiMode === 'complex'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <div
                className={`text-[12.5px] font-semibold ${
                  uiMode === 'complex' ? 'text-[var(--accent)]' : 'text-[var(--text)]'
                }`}
              >
                Complex
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Full manager: tags, notes, cards, temp, duplicates, scanner.
              </div>
            </button>
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-[12px] font-semibold text-[var(--text)]">Appearance</h2>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Color theme">
            {themeOptions.map((opt) => {
              const active = themePreference === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => void onChangeTheme(opt.value)}
                  className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-md border text-[12px] font-medium transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-[12px] font-semibold text-[var(--text)]">Export vault</h2>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExportJson()}
              className="flex items-center gap-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 text-left hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]"
            >
              <FileJs size={18} className="shrink-0 text-[var(--accent)]" weight="duotone" />
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-[12.5px] font-semibold text-[var(--text)]">
                  <span>Full JSON</span>
                  <DownloadSimple size={12} />
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Lossless folders, tags, notes, archive
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExportHtml()}
              className="flex items-center gap-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 text-left hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]"
            >
              <FileCode size={18} className="shrink-0 text-[var(--text-secondary)]" weight="duotone" />
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-[12.5px] font-semibold text-[var(--text)]">
                  <span>Bookmarks HTML</span>
                  <DownloadSimple size={12} />
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Standard Netscape portable format
                </div>
              </div>
            </button>
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-[12px] font-semibold text-[var(--text)]">Import from file</h2>
          <div className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-[12px] text-[var(--text-secondary)]">
                Accepts <span className="font-mono-meta">.json</span> or{' '}
                <span className="font-mono-meta">.html</span> exports
              </span>
              <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`rounded px-2 py-0.5 font-medium ${
                    importMode === 'merge'
                      ? 'bg-[var(--surface-hover)] text-[var(--text)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Merge
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`rounded px-2 py-0.5 font-medium ${
                    importMode === 'replace'
                      ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Replace (JSON)
                </button>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.html,.htm,application/json,text/html"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              <UploadSimple size={14} weight="bold" />
              Choose JSON or HTML file
            </button>
          </div>

          {status && (
            <p
              className={`mt-2 rounded-md border px-3 py-2 text-[12px] ${
                status.tone === 'ok'
                  ? 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
                  : 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]'
              }`}
            >
              {status.text}
            </p>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-[12px] font-semibold text-[var(--text)]">Keyboard shortcuts</h2>
          <div className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--surface)] text-[12px]">
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-[var(--text-secondary)]">Open Command Palette</span>
              <span className="flex items-center gap-1">
                <kbd className="nab-kbd">Alt</kbd>
                <kbd className="nab-kbd">K</kbd>
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-[var(--text-secondary)]">Instant save active page</span>
              <span className="flex items-center gap-1">
                <kbd className="nab-kbd">Alt</kbd>
                <kbd className="nab-kbd">S</kbd>
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-[var(--text-secondary)]">Open Side Panel</span>
              <span className="flex items-center gap-1">
                <kbd className="nab-kbd">Alt</kbd>
                <kbd className="nab-kbd">Shift</kbd>
                <kbd className="nab-kbd">B</kbd>
              </span>
            </div>
          </div>
          <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            Customize shortcuts anytime in your browser&apos;s extension shortcut settings.
          </p>
        </section>
      </div>
    </Dialog>
  );
}
