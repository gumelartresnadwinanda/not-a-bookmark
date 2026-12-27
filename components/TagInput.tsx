import { useMemo, useRef, useState } from 'react';
import { Hash, X } from '@phosphor-icons/react';
import { normalizeTag } from '@/lib/format';

interface TagInputProps {
  tags: string[];
  onChange: (nextTags: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
  compact?: boolean;
}

export function TagInput({
  tags,
  onChange,
  suggestions = [],
  placeholder = 'Add tag and press Enter...',
  compact = false,
}: TagInputProps) {
  const [draft, setDraft] = useState('');
  const [openSuggestions, setOpenSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filteredSuggestions = useMemo(() => {
    const clean = normalizeTag(draft);
    const selectedSet = new Set(tags);
    return suggestions
      .filter((s) => !selectedSet.has(s) && (!clean || s.includes(clean)))
      .slice(0, 6);
  }, [draft, suggestions, tags]);

  const commitTag = (raw: string) => {
    const clean = normalizeTag(raw);
    if (!clean) {
      setDraft('');
      return;
    }
    if (!tags.includes(clean)) {
      onChange([...tags, clean]);
    }
    setDraft('');
    setActiveIndex(0);
  };

  const removeTag = (tagToRemove: string) => {
    onChange(tags.filter((t) => t !== tagToRemove));
  };

  return (
    <div className="relative">
      <div
        onClick={() => inputRef.current?.focus()}
        className={`flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] transition-colors focus-within:border-[var(--accent)] ${
          compact ? 'min-h-[32px] px-2 py-1' : 'min-h-[36px] px-2.5 py-1.5'
        }`}
      >
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11.5px] font-medium text-[var(--text)]"
          >
            <Hash size={10} className="text-[var(--text-muted)]" />
            <span>{tag}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeTag(tag);
              }}
              aria-label={`Remove tag ${tag}`}
              className="ml-0.5 rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <X size={10} weight="bold" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onFocus={() => setOpenSuggestions(true)}
          onBlur={() => {
            setTimeout(() => setOpenSuggestions(false), 140);
          }}
          onChange={(e) => {
            const val = e.target.value;
            if (val.endsWith(',')) {
              commitTag(val.slice(0, -1));
            } else {
              setDraft(val);
              setActiveIndex(0);
              setOpenSuggestions(true);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (openSuggestions && filteredSuggestions[activeIndex] && draft.trim()) {
                commitTag(filteredSuggestions[activeIndex]);
              } else if (draft.trim()) {
                commitTag(draft);
              }
            } else if (e.key === 'ArrowDown' && openSuggestions && filteredSuggestions.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % filteredSuggestions.length);
            } else if (e.key === 'ArrowUp' && openSuggestions && filteredSuggestions.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) =>
                (prev - 1 + filteredSuggestions.length) % filteredSuggestions.length,
              );
            } else if (e.key === 'Backspace' && !draft && tags.length > 0) {
              const lastTag = tags[tags.length - 1];
              if (lastTag) removeTag(lastTag);
            } else if (e.key === 'Escape') {
              setOpenSuggestions(false);
            }
          }}
          placeholder={tags.length === 0 ? placeholder : 'Add tag...'}
          className="min-w-[90px] flex-1 bg-transparent text-[12.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
      </div>

      {openSuggestions && filteredSuggestions.length > 0 && (
        <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)] shadow-lg">
          {filteredSuggestions.map((suggestion, idx) => (
            <button
              key={suggestion}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                commitTag(suggestion);
              }}
              className={`flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-[12px] ${
                idx === activeIndex
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                  : 'text-[var(--text)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <Hash size={11} />
              <span>{suggestion}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
