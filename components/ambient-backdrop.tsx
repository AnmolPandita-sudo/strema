'use client';

export function AmbientBackdrop({
  className = '',
}: {
  imageUrl?: string | null;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 -z-10 bg-[#04060a] ${className}`}
    />
  );
}