import { useEffect, useState } from 'react';
import { Archive, ArrowSquareOut, Clock, Infinity as InfinityIcon, Trash } from '@phosphor-icons/react';
import { Dialog } from './Dialog';
import { FolderPicker } from './FolderPicker';
import { TagInput } from './TagInput';
import { archiveLinks, trashLinks, unarchiveLinks, updateLink } from '@/lib/db';
import { DAYS_30_MS, DAYS_7_MS, formatExpiryCountdown } from '@/lib/format';
import type { Folder, LinkItem } from '@/lib/types';

interface LinkEditModalProps {
  link: LinkItem | null;
  folders: Folder[];
  allTags: string[];
  onClose: () => void;
  onSaved?: (message: string) => void;
}

export function LinkEditModal({
  link,
  folders,
  allTags,
  onClose,
  onSaved,
}: LinkEditModalProps) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!link) return;
    setTitle(link.title);
    setUrl(link.url);
    setFolderId(link.folderId);
    setTags(link.tags);
    setNote(link.note);
    setExpiresAt(link.expiresAt);
  }, [link]);

  if (!link) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || saving) return;
    setSaving(true);
    try {
      await updateLink(link.id, {
        title: title.trim() || link.domain,
        url: url.trim(),
        folderId,
        tags,
        note: note.trim(),
        expiresAt,
      });
      onSaved?.('Saved link changes');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const setExpiryPreset = (ms: number | null) => {
    setExpiresAt(ms === null ? null : Date.now() + ms);
  };

  return (
    <Dialog
      open={Boolean(link)}
      onClose={onClose}
      title="Edit saved link"
      subtitle={link.domain}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {link.archivedAt ? (
              <button
                type="button"
                onClick={async () => {
                  await unarchiveLinks([link.id]);
                  onSaved?.('Restored from Archive');
                  onClose();
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                <Archive size={14} />
                Restore
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await archiveLinks([link.id]);
                  onSaved?.('Moved to Archive');
                  onClose();
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                <Archive size={14} />
                Archive
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                await trashLinks([link.id]);
                onSaved?.('Moved to Trash');
                onClose();
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
            >
              <Trash size={14} />
              Trash
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="nab-edit-link-form"
              disabled={saving || !url.trim()}
              className="h-8 rounded-md bg-[var(--accent)] px-3.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </div>
      }
    >
      <form id="nab-edit-link-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        <div>
          <label htmlFor="edit-link-title" className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
            Title
          </label>
          <input
            id="edit-link-title"
            type="text"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="edit-link-url" className="text-[11.5px] font-medium text-[var(--text-secondary)]">
              URL
            </label>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
            >
              Open page
              <ArrowSquareOut size={11} />
            </a>
          </div>
          <input
            id="edit-link-url"
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="font-mono-meta h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-[12px] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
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
          <label htmlFor="edit-link-note" className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
            Note (why you saved this)
          </label>
          <textarea
            id="edit-link-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add context, quotes, or reminders..."
            className="w-full resize-none rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
              Retention (Temp links auto-archive on expiry)
            </span>
            {expiresAt && (
              <span className="font-mono-meta text-[11px] text-[var(--warn)]">
                {formatExpiryCountdown(expiresAt)}
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setExpiryPreset(null)}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md border text-[12px] font-medium transition-colors ${
                expiresAt === null
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <InfinityIcon size={13} />
              Keep forever
            </button>
            <button
              type="button"
              onClick={() => setExpiryPreset(DAYS_7_MS)}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md border text-[12px] font-medium transition-colors ${
                expiresAt !== null && expiresAt - Date.now() <= DAYS_7_MS + 60_000
                  ? 'border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <Clock size={13} />
              Temp 7d
            </button>
            <button
              type="button"
              onClick={() => setExpiryPreset(DAYS_30_MS)}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md border text-[12px] font-medium transition-colors ${
                expiresAt !== null && expiresAt - Date.now() > DAYS_7_MS + 60_000
                  ? 'border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <Clock size={13} />
              Temp 30d
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
