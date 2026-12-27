import { useState } from 'react';
import { Clock, Infinity as InfinityIcon } from '@phosphor-icons/react';
import { Dialog } from './Dialog';
import { FolderPicker } from './FolderPicker';
import { TagInput } from './TagInput';
import { saveLink } from '@/lib/db';
import { DAYS_30_MS, DAYS_7_MS } from '@/lib/format';
import type { Folder } from '@/lib/types';

interface AddLinkModalProps {
  open: boolean;
  defaultFolderId: string | null;
  folders: Folder[];
  allTags: string[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function AddLinkModal({
  open,
  defaultFolderId,
  folders,
  allTags,
  onClose,
  onSaved,
}: AddLinkModalProps) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState<string | null>(defaultFolderId);
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [retention, setRetention] = useState<'keep' | '7d' | '30d'>('keep');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setUrl('');
    setTitle('');
    setFolderId(defaultFolderId);
    setTags([]);
    setNote('');
    setRetention('keep');
    setError(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = url.trim();
    if (!raw) {
      setError('Enter a valid URL to save.');
      return;
    }

    let normalizedUrl = raw;
    if (!/^https?:\/\//i.test(normalizedUrl)) {
      normalizedUrl = `https://${normalizedUrl}`;
    }

    try {
      new URL(normalizedUrl);
    } catch {
      setError('That does not look like a valid http or https URL.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const expiresAt =
        retention === '7d'
          ? Date.now() + DAYS_7_MS
          : retention === '30d'
            ? Date.now() + DAYS_30_MS
            : null;

      const result = await saveLink({
        url: normalizedUrl,
        title: title.trim() || undefined,
        folderId,
        tags,
        note: note.trim(),
        expiresAt,
      });

      onSaved(
        result.alreadyExisted
          ? 'Link already existed in your vault (kept existing record)'
          : 'Saved link to private vault',
      );
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save link.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title="Save a link"
      subtitle="Stored privately in Not a Bookmark, never in native browser bookmarks."
      footer={
        <>
          <button
            type="button"
            onClick={handleClose}
            className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="nab-add-link-form"
            disabled={saving || !url.trim()}
            className="h-8 rounded-md bg-[var(--accent)] px-4 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save link'}
          </button>
        </>
      }
    >
      <form id="nab-add-link-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        {error && (
          <div className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-3 py-2 text-[12px] text-[var(--danger)]">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="add-link-url" className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
            URL
          </label>
          <input
            id="add-link-url"
            type="text"
            autoFocus
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/article"
            className="font-mono-meta h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="add-link-title" className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
            Title (optional)
          </label>
          <input
            id="add-link-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Descriptive page title"
            className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[12.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div>
          <span className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
            Folder
          </span>
          <FolderPicker folders={folders} value={folderId} onChange={setFolderId} />
        </div>

        <div>
          <span className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
            Tags
          </span>
          <TagInput tags={tags} onChange={setTags} suggestions={allTags} />
        </div>

        <div>
          <label htmlFor="add-link-note" className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
            Note
          </label>
          <textarea
            id="add-link-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why are you saving this?"
            className="w-full resize-none rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div>
          <span className="mb-1.5 block text-[11.5px] font-medium text-[var(--text-secondary)]">
            Retention
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['keep', 'Keep forever', <InfinityIcon key="k" size={13} />],
                ['7d', 'Temp 7d', <Clock key="7" size={13} />],
                ['30d', 'Temp 30d', <Clock key="30" size={13} />],
              ] as const
            ).map(([key, label, icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRetention(key)}
                className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md border text-[12px] font-medium ${
                  retention === key
                    ? key === 'keep'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
        </div>
      </form>
    </Dialog>
  );
}
