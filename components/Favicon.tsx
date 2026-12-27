import { useState } from 'react';
import { extractDomain } from '@/lib/url';

interface FaviconProps {
  url: string;
  faviconUrl?: string;
  size?: number;
  className?: string;
}

export function Favicon({ url, faviconUrl, size = 16, className = '' }: FaviconProps) {
  const [failed, setFailed] = useState(false);
  const domain = extractDomain(url);
  const letter = (domain[0] || '?').toUpperCase();

  const effectiveSrc = !failed && faviconUrl ? faviconUrl : '';

  if (effectiveSrc) {
    return (
      <img
        src={effectiveSrc}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`shrink-0 rounded-[3px] object-contain ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--surface-subtle)] font-mono-meta font-semibold text-[var(--text-secondary)] select-none ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.floor(size * 0.6)) }}
    >
      {letter}
    </span>
  );
}
