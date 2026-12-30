import { redirect } from 'next/navigation';
import Link from 'next/link';

import { createClient } from '@/lib/supabase/server';
import {
  AvatarUpload,
  ChangePassword,
  DeleteAccount,
} from '@/components/profile-actions';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/auth/sign-in');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('created_at, display_name, avatar_url')
    .eq('id', user.id)
    .maybeSingle();

  const joinedDate = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '—';

  const displayName =
    profile?.display_name ??
    user.user_metadata?.display_name ??
    user.email?.split('@')[0] ??
    'User';

  return (
    <main className="min-h-screen bg-black text-white">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-8 md:px-8 md:py-10">
        {/* Top Bar */}
        <header className="mb-7 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-4 text-xs font-semibold text-white/85 transition hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
            Back to Home
          </Link>

          <nav className="flex flex-wrap items-center gap-2">
            <Link
              href="/insights"
              className="inline-flex min-h-[40px] items-center rounded-full border border-white/12 bg-white/[0.04] px-4 text-xs font-semibold text-white/80 transition hover:border-white/25 hover:text-white"
            >
              Insights
            </Link>
            <Link
              href="/browse"
              className="inline-flex min-h-[40px] items-center rounded-full border border-white/12 bg-white/[0.04] px-4 text-xs font-semibold text-white/80 transition hover:border-white/25 hover:text-white"
            >
              Browse
            </Link>
          </nav>
        </header>

        {/* Main Shell */}
        <div className="overflow-hidden rounded-[28px] border border-white/12 bg-[#070709]">
          {/* Header */}
          <div className="flex flex-col justify-between gap-6 border-b border-white/10 px-6 py-7 md:flex-row md:items-end md:px-8">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                <span className="text-[11px] font-bold uppercase tracking-[0.28em] text-red-400">
                  Account
                </span>
              </div>

              <h1 className="mt-3 text-3xl font-black tracking-[-0.03em] text-white md:text-5xl">
                {displayName}
              </h1>

              <p className="mt-2 max-w-xl text-sm text-white/55">
                Profile identity, avatar storage, and credential controls.
              </p>
            </div>

            <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-black px-5 py-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                  Status
                </p>
                <p className="mt-1 text-sm font-bold text-emerald-400">Active</p>
              </div>
              <div className="h-8 w-px bg-white/10" />
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                  Member Since
                </p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {joinedDate}
                </p>
              </div>
            </div>
          </div>

          {/* Content Grid */}
          <div className="grid gap-6 p-6 lg:grid-cols-[1.2fr_0.8fr] lg:p-8">
            <section className="space-y-6 rounded-3xl border border-white/10 bg-black p-6">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-white">
                  Identity
                </h2>
                <p className="mt-1 text-sm text-white/50">
                  Core account fields synced with Supabase Auth.
                </p>
              </div>

              <dl className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.02]">
                <div className="flex flex-col gap-1 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-white/45">
                    Email
                  </dt>
                  <dd className="break-all text-sm font-medium text-white">
                    {user.email ?? '—'}
                  </dd>
                </div>

                <div className="flex flex-col gap-1 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-white/45">
                    Display Name
                  </dt>
                  <dd className="text-sm font-medium text-white">
                    {displayName}
                  </dd>
                </div>

                <div className="flex flex-col gap-1 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-white/45">
                    User ID
                  </dt>
                  <dd className="truncate font-mono text-xs text-white/75 sm:max-w-[300px]">
                    {user.id}
                  </dd>
                </div>
              </dl>

              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
                <div className="mb-4">
                  <h3 className="text-base font-bold text-white">
                    Profile Photo
                  </h3>
                  <p className="mt-0.5 text-xs text-white/50">
                    Used across the navbar and session menus.
                  </p>
                </div>

                <AvatarUpload
                  userId={user.id}
                  currentAvatarUrl={profile?.avatar_url ?? null}
                />
              </div>
            </section>

            <aside className="space-y-6">
              <section className="rounded-3xl border border-white/10 bg-black p-6">
                <div className="mb-5">
                  <h2 className="text-xl font-extrabold tracking-tight text-white">
                    Security
                  </h2>
                  <p className="mt-1 text-sm text-white/50">
                    Update your password without leaving your session.
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
                  <ChangePassword />
                </div>
              </section>

              <section className="rounded-3xl border border-red-500/30 bg-red-950/15 p-6">
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-red-300">
                  Danger Zone
                </p>
                <p className="mt-1.5 text-xs leading-5 text-white/60">
                  Permanently removes your account, watch progress, and saved
                  lists.
                </p>
                <div className="mt-4">
                  <DeleteAccount />
                </div>
              </section>
            </aside>
          </div>
        </div>
      </div>
    </main>
  );
}