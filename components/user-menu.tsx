'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export function UserMenu({
  displayName,
  avatarUrl,
  createdAt,
  onClose,
}: {
  displayName: string;
  avatarUrl?: string | null;
  createdAt?: string | null;
  onClose?: () => void;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);

    try {
      await supabase.auth.signOut();
      onClose?.();
      router.push('/auth/sign-in');
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const memberSince = createdAt
    ? new Date(createdAt).toISOString().slice(0, 10)
    : '—';

  return (
    <div className="profile-menu glass-panel">
      <div className="profile-menu__top flex items-center gap-3">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={`${displayName} avatar`}
            className="h-9 w-9 shrink-0 rounded-full border border-white/15 object-cover"
          />
        ) : (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-xs font-bold text-white">
            {displayName.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="min-w-0">
          <strong className="block truncate">{displayName}</strong>
          <span suppressHydrationWarning>Member since {memberSince}</span>
        </div>
      </div>

      <Link href="/profile" className="menu-row" onClick={onClose}>
        Profile settings
      </Link>

      <Link href="/insights" className="menu-row" onClick={onClose}>
        Account Analytics
      </Link>

      <button
        type="button"
        className="menu-row menu-danger"
        onClick={handleLogout}
        disabled={loggingOut}
      >
        {loggingOut ? 'Logging out...' : 'Logout'}
      </button>
    </div>
  );
}