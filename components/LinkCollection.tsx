import { useState } from 'react';
import {
  Archive,
  ArrowCounterClockwise,
  ArrowSquareOut,
  Check,
  Clock,
  Copy,
  DotsSixVertical,
  Folder as FolderIcon,
  PencilSimple,
  Trash,
  Warning,
} from '@phosphor-icons/react';
import { Favicon } from './Favicon';
import { DRAG_LINK_IDS_MIME } from './FolderTree';
import { formatExpiryCountdown, formatRelativeTime } from '@/lib/format';
import type { FolderLookup } from '@/lib/search';
import type { LinkItem, ViewMode } from '@/lib/types';
import { formatDisplayUrl } from '@/lib/url';

interface LinkCollectionProps {
  links: LinkItem[];
  viewMode: ViewMode;
  isTrashView: boolean;
  isArchiveView: boolean;
  selectedIds: Set<string>;
  folderLookup: FolderLookup;
  onToggleSelect: (id: string, shiftKey: boolean) => void;
  onEdit: (link: LinkItem) => void;
  onClickTag: (tag: string) => void;
  onClickFolder: (folderId: string | null) => void;
  onArchive: (ids: string[]) => Promise<void>;
  onUnarchive: (ids: string[]) => Promise<void>;
  onTrash: (ids: string[]) => Promise<void>;
  onRestoreTrash: (ids: string[]) => Promise<void>;
  onDeleteForever: (ids: string[]) => Promise<void>;
}

function CardThumbnail({ link }: { link: LinkItem }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (link.imageUrl && !imgFailed) {
    return (
      <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[var(--border)] bg-[var(--surface-subtle)]">
        <img
          src={link.imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className="flex aspect-[16/9] w-full flex-col justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
      <div className="flex items-center justify-end pl-8">
        <span className="font-mono-meta truncate rounded bg-[var(--surface)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)]">
          {link.domain}
        </span>
      </div>
      <div className="min-w-0">
        {link.description ? (
          <p className="line-clamp-2 text-[12px] text-[var(--text-secondary)]">
            {link.description}
          </p>
        ) : (
          <p className="font-mono-meta truncate text-[11px] text-[var(--text-muted)]">
            {formatDisplayUrl(link.url)}
          </p>
        )}
      </div>
    </div>
  );
}

export function LinkCollection({
  links,
  viewMode,
  isTrashView,
  isArchiveView,
  selectedIds,
  folderLookup,
  onToggleSelect,
  onEdit,
  onClickTag,
  onClickFolder,
  onArchive,
  onUnarchive,
  onTrash,
  onRestoreTrash,
  onDeleteForever,
}: LinkCollectionProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (link: LinkItem) => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedId(link.id);
      setTimeout(() => setCopiedId((prev) => (prev === link.id ? null : prev)), 1400);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDragStart = (e: React.DragEvent, link: LinkItem) => {
    const idsToDrag = selectedIds.has(link.id) ? Array.from(selectedIds) : [link.id];
    e.dataTransfer.setData(DRAG_LINK_IDS_MIME, JSON.stringify(idsToDrag));
    e.dataTransfer.effectAllowed = 'move';
  };

  // Classic native-bookmark look: ONLY logo (favicon) + title
  if (viewMode === 'compact') {
    return (
      <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <ul className="divide-y divide-[var(--border)]">
          {links.map((link) => (
            <li
              key={link.id}
              draggable={!isTrashView}
              onDragStart={(e) => handleDragStart(e, link)}
              className="group flex h-10 items-center gap-2.5 px-3 transition-colors hover:bg-[var(--surface-subtle)]"
            >
              <a
                href={link.url}
                target="_blank"
                rel="noreferrer"
                title={link.title}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-[13.5px] font-medium text-[var(--text)] hover:text-[var(--accent)]"
              >
                <Favicon url={link.url} faviconUrl={link.faviconUrl} size={17} />
                <span className="truncate">{link.title}</span>
              </a>

              <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  title="Open in new tab"
                  aria-label={`Open ${link.title} in new tab`}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                >
                  <ArrowSquareOut size={13} />
                </a>
                {isTrashView ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void onRestoreTrash([link.id])}
                      title="Restore from Trash"
                      aria-label={`Restore ${link.title}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    >
                      <ArrowCounterClockwise size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteForever([link.id])}
                      title="Delete permanently"
                      aria-label={`Delete ${link.title} permanently`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                    >
                      <Trash size={13} />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onEdit(link)}
                      title="Edit bookmark"
                      aria-label={`Edit ${link.title}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    >
                      <PencilSimple size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onTrash([link.id])}
                      title="Move to Trash"
                      aria-label={`Move ${link.title} to Trash`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash size={13} />
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (viewMode === 'cards') {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {links.map((link) => {
          const isSelected = selectedIds.has(link.id);
          const folderPath = link.folderId ? folderLookup.pathById.get(link.folderId) : null;
          const isBroken = link.linkStatus === 'broken' || link.linkStatus === 'unreachable';

          return (
            <article
              key={link.id}
              draggable={!isTrashView}
              onDragStart={(e) => handleDragStart(e, link)}
              className={`group flex flex-col overflow-hidden rounded-lg border bg-[var(--surface)] transition-colors ${
                isSelected
                  ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                  : 'border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="relative">
                <CardThumbnail link={link} />
                <label className="absolute top-2 left-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[var(--border)] bg-[var(--surface)]/95 shadow-xs">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={(e) =>
                      onToggleSelect(link.id, (e.nativeEvent as MouseEvent).shiftKey)
                    }
                    aria-label={`Select ${link.title}`}
                  />
                </label>
                {isBroken && (
                  <span className="font-mono-meta absolute top-2 right-2 inline-flex items-center gap-1 rounded bg-[var(--danger)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    <Warning size={10} weight="bold" />
                    {link.statusCode ?? 'Offline'}
                  </span>
                )}
              </div>

              <div className="flex flex-1 flex-col p-3">
                <div className="flex items-start gap-2">
                  <Favicon
                    url={link.url}
                    faviconUrl={link.faviconUrl}
                    size={16}
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--text)] hover:text-[var(--accent)]"
                    >
                      {link.title}
                    </a>
                    <div className="font-mono-meta mt-0.5 truncate text-[10.5px] text-[var(--text-muted)]">
                      {formatDisplayUrl(link.url)}
                    </div>
                  </div>
                </div>

                {(link.note || link.description) && (
                  <p className="mt-2 line-clamp-2 text-[12px] text-[var(--text-secondary)]">
                    {link.note || link.description}
                  </p>
                )}

                <div className="mt-auto flex flex-wrap items-center gap-1 pt-2.5 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => onClickFolder(link.folderId)}
                    className="inline-flex items-center gap-1 rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[var(--text-secondary)] hover:text-[var(--text)]"
                  >
                    <FolderIcon size={10} weight="duotone" />
                    <span className="max-w-[110px] truncate">{folderPath ?? 'Unsorted'}</span>
                  </button>

                  {link.expiresAt && !link.archivedAt && (
                    <span className="font-mono-meta inline-flex items-center gap-0.5 rounded bg-[var(--warn-soft)] px-1.5 py-0.5 text-[var(--warn)]">
                      <Clock size={10} />
                      {formatExpiryCountdown(link.expiresAt)}
                    </span>
                  )}

                  {link.tags.slice(0, 3).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onClickTag(tag)}
                      className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--bg)]/60 px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
                <span>{formatRelativeTime(link.createdAt)}</span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy(link)}
                    title="Copy URL"
                    aria-label={`Copy URL for ${link.title}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                  >
                    {copiedId === link.id ? (
                      <Check size={13} className="text-[var(--ok)]" />
                    ) : (
                      <Copy size={13} />
                    )}
                  </button>
                  {isTrashView ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void onRestoreTrash([link.id])}
                        title="Restore link"
                        aria-label={`Restore ${link.title}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        <ArrowCounterClockwise size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteForever([link.id])}
                        title="Delete permanently"
                        aria-label={`Delete ${link.title} permanently`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                      >
                        <Trash size={13} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onEdit(link)}
                        title="Edit link"
                        aria-label={`Edit ${link.title}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        <PencilSimple size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void (isArchiveView ? onUnarchive([link.id]) : onArchive([link.id]))
                        }
                        title={isArchiveView ? 'Restore to active vault' : 'Move to Archive'}
                        aria-label={isArchiveView ? 'Restore to active vault' : 'Move to Archive'}
                        className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        <Archive size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onTrash([link.id])}
                        title="Move to Trash"
                        aria-label={`Move ${link.title} to Trash`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                      >
                        <Trash size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  // Compact List View
  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
      <ul className="divide-y divide-[var(--border)]">
        {links.map((link) => {
          const isSelected = selectedIds.has(link.id);
          const folderPath = link.folderId ? folderLookup.pathById.get(link.folderId) : null;
          const isBroken = link.linkStatus === 'broken' || link.linkStatus === 'unreachable';

          return (
            <li
              key={link.id}
              draggable={!isTrashView}
              onDragStart={(e) => handleDragStart(e, link)}
              className={`group flex items-start gap-2.5 px-3 py-2.5 transition-colors ${
                isSelected ? 'bg-[var(--accent-soft)]/50' : 'hover:bg-[var(--surface-subtle)]/75'
              }`}
            >
              <div className="flex shrink-0 items-center gap-1 pt-0.5">
                {!isTrashView && (
                  <span
                    aria-hidden="true"
                    title="Drag onto a folder in the sidebar"
                    className="cursor-grab text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-70 active:cursor-grabbing"
                  >
                    <DotsSixVertical size={14} weight="bold" />
                  </span>
                )}
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={(e) =>
                    onToggleSelect(link.id, (e.nativeEvent as MouseEvent).shiftKey)
                  }
                  aria-label={`Select ${link.title}`}
                  className="mt-0.5 cursor-pointer"
                />
              </div>

              <Favicon
                url={link.url}
                faviconUrl={link.faviconUrl}
                size={18}
                className="mt-0.5"
              />

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-[13.5px] font-medium text-[var(--text)] hover:text-[var(--accent)]"
                  >
                    {link.title}
                  </a>
                  <span className="font-mono-meta truncate text-[11px] text-[var(--text-muted)]">
                    {formatDisplayUrl(link.url)}
                  </span>
                </div>

                {link.note && (
                  <p className="mt-0.5 line-clamp-1 text-[12px] text-[var(--text-secondary)]">
                    {link.note}
                  </p>
                )}

                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => onClickFolder(link.folderId)}
                    className="inline-flex items-center gap-1 rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[var(--text-secondary)] hover:text-[var(--text)]"
                  >
                    <FolderIcon size={11} weight="duotone" />
                    <span>{folderPath ?? 'Unsorted'}</span>
                  </button>

                  {link.expiresAt && !link.archivedAt && (
                    <span className="font-mono-meta inline-flex items-center gap-1 rounded bg-[var(--warn-soft)] px-1.5 py-0.5 text-[var(--warn)]">
                      <Clock size={11} />
                      {formatExpiryCountdown(link.expiresAt)}
                    </span>
                  )}

                  {isBroken && (
                    <span className="font-mono-meta inline-flex items-center gap-1 rounded bg-[var(--danger-soft)] px-1.5 py-0.5 font-medium text-[var(--danger)]">
                      <Warning size={11} weight="bold" />
                      {link.statusCode ? `HTTP ${link.statusCode}` : 'Unreachable'}
                    </span>
                  )}

                  {link.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onClickTag(tag)}
                      className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 self-center">
                <span className="hidden text-[11px] text-[var(--text-muted)] md:inline">
                  {formatRelativeTime(link.createdAt)}
                </span>

                <div className="flex items-center gap-0.5 opacity-90 transition-opacity group-hover:opacity-100">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open in new tab"
                    aria-label={`Open ${link.title} in new tab`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                  >
                    <ArrowSquareOut size={14} />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopy(link)}
                    title="Copy URL"
                    aria-label={`Copy URL for ${link.title}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                  >
                    {copiedId === link.id ? (
                      <Check size={14} className="text-[var(--ok)]" />
                    ) : (
                      <Copy size={14} />
                    )}
                  </button>

                  {isTrashView ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void onRestoreTrash([link.id])}
                        title="Restore from Trash"
                        aria-label={`Restore ${link.title}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        <ArrowCounterClockwise size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteForever([link.id])}
                        title="Delete permanently"
                        aria-label={`Delete ${link.title} permanently`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                      >
                        <Trash size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onEdit(link)}
                        title="Edit link"
                        aria-label={`Edit ${link.title}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        <PencilSimple size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void (isArchiveView ? onUnarchive([link.id]) : onArchive([link.id]))
                        }
                        title={isArchiveView ? 'Restore to active vault' : 'Archive link'}
                        aria-label={isArchiveView ? 'Restore to active vault' : 'Archive link'}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        <Archive size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onTrash([link.id])}
                        title="Move to Trash"
                        aria-label={`Move ${link.title} to Trash`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                      >
                        <Trash size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
