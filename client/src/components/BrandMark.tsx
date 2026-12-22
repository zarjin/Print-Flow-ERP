export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="#17253d" />
      <circle cx="12" cy="12" r="4.2" fill="#06b6d4" />
      <circle cx="20" cy="12" r="4.2" fill="#ec4899" fillOpacity="0.92" />
      <circle cx="12" cy="20" r="4.2" fill="#facc15" fillOpacity="0.94" />
      <circle cx="20" cy="20" r="4.2" fill="#f8fafc" fillOpacity="0.95" />
      <circle cx="16" cy="16" r="2" fill="#0f172a" />
    </svg>
  );
}
