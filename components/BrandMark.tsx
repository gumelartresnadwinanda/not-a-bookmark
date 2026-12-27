interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 20, className }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="#181715" stroke="#3B3833" strokeWidth="1" />
      <path
        d="M7.5 5.25H16.5C17.0523 5.25 17.5 5.69772 17.5 6.25V18.75L12 15.1L6.5 18.75V6.25C6.5 5.69772 6.94772 5.25 7.5 5.25Z"
        fill="#E86A33"
      />
      <line x1="4.75" y1="5.5" x2="19.25" y2="18.5" stroke="#181715" strokeWidth="3.2" strokeLinecap="round" />
      <line x1="4.75" y1="5.5" x2="19.25" y2="18.5" stroke="#F7F6F3" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}
