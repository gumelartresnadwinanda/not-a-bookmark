import { useMemo, useRef, useState } from 'react';
import { CaretDown, Check, Folder as FolderIcon, FolderPlus, Tray } from '@phosphor-icons/react';
import { createFolder } from '@/lib/db';
import type { Folder } from '@/lib/types';

interface FolderOption {
  id: string | null;
  name: string;
  depth: number;
  fullPath: string;
}

interface FolderPickerProps {
  folders: Folder[];
  value: string | null;
  onChange: (folderId: string | null) => void;
  allowCreate?: boolean;
  compact?: boolean;
}

export function FolderPicker({
  folders,
  value,
  onChange,
  allowCreate = true,
  compact = false,
}: FolderPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const flatOptions = useMemo<FolderOption[]>(() => {
    const byParent = new Map<string | null, Folder[]>();
    for (const folder of folders) {
      if (folder.deletedAt) continue;
      const key = folder.parentId ?? null;
      const list = byParent.get(key) ?? [];
      list.push(folder);
      byParent.set(key, list);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    }

    const result: FolderOption[] = [
      { id: null, name: 'Unsorted', depth: 0, fullPath: 'Unsorted' },
    ];

    const walk = (parentId: string | null, depth: number, prefix: string) => {
      const children = byParent.get(parentId) ?? [];
      for (const child of children) {
        const fullPath = prefix ? `${prefix} / ${child.name}` : child.name;
        result.push({ id: child.id, name: child.name, depth, fullPath });
        walk(child.id, depth + 1, fullPath);
      }
    };

    walk(null, 0, '');
    return result;
  }, [folders]);

  const defaultOption: FolderOption = {
    id: null,
    name: 'Unsorted',
    depth: 0,
    fullPath: 'Unsorted',
  };
  const selectedOption = flatOptions.find((o) => o.id === value) ?? defaultOption;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return flatOptions;
    return flatOptions.filter(
      (opt) => opt.name.toLowerCase().includes(q) || opt.fullPath.toLowerCase().includes(q),
    );
  }, [flatOptions, query]);

  const exactMatch = flatOptions.some(
    (opt) => opt.name.toLowerCase() === query.trim().toLowerCase(),
  );

  const handleCreate = async () => {
    const name = query.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const parentId = value ?? null;
      const created = await createFolder(name, parentId);
      onChange(created.id);
      setQuery('');
      setOpen(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] text-left text-[var(--text)] transition-colors hover:border-[var(--border-strong)] ${
          compact ? 'h-8 px-2.5 text-[12px]' : 'h-9 px-3 text-[12.5px]'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selectedOption.id === null ? (
            <Tray size={14} className="shrink-0 text-[var(--text-secondary)]" />
          ) : (
            <FolderIcon size={14} className="shrink-0 text-[var(--accent)]" weight="duotone" />
          )}
          <span className="truncate font-medium">{selectedOption.fullPath}</span>
        </span>
        <CaretDown size={13} className="shrink-0 text-[var(--text-muted)]" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)] shadow-lg">
            <div className="border-b border-[var(--border)] p-1.5">
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setOpen(false);
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const firstFiltered = filtered[0];
                    if (firstFiltered) {
                      onChange(firstFiltered.id);
                      setQuery('');
                      setOpen(false);
                    } else if (allowCreate && query.trim()) {
                      void handleCreate();
                    }
                  }
                }}
                placeholder="Search or create folder..."
                className="w-full rounded bg-[var(--surface-subtle)] px-2 py-1 text-[12px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </div>
            <div className="max-h-[210px] overflow-y-auto py-1">
              {filtered.map((opt) => {
                const isSelected = opt.id === value;
                return (
                  <button
                    key={opt.id ?? 'unsorted'}
                    type="button"
                    onClick={() => {
                      onChange(opt.id);
                      setQuery('');
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[12px] ${
                      isSelected
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                        : 'text-[var(--text)] hover:bg-[var(--surface-subtle)]'
                    }`}
                    style={{ paddingLeft: `${10 + opt.depth * 14}px` }}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {opt.id === null ? (
                        <Tray size={13} className="shrink-0 opacity-75" />
                      ) : (
                        <FolderIcon size={13} className="shrink-0 opacity-80" weight="duotone" />
                      )}
                      <span className="truncate">{opt.name}</span>
                    </span>
                    {isSelected && <Check size={13} weight="bold" className="shrink-0" />}
                  </button>
                );
              })}

              {allowCreate && query.trim() && !exactMatch && (
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleCreate()}
                  className="flex w-full items-center gap-2 border-t border-[var(--border)] px-2.5 py-2 text-left text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                >
                  <FolderPlus size={14} />
                  <span className="truncate">
                    Create &ldquo;{query.trim()}&rdquo;
                    {value ? ` inside ${selectedOption.name}` : ''}
                  </span>
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
