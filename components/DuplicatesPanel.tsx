import { useState } from 'react';
import { CheckCircle, GitMerge, Trash } from '@phosphor-icons/react';
import { EmptyState } from './EmptyState';
import { Favicon } from './Favicon';
import { mergeDuplicateGroup, trashLinks, type DuplicateGroup } from '@/lib/db';
import { formatRelativeTime } from '@/lib/format';
import type { FolderLookup } from '@/lib/search';

interface DuplicatesPanelProps {
  groups: DuplicateGroup[];
  folderLookup: FolderLookup;
  onNotice: (message: string) => void;
}

export function DuplicatesPanel({ groups, folderLookup, onNotice }: DuplicatesPanelProps) {
  const [keepChoice, setKeepChoice] = useState<Record<string, string>>({});
  const [mergingAll, setMergingAll] = useState(false);

  if (groups.length === 0) {
    return (
      <EmptyState
        icon={<CheckCircle size={22} className="text-[var(--ok)]" />}
        title="No duplicate links found"
        description="Smart URL canonicalization checks tracking parameters, trailing slashes, and hashes so repeated links stay clean."
      />
    );
  }

  const handleMergeGroup = async (group: DuplicateGroup) => {
    const first = group.items[0];
    if (!first) return;
    const keepId = keepChoice[group.canonicalUrl] ?? first.id;
    const others = group.items.filter((i) => i.id !== keepId).map((i) => i.id);
    await mergeDuplicateGroup(keepId, others);
    onNotice(`Merged ${group.items.length} copies (tags and notes preserved)`);
  };

  const handleMergeAll = async () => {
    if (mergingAll) return;
    setMergingAll(true);
    try {
      for (const group of groups) {
        const first = group.items[0];
        if (!first) continue;
        const keepId = keepChoice[group.canonicalUrl] ?? first.id;
        const others = group.items.filter((i) => i.id !== keepId).map((i) => i.id);
        await mergeDuplicateGroup(keepId, others);
      }
      onNotice(`Merged all ${groups.length} duplicate groups`);
    } finally {
      setMergingAll(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <div>
          <h2 className="text-[13.5px] font-semibold text-[var(--text)]">
            {groups.length} duplicate {groups.length === 1 ? 'group' : 'groups'} detected
          </h2>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Merging combines all tags and notes onto your kept entry and moves extra copies to Trash.
          </p>
        </div>
        <button
          type="button"
          disabled={mergingAll}
          onClick={() => void handleMergeAll()}
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          <GitMerge size={14} weight="bold" />
          {mergingAll ? 'Merging...' : 'Merge all groups'}
        </button>
      </div>

      {groups.map((group) => {
        const firstItem = group.items[0];
        if (!firstItem) return null;
        const selectedKeepId = keepChoice[group.canonicalUrl] ?? firstItem.id;
        return (
          <div
            key={group.canonicalUrl}
            className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <Favicon
                  url={firstItem.url}
                  faviconUrl={firstItem.faviconUrl}
                  size={16}
                />
                <span className="font-mono-meta truncate text-[11.5px] font-medium text-[var(--text)]">
                  {group.canonicalUrl}
                </span>
                <span className="font-mono-meta shrink-0 rounded bg-[var(--warn-soft)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--warn)]">
                  {group.items.length} copies
                </span>
              </div>

              <button
                type="button"
                onClick={() => void handleMergeGroup(group)}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                <GitMerge size={13} />
                Merge group
              </button>
            </div>

            <ul className="divide-y divide-[var(--border)]">
              {group.items.map((item) => {
                const isKeep = item.id === selectedKeepId;
                const folderName = item.folderId
                  ? folderLookup.pathById.get(item.folderId) ?? 'Folder'
                  : 'Unsorted';
                return (
                  <li
                    key={item.id}
                    className={`flex items-start gap-3 px-4 py-2.5 ${
                      isKeep ? 'bg-[var(--accent-soft)]/35' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name={`keep-${group.canonicalUrl}`}
                      checked={isKeep}
                      onChange={() =>
                        setKeepChoice((prev) => ({ ...prev, [group.canonicalUrl]: item.id }))
                      }
                      aria-label={`Keep copy: ${item.title}`}
                      className="mt-1"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-medium text-[var(--text)]">
                          {item.title}
                        </span>
                        {isKeep && (
                          <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                            Keep primary
                          </span>
                        )}
                      </div>
                      <div className="font-mono-meta mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                        {item.url}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                        <span>Folder: {folderName}</span>
                        <span>Saved {formatRelativeTime(item.createdAt)}</span>
                        {item.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[10.5px]"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                      {item.note && (
                        <p className="mt-1 text-[11.5px] text-[var(--text-secondary)]">
                          Note: {item.note}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      title="Move this copy to Trash"
                      aria-label={`Move ${item.title} to Trash`}
                      onClick={() =>
                        void (async () => {
                          await trashLinks([item.id]);
                          onNotice('Moved duplicate copy to Trash');
                        })()
                      }
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash size={14} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
