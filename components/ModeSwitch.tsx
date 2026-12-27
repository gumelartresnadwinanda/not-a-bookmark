import type { UiMode } from '@/lib/types';

interface ModeSwitchProps {
  mode: UiMode;
  onChange: (next: UiMode) => void;
  compact?: boolean;
}

export function ModeSwitch({ mode, onChange, compact = false }: ModeSwitchProps) {
  return (
    <div
      role="group"
      aria-label="Interface mode"
      className={`inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5 ${
        compact ? 'h-7 text-[11px]' : 'h-8 text-[11.5px]'
      }`}
    >
      <button
        type="button"
        aria-pressed={mode === 'simple'}
        onClick={() => onChange('simple')}
        className={`h-full rounded px-2 font-medium transition-colors ${
          mode === 'simple'
            ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
            : 'text-[var(--text-secondary)] hover:text-[var(--text)]'
        }`}
      >
        Simple
      </button>
      <button
        type="button"
        aria-pressed={mode === 'complex'}
        onClick={() => onChange('complex')}
        className={`h-full rounded px-2 font-medium transition-colors ${
          mode === 'complex'
            ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
            : 'text-[var(--text-secondary)] hover:text-[var(--text)]'
        }`}
      >
        Complex
      </button>
    </div>
  );
}
