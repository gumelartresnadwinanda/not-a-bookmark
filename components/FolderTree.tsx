import { useMemo, useState } from 'react';
import {
  CaretDown,
  CaretRight,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  PencilSimple,
  Trash,
} from '@phosphor-icons/react';
import { createFolder, deleteFolder, moveFolder, moveLinksToFolder, renameFolder } from '@/lib/db';
import { getFolderSubtreeIds } from '@/lib/search';
import type { Folder, LinkItem } from '@/lib/types';

export const DRAG_LINK_IDS_MIME = 'application/x-nab-link-ids';
export const DRAG_FOLDER_ID_MIME = 'application/x-nab-folder-id';

interface FolderTreeProps {
  folders: Folder[];
  activeLinks: LinkItem[];
  selectedFolderId: string | null;
  onSelectFolder: (folderId: string) => void;
  onActionNotice?: (message: string) => void;
}

export function FolderTree({
  folders,
  activeLinks,
  selectedFolderId,
  onSelectFolder,
  onActionNotice,
}: FolderTreeProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [creatingParentId, setCreatingParentId] = useState<string | null | undefined>(undefined);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const byParent = useMemo(() => {
    const map = new Map<string | null, Folder[]>();
    for (const folder of folders) {
      const key = folder.parentId ?? null;
      const list = map.get(key) ?? [];
      list.push(folder);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    }
    return map;
  }, [folders]);

  const countByFolder = useMemo(() => {
    const direct = new Map<string, number>();
    for (const link of activeLinks) {
      if (link.folderId) {
        direct.set(link.folderId, (direct.get(link.folderId) ?? 0) + 1);
      }
    }
    const recursive = new Map<string, number>();
    for (const folder of folders) {
      const ids = getFolderSubtreeIds(folder.id, folders);
      let total = 0;
      for (const id of ids) {
        total += direct.get(id) ?? 0;
      }
      recursive.set(folder.id, total);
    }
    return recursive;
  }, [folders, activeLinks]);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  const commitCreate = async () => {
    const trimmed = newFolderName.trim();
    const parentId = creatingParentId ?? null;
    setCreatingParentId(undefined);
    setNewFolderName('');
    if (!trimmed) return;
    const created = await createFolder(trimmed, parentId);
    if (parentId) {
      setExpanded((prev) => ({ ...prev, [parentId]: true }));
    }
    onSelectFolder(created.id);
    onActionNotice?.(`Created folder "${created.name}"`);
  };

  const commitRename = async () => {
    if (!renamingId) return;
    const id = renamingId;
    const trimmed = renameValue.trim();
    setRenamingId(null);
    setRenameValue('');
    if (!trimmed) return;
    await renameFolder(id, trimmed);
    onActionNotice?.(`Renamed folder to "${trimmed}"`);
  };

  const handleDropOnFolder = async (e: React.DragEvent, targetFolderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverId(null);

    const linkIdsRaw = e.dataTransfer.getData(DRAG_LINK_IDS_MIME);
    if (linkIdsRaw) {
      try {
        const ids = JSON.parse(linkIdsRaw) as string[];
        if (Array.isArray(ids) && ids.length > 0) {
          await moveLinksToFolder(ids, targetFolderId);
          const targetName = folders.find((f) => f.id === targetFolderId)?.name ?? 'folder';
          onActionNotice?.(`Moved ${ids.length} ${ids.length === 1 ? 'link' : 'links'} to ${targetName}`);
        }
      } catch {
        // Ignore malformed drag payload
      }
      return;
    }

    const draggedFolderId = e.dataTransfer.getData(DRAG_FOLDER_ID_MIME);
    if (draggedFolderId && draggedFolderId !== targetFolderId) {
      const moved = await moveFolder(draggedFolderId, targetFolderId);
      if (moved) {
        setExpanded((prev) => ({ ...prev, [targetFolderId]: true }));
        onActionNotice?.('Moved folder');
      }
    }
  };

  const renderNodes = (parentId: string | null, depth: number) => {
    const nodes = byParent.get(parentId) ?? [];

    return (
      <>
        {nodes.map((folder) => {
          const children = byParent.get(folder.id) ?? [];
          const hasChildren = children.length > 0;
          const isExpanded = expanded[folder.id] ?? true;
          const isSelected = selectedFolderId === folder.id;
          const isDragOver = dragOverId === folder.id;
          const count = countByFolder.get(folder.id) ?? 0;

          return (
            <div key={folder.id}>
              <div
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_FOLDER_ID_MIME, folder.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  if (
                    e.dataTransfer.types.includes(DRAG_LINK_IDS_MIME) ||
                    e.dataTransfer.types.includes(DRAG_FOLDER_ID_MIME)
                  ) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    setDragOverId(folder.id);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverId === folder.id) setDragOverId(null);
                }}
                onDrop={(e) => void handleDropOnFolder(e, folder.id)}
                className={`group flex items-center gap-1 rounded-md pr-1.5 transition-colors ${
                  isDragOver
                    ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]'
                    : isSelected
                      ? 'bg-[var(--surface-hover)] text-[var(--text)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]'
                }`}
                style={{ paddingLeft: `${6 + depth * 14}px` }}
              >
                <button
                  type="button"
                  onClick={() => toggleExpand(folder.id)}
                  aria-label={isExpanded ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
                  className={`flex h-6 w-4 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text)] ${
                    hasChildren ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  {isExpanded ? <CaretDown size={11} weight="bold" /> : <CaretRight size={11} weight="bold" />}
                </button>

                {renamingId === folder.id ? (
                  <input
                    type="text"
                    autoFocus
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={() => void commitRename()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitRename();
                      if (e.key === 'Escape') {
                        setRenamingId(null);
                        setRenameValue('');
                      }
                    }}
                    className="my-0.5 flex-1 rounded border border-[var(--accent)] bg-[var(--surface)] px-1.5 py-0.5 text-[12px] text-[var(--text)] focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectFolder(folder.id)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left text-[12.5px]"
                  >
                    {isSelected ? (
                      <FolderOpen size={14} weight="duotone" className="shrink-0 text-[var(--accent)]" />
                    ) : (
                      <FolderIcon size={14} weight="duotone" className="shrink-0 text-[var(--text-muted)]" />
                    )}
                    <span className="truncate">{folder.name}</span>
                  </button>
                )}

                {renamingId !== folder.id && (
                  <div className="flex shrink-0 items-center gap-0.5">
                    <span className="font-mono-meta px-1 text-[11px] text-[var(--text-muted)] group-hover:hidden">
                      {count}
                    </span>
                    <div className="hidden items-center gap-0.5 group-hover:flex group-focus-within:flex">
                      <button
                        type="button"
                        title="New subfolder"
                        aria-label={`Create subfolder inside ${folder.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpanded((prev) => ({ ...prev, [folder.id]: true }));
                          setCreatingParentId(folder.id);
                          setNewFolderName('');
                        }}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        <FolderPlus size={12} />
                      </button>
                      <button
                        type="button"
                        title="Rename folder"
                        aria-label={`Rename ${folder.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingId(folder.id);
                          setRenameValue(folder.name);
                        }}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        <PencilSimple size={12} />
                      </button>
                      <button
                        type="button"
                        title="Delete folder (links move up to parent)"
                        aria-label={`Delete ${folder.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void (async () => {
                            await deleteFolder(folder.id);
                            onActionNotice?.(`Deleted folder "${folder.name}" (links preserved)`);
                          })();
                        }}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                      >
                        <Trash size={12} />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {creatingParentId === folder.id && (
                <div
                  className="my-1 flex items-center gap-1.5 pr-2"
                  style={{ paddingLeft: `${22 + depth * 14}px` }}
                >
                  <FolderPlus size={13} className="shrink-0 text-[var(--accent)]" />
                  <input
                    type="text"
                    autoFocus
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onBlur={() => void commitCreate()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitCreate();
                      if (e.key === 'Escape') {
                        setCreatingParentId(undefined);
                        setNewFolderName('');
                      }
                    }}
                    placeholder="Subfolder name..."
                    className="w-full rounded border border-[var(--accent)] bg-[var(--surface)] px-1.5 py-0.5 text-[12px] text-[var(--text)] focus:outline-none"
                  />
                </div>
              )}

              {hasChildren && isExpanded && renderNodes(folder.id, depth + 1)}
            </div>
          );
        })}
      </>
    );
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between px-2">
        <span className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          Folders
        </span>
        <button
          type="button"
          onClick={() => {
            setCreatingParentId(null);
            setNewFolderName('');
          }}
          title="New top-level folder"
          aria-label="New top-level folder"
          className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
        >
          <FolderPlus size={13} />
        </button>
      </div>

      {creatingParentId === null && (
        <div className="mb-1.5 flex items-center gap-1.5 px-2">
          <FolderPlus size={13} className="shrink-0 text-[var(--accent)]" />
          <input
            type="text"
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onBlur={() => void commitCreate()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void commitCreate();
              if (e.key === 'Escape') {
                setCreatingParentId(undefined);
                setNewFolderName('');
              }
            }}
            placeholder="Folder name..."
            className="w-full rounded border border-[var(--accent)] bg-[var(--surface)] px-1.5 py-0.5 text-[12px] text-[var(--text)] focus:outline-none"
          />
        </div>
      )}

      {folders.length === 0 && creatingParentId === undefined ? (
        <p className="px-2 py-1.5 text-[11.5px] text-[var(--text-muted)]">
          No folders yet. Click + to nest links.
        </p>
      ) : (
        <div
          className="space-y-0.5"
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes(DRAG_FOLDER_ID_MIME)) {
              e.preventDefault();
            }
          }}
          onDrop={(e) => {
            const draggedFolderId = e.dataTransfer.getData(DRAG_FOLDER_ID_MIME);
            if (draggedFolderId) {
              e.preventDefault();
              void moveFolder(draggedFolderId, null);
              setDragOverId(null);
            }
          }}
        >
          {renderNodes(null, 0)}
        </div>
      )}
    </div>
  );
}
