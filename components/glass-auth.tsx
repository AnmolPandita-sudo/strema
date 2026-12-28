'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Eye, EyeOff, ArrowRight, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

function AuthShell({
  badge,
  title,
  subtitle,
  error,
  loading,
  submitLabel,
  loadingLabel,
  footerHref,
  footerLabel,
  onSubmit,
  children,
}: {
  badge: string;
  title: string;
  subtitle: string;
  error: string;
  loading: boolean;
  submitLabel: string;
  loadingLabel: string;
  footerHref: string;
  footerLabel: string;
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
}) {
  const handleSheenMove = (e: React.PointerEvent<HTMLFormElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  return (
    <div className="fixed inset-0 flex w-full items-center justify-center overflow-y-auto overflow-x-clip bg-[#04060a] px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      {/* Scoped cinematic animations */}
      <style>{`
        @keyframes authCardIn {
          from { opacity: 0; transform: translateY(18px) scale(0.98); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes authGlowDrift {
          0%, 100% { transform: scale(1) translate3d(0, 0, 0); opacity: 0.9; }
          50%      { transform: scale(1.06) translate3d(1%, -1.5%, 0); opacity: 1; }
        }
        @keyframes authDotPulse {
          0%, 100% { box-shadow: 0 0 14px rgba(229,9,20,0.85); transform: scale(1); }
          50%      { box-shadow: 0 0 24px rgba(229,9,20,1); transform: scale(1.08); }
        }
        .auth-card-in {
          animation: authCardIn 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .auth-glow-drift {
          animation: authGlowDrift 10s ease-in-out infinite;
          will-change: transform, opacity;
        }
        .auth-dot-pulse {
          animation: authDotPulse 3s ease-in-out infinite;
        }
      `}</style>

      {/* Breathing ambient backdrop */}
      <div
        aria-hidden="true"
        className="auth-glow-drift pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(65% 55% at 15% 15%, rgba(229,9,20,0.24), transparent 62%), radial-gradient(55% 50% at 85% 85%, rgba(255,40,85,0.16), transparent 65%), radial-gradient(45% 40% at 50% 0%, rgba(255,255,255,0.06), transparent 72%)',
        }}
      />

      {/* Subtle 35mm film grain */}
      <div className="film-grain" aria-hidden="true" />

      <form
        onSubmit={onSubmit}
        onPointerMove={handleSheenMove}
        className="sheen-card card-obsidian auth-card-in relative z-10 my-auto w-full max-w-[430px] rounded-[30px] bg-[#0e1015]/82 p-7 backdrop-blur-2xl sm:p-9"
      >
        {/* Top directional glass rim highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
        />

        {/* Brand mark */}
        <div className="mb-6 flex items-center gap-2.5">
          <span className="auth-dot-pulse h-2.5 w-2.5 rounded-full bg-[#e50914]" />
          <span className="text-[0.72rem] font-black tracking-[0.3em] text-white/95">
            STREMA
          </span>
        </div>

        <span className="mb-4 inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[0.65rem] font-bold tracking-[0.16em] text-red-300/90">
          {badge}
        </span>

        <h1 className="mb-2.5 text-3xl font-black leading-[1.05] tracking-[-0.03em] text-[#f5f5f7] sm:text-[2.25rem]">
          {title}
        </h1>

        <p className="mb-7 text-[0.92rem] leading-relaxed text-white/55">
          {subtitle}
        </p>

        <div className="space-y-4">{children}</div>

        {error && (
          <div className="mt-4 rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="group relative mt-7 flex h-13 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-[16px] bg-gradient-to-r from-[#e50914] to-[#ff2a39] text-sm font-bold tracking-tight text-white shadow-[0_14px_34px_rgba(229,9,20,0.38),inset_0_1px_0_rgba(255,255,255,0.22)] transition-all duration-200 hover:brightness-110 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-65"
        >
          {/* Subtle light sweep on hover */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full"
          />
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>{loadingLabel}</span>
            </>
          ) : (
            <>
              <span>{submitLabel}</span>
              <ArrowRight
                size={16}
                className="transition-transform duration-200 group-hover:translate-x-0.5"
              />
            </>
          )}
        </button>

        <div className="mt-6 flex items-center justify-center border-t border-white/[0.06] pt-5">
          <Link
            href={footerHref}
            className="text-sm font-medium text-white/55 transition-colors hover:text-white"
          >
            {footerLabel}
          </Link>
        </div>
      </form>
    </div>
  );
}

const inputClass =
  'h-12 w-full rounded-[14px] border border-white/[0.08] bg-white/[0.03] px-4 text-sm text-white placeholder:text-white/30 outline-none shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition-all duration-200 focus:border-white/30 focus:bg-white/[0.06] focus:ring-4 focus:ring-white/[0.06]';

function PasswordField({
  value,
  onChange,
  autoComplete,
  minLength,
}: {
  value: string;
  onChange: (val: string) => void;
  autoComplete: 'current-password' | 'new-password';
  minLength?: number;
}) {
  const [show, setShow] = useState(false);

  return (
    <div className="flex flex-col gap-1.5">
      <label className="pl-1 text-xs font-medium tracking-wide text-white/70">
        Password
      </label>
      <div className="relative">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="••••••••"
          autoComplete={autoComplete}
          minLength={minLength}
          required
          className={`${inputClass} pr-11`}
        />
        <button
          type="button"
          onClick={() => setShow((prev) => !prev)}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer p-1 text-white/40 transition-colors hover:text-white"
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  );
}

export function SignInCard() {
  const router = useRouter();
  const supabase = createClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    router.push('/');
    router.refresh();
  }

  return (
    <AuthShell
      badge="WELCOME BACK"
      title="Sign in to Strema"
      subtitle="Sign in to pick up right where you left off."
      error={error}
      loading={loading}
      submitLabel="Sign in"
      loadingLabel="Signing in..."
      footerHref="/auth/sign-up"
      footerLabel="New to Strema? Create an account"
      onSubmit={onSubmit}
    >
      <div className="flex flex-col gap-1.5">
        <label className="pl-1 text-xs font-medium tracking-wide text-white/70">
          Email
        </label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          required
          className={inputClass}
        />
      </div>

      <PasswordField
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
    </AuthShell>
  );
}

export function SignUpCard() {
  const router = useRouter();
  const supabase = createClient();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: displayName.trim(),
        },
      },
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    router.push('/auth/sign-in');
  }

  return (
    <AuthShell
      badge="CREATE ACCOUNT"
      title="Start watching"
      subtitle="Create your account and unlock your personal theater."
      error={error}
      loading={loading}
      submitLabel="Create account"
      loadingLabel="Creating account..."
      footerHref="/auth/sign-in"
      footerLabel="Already have an account? Sign in"
      onSubmit={onSubmit}
    >
      <div className="flex flex-col gap-1.5">
        <label className="pl-1 text-xs font-medium tracking-wide text-white/70">
          Display Name
        </label>
        <input
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Your name"
          autoComplete="name"
          required
          className={inputClass}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="pl-1 text-xs font-medium tracking-wide text-white/70">
          Email
        </label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          required
          className={inputClass}
        />
      </div>

      <PasswordField
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        minLength={6}
      />
    </AuthShell>
  );
}