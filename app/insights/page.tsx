// app/insights/page.tsx
import { redirect } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import {
  getTitle,
  getPosterUrl,
  fetchMovieDetails,
  fetchTvDetails,
} from '@/lib/tmdb';

export const dynamic = 'force-dynamic';

type WatchHistoryRow = {
  user_id: string;
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  provider_key: string | null;
  progress_seconds: number | null;
  duration_seconds: number | null;
  progress_percent: number | null;
  status?: 'playing' | 'paused' | 'completed' | null;
  updated_at: string;
  season_number: number | null;
  episode_number: number | null;
};

type UserProfile = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string | null;
};

type MediaDetail = {
  id: number;
  title?: string;
  name?: string;
  poster_path?: string | null;
  genres?: { id: number; name: string }[];
};

type InsightsMetrics = {
  totalTitles: number;
  moviesWatched: number;
  tvWatched: number;
  estimatedHours: number;
  avgCompletion: number | null;
  trackedSessions: number;
  totalSessions: number;
  favoriteGenres: string[];
  preferredType: 'movie' | 'tv' | 'mixed';
  bingeTendency: 'low' | 'medium' | 'high';
  activeTimeOfDay: 'morning' | 'afternoon' | 'evening' | 'late-night' | null;
};

type AggregatedTitle = {
  key: string;
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  latestRow: WatchHistoryRow;
  episodesCount: number;
  completedEpisodes: number;
  totalSecondsWatched: number;
  avgPercent: number | null;
};

function aggregateByTitle(rows: WatchHistoryRow[]): AggregatedTitle[] {
  const groups = new Map<string, WatchHistoryRow[]>();

  for (const row of rows) {
    const key = `${row.media_type}:${row.tmdb_id}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const result: AggregatedTitle[] = [];

  for (const [key, list] of groups.entries()) {
    const sorted = [...list].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
    const latest = sorted[0];

    const totalSecondsWatched = list.reduce((sum, r) => {
      const dur = r.duration_seconds ?? 0;
      const pct =
        r.status === 'completed'
          ? 100
          : Math.min(Math.max(r.progress_percent ?? 0, 0), 100);
      if (r.status === 'completed' && dur > 0) return sum + dur;
      if ((r.progress_seconds ?? 0) > 0) return sum + (r.progress_seconds ?? 0);
      return dur > 0 ? sum + (dur * pct) / 100 : sum;
    }, 0);

    const pcts = list
      .map((r) =>
        r.status === 'completed'
          ? 100
          : r.duration_seconds && r.duration_seconds > 0
          ? Math.min(Math.max(r.progress_percent ?? 0, 0), 100)
          : null
      )
      .filter((v): v is number => v !== null);

    const avgPercent = pcts.length
      ? Number((pcts.reduce((a, b) => a + b, 0) / pcts.length).toFixed(1))
      : null;

    const completedEpisodes = list.filter(
      (r) => r.status === 'completed' || (r.progress_percent ?? 0) >= 95
    ).length;

    result.push({
      key,
      tmdb_id: latest.tmdb_id,
      media_type: latest.media_type,
      latestRow: latest,
      episodesCount: list.length,
      completedEpisodes,
      totalSecondsWatched,
      avgPercent,
    });
  }

  return result.sort(
    (a, b) =>
      new Date(b.latestRow.updated_at).getTime() -
      new Date(a.latestRow.updated_at).getTime()
  );
}

function isProgressTracked(row: WatchHistoryRow): boolean {
  const duration = row.duration_seconds ?? 0;
  const pct = row.progress_percent ?? 0;
  if (duration > 0 || pct > 0 || row.status === 'completed') return true;
  return row.provider_key !== 'vidsrc';
}

function getEffectivePercent(row: WatchHistoryRow): number | null {
  if (row.status === 'completed') return 100;
  const duration = row.duration_seconds ?? 0;
  const pct = row.progress_percent ?? 0;
  if (duration <= 0 && pct <= 0 && row.provider_key === 'vidsrc') {
    return null;
  }
  return Math.min(Math.max(pct, 0), 100);
}

function deduplicateLatestByTitle(rows: WatchHistoryRow[]): WatchHistoryRow[] {
  const seen = new Set<string>();
  const deduped: WatchHistoryRow[] = [];

  for (const row of rows) {
    const key = `${row.media_type}:${row.tmdb_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(row);
  }

  return deduped;
}

async function getSupabaseServer() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: () => {},
      },
    }
  );
}

async function fetchMediaDetailMap(rows: WatchHistoryRow[]) {
  const uniqueTargets = new Map<
    string,
    { mediaType: 'movie' | 'tv'; tmdbId: number }
  >();

  for (const row of rows) {
    const key = `${row.media_type}:${row.tmdb_id}`;
    if (!uniqueTargets.has(key)) {
      uniqueTargets.set(key, { mediaType: row.media_type, tmdbId: row.tmdb_id });
    }
  }

  const detailMap = new Map<string, MediaDetail>();

  await Promise.all(
    [...uniqueTargets.entries()].map(async ([key, target]) => {
      try {
        const details =
          target.mediaType === 'movie'
            ? await fetchMovieDetails(target.tmdbId)
            : await fetchTvDetails(target.tmdbId);
        if (details) {
          detailMap.set(key, details as unknown as MediaDetail);
        }
      } catch {
        // ignore failed TMDB calls for insights
      }
    })
  );

  return detailMap;
}

function computeInsights(
  history: WatchHistoryRow[],
  detailMap: Map<string, MediaDetail>
): InsightsMetrics {
  if (!history.length) {
    return {
      totalTitles: 0,
      moviesWatched: 0,
      tvWatched: 0,
      estimatedHours: 0,
      avgCompletion: null,
      trackedSessions: 0,
      totalSessions: 0,
      favoriteGenres: [],
      preferredType: 'mixed',
      bingeTendency: 'low',
      activeTimeOfDay: null,
    };
  }

  const uniqueTitles = deduplicateLatestByTitle(history);
  const movieCount = uniqueTitles.filter((h) => h.media_type === 'movie').length;
  const tvCount = uniqueTitles.filter((h) => h.media_type === 'tv').length;

  const trackedRows = history.filter(isProgressTracked);
  const avgCompletion = trackedRows.length
    ? Number(
        (
          trackedRows.reduce(
            (sum, h) => sum + (getEffectivePercent(h) ?? 0),
            0
          ) / trackedRows.length
        ).toFixed(1)
      )
    : null;

  const estimatedHours = history.reduce((sum, h) => {
    const duration = h.duration_seconds ?? 0;
    const pct = getEffectivePercent(h);
    if (duration > 0 && pct !== null) {
      return sum + (duration * (pct / 100)) / 3600;
    }
    const ratio = pct !== null ? pct / 100 : 0.5;
    return sum + (h.media_type === 'movie' ? 2 * ratio : 0.75 * ratio);
  }, 0);

  const timeBuckets: Record<'morning' | 'afternoon' | 'evening' | 'late-night', number> = {
    morning: 0,
    afternoon: 0,
    evening: 0,
    'late-night': 0,
  };

  for (const h of history) {
    const hour = new Date(h.updated_at).getHours();
    if (hour >= 5 && hour < 12) timeBuckets.morning += 1;
    else if (hour >= 12 && hour < 18) timeBuckets.afternoon += 1;
    else if (hour >= 18 && hour < 23) timeBuckets.evening += 1;
    else timeBuckets['late-night'] += 1;
  }

  const sortedTime = (
    Object.entries(timeBuckets) as [NonNullable<InsightsMetrics['activeTimeOfDay']>, number][]
  ).sort((a, b) => b[1] - a[1]);

  const activeTimeOfDay: InsightsMetrics['activeTimeOfDay'] =
    sortedTime[0][1] > 0 ? sortedTime[0][0] : null;

  const now = Date.now();
  const last30 = history.filter(
    (h) => now - new Date(h.updated_at).getTime() <= 30 * 24 * 60 * 60 * 1000
  );
  const sessionsPerDay = last30.length / 30;
  let bingeTendency: InsightsMetrics['bingeTendency'] = 'low';
  if (sessionsPerDay > 1.5) bingeTendency = 'high';
  else if (sessionsPerDay > 0.5) bingeTendency = 'medium';

  let preferredType: InsightsMetrics['preferredType'] = 'mixed';
  if (movieCount > tvCount * 1.3) preferredType = 'movie';
  else if (tvCount > movieCount * 1.3) preferredType = 'tv';

  const dedupedForGenres = deduplicateLatestByTitle(history).slice(0, 15);
  const genreCounts = new Map<number, number>();
  const genreNames = new Map<number, string>();

  for (const h of dedupedForGenres) {
    const details = detailMap.get(`${h.media_type}:${h.tmdb_id}`);
    const genres = details?.genres;
    if (!genres?.length) continue;

    for (const g of genres) {
      genreCounts.set(g.id, (genreCounts.get(g.id) ?? 0) + 1);
      if (!genreNames.has(g.id)) genreNames.set(g.id, g.name);
    }
  }

  const favoriteGenres = [...genreCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id]) => genreNames.get(id) ?? 'Unknown');

  return {
    totalTitles: new Set(history.map((h) => `${h.media_type}:${h.tmdb_id}`)).size,
    moviesWatched: movieCount,
    tvWatched: tvCount,
    estimatedHours: Number(estimatedHours.toFixed(1)),
    avgCompletion,
    trackedSessions: trackedRows.length,
    totalSessions: history.length,
    favoriteGenres,
    preferredType,
    bingeTendency,
    activeTimeOfDay,
  };
}

function formatTimeOfDay(label: InsightsMetrics['activeTimeOfDay']): string {
  if (!label) return 'No dominant time yet';
  if (label === 'late-night') return 'Late Night';
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default async function InsightsPage() {
  const supabase = await getSupabaseServer();

  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser) redirect('/auth/sign-in');

  const [{ data: profile }, { data: historyData, error: historyError }] =
    await Promise.all([
      supabase
        .from('profiles')
        .select('display_name, avatar_url, created_at')
        .eq('id', authUser.id)
        .maybeSingle(),
      supabase
        .from('watch_history')
        .select(
          'user_id, tmdb_id, media_type, provider_key, progress_seconds, duration_seconds, progress_percent, status, updated_at, season_number, episode_number'
        )
        .eq('user_id', authUser.id)
        .order('updated_at', { ascending: false })
        .limit(200),
    ]);

  if (historyError) {
    console.error('[insights] watch_history query failed:', historyError.message);
  }

  const user: UserProfile = {
    id: authUser.id,
    displayName:
      profile?.display_name ??
      authUser.user_metadata?.display_name ??
      authUser.email?.split('@')[0] ??
      'User',
    avatarUrl:
      profile?.avatar_url ?? authUser.user_metadata?.avatar_url ?? null,
    createdAt: profile?.created_at ?? authUser.created_at ?? null,
  };

  const history = (historyData ?? []) as WatchHistoryRow[];
  const recentHistory = deduplicateLatestByTitle(history).slice(0, 8);

  const detailMap = await fetchMediaDetailMap([
    ...deduplicateLatestByTitle(history).slice(0, 15),
    ...recentHistory,
  ]);
  const insights = computeInsights(history, detailMap);

  return (
    <main className="min-h-screen bg-black text-slate-100">
      {/* Floating background glows */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-32 -top-40 h-80 w-80 rounded-full bg-red-500/25 blur-3xl" />
        <div className="absolute -right-24 top-40 h-72 w-72 rounded-full bg-purple-500/15 blur-3xl" />
        <div className="absolute bottom-[-6rem] left-1/2 h-96 w-[32rem] -translate-x-1/2 rounded-[999px] bg-gradient-to-r from-red-500/20 via-fuchsia-500/10 to-emerald-400/10 blur-3xl" />
      </div>

      <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        {/* Top nav + back button */}
        <header className="mb-6 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 shadow-lg shadow-black/40 backdrop-blur-xl transition hover:border-red-400/60 hover:bg-white/10 hover:text-white hover:shadow-red-500/30"
          >
            <span className="inline-flex h-1.5 w-1.5 rounded-full bg-red-500 shadow-[0_0_10px_rgba(248,113,113,0.8)]" />
            Back to Home
          </Link>

          <Link
            href="/profile"
            className="inline-flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
          >
            {user.displayName}
          </Link>
        </header>

        {/* Hero header */}
        <section className="mb-8 rounded-[28px] border border-white/10 bg-gradient-to-br from-white/5 via-white/0 to-white/5 p-[1px] shadow-[0_18px_60px_rgba(0,0,0,0.75)]">
          <div className="relative flex flex-col gap-5 rounded-[27px] bg-gradient-to-r from-black/80 via-black/70 to-black/50 px-5 py-5 backdrop-blur-2xl sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-red-400/40 bg-black/70 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-red-200 shadow-[0_0_22px_rgba(248,113,113,0.45)]">
                <span className="inline-flex h-1.5 w-1.5 rounded-full bg-red-400 shadow-[0_0_10px_rgba(248,113,113,0.9)]" />
                Streaming Intelligence
              </div>
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-50 sm:text-4xl md:text-[2.6rem]">
                  Your <span className="text-red-400">Insights</span>
                </h1>
                <p className="mt-2 max-w-xl text-sm text-slate-300/80 sm:text-[15px]">
                  A cinematic snapshot of how you watch – what you love, when you binge,
                  and the stories that keep you up past midnight.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-start gap-2 text-xs text-slate-300/80 sm:items-end sm:text-right">
              <p className="font-medium text-slate-200">
                {history.length > 0
                  ? 'Streaming personality unlocked'
                  : 'Start watching to unlock insights'}
              </p>
              <p className="text-[11px] uppercase tracking-[0.18em] text-slate-400">
                {insights.totalTitles} unique titles • {insights.estimatedHours} hrs watched
              </p>
            </div>
          </div>
        </section>

        <div className="grid gap-7 lg:grid-cols-3">
          {/* Left column: metrics + taste */}
          <div className="space-y-7 lg:col-span-2">
            {/* Analytics cards grid */}
            <section className="rounded-[30px] border border-white/10 bg-white/5 p-[1px] shadow-[0_18px_60px_rgba(0,0,0,0.75)]">
              <div className="rounded-[29px] bg-gradient-to-br from-black/80 via-black/65 to-black/80 p-5 backdrop-blur-2xl sm:p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-sm font-medium uppercase tracking-[0.2em] text-slate-400">
                    Core Stats
                  </h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {/* Total Titles */}
                  <div className="group relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/10 via-white/5 to-white/0 px-4 py-4 shadow-[0_14px_40px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
                    <div className="absolute inset-0 bg-gradient-to-br from-red-500/15 via-transparent to-fuchsia-500/10 opacity-0 transition group-hover:opacity-100" />
                    <div className="relative flex flex-col gap-2">
                      <div className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] text-slate-400">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-500/20 text-xs text-red-300 shadow-[0_0_15px_rgba(248,113,113,0.7)] ring-1 ring-red-500/40">
                          ▲
                        </span>
                        Total Titles
                      </div>
                      <p className="text-2xl font-semibold text-slate-50">
                        {insights.totalTitles}
                      </p>
                      <p className="text-xs text-slate-400">
                        Unique movies and shows in your universe.
                      </p>
                    </div>
                  </div>

                  {/* Movies Watched */}
                  <div className="group relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/10 via-white/5 to-white/0 px-4 py-4 shadow-[0_14px_40px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
                    <div className="absolute inset-0 bg-gradient-to-br from-rose-500/15 via-transparent to-red-500/10 opacity-0 transition group-hover:opacity-100" />
                    <div className="relative flex flex-col gap-2">
                      <div className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] text-slate-400">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[11px]">
                          🎬
                        </span>
                        Movies Watched
                      </div>
                      <p className="text-2xl font-semibold text-slate-50">
                        {insights.moviesWatched}
                      </p>
                      <p className="text-xs text-slate-400">
                        Feature-length escapes you’ve started.
                      </p>
                    </div>
                  </div>

                  {/* TV Shows Watched */}
                  <div className="group relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/10 via-white/5 to-white/0 px-4 py-4 shadow-[0_14px_40px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
                    <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/15 via-transparent to-sky-500/10 opacity-0 transition group-hover:opacity-100" />
                    <div className="relative flex flex-col gap-2">
                      <div className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] text-slate-400">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[11px]">
                          📺
                        </span>
                        TV Shows Watched
                      </div>
                      <p className="text-2xl font-semibold text-slate-50">
                        {insights.tvWatched}
                      </p>
                      <p className="text-xs text-slate-400">
                        Series that pulled you into new worlds.
                      </p>
                    </div>
                  </div>

                  {/* Estimated Watch Hours */}
                  <div className="group relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/10 via-white/5 to-white/0 px-4 py-4 shadow-[0_14px_40px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
                    <div className="absolute inset-0 bg-gradient-to-br from-amber-500/15 via-transparent to-orange-500/10 opacity-0 transition group-hover:opacity-100" />
                    <div className="relative flex flex-col gap-2">
                      <div className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] text-slate-400">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[11px]">
                          ⏱
                        </span>
                        Estimated Hours
                      </div>
                      <p className="text-2xl font-semibold text-slate-50">
                        {insights.estimatedHours}
                      </p>
                      <p className="text-xs text-slate-400">
                        Blended from tracked duration and session estimates.
                      </p>
                    </div>
                  </div>

                  {/* Average Completion */}
                  <div className="group relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/10 via-white/5 to-white/0 px-4 py-4 shadow-[0_14px_40px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
                    <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/15 via-transparent to-teal-500/10 opacity-0 transition group-hover:opacity-100" />
                    <div className="relative flex flex-col gap-2">
                      <div className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] text-slate-400">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[11px]">
                          ✔
                        </span>
                        Avg Completion
                      </div>
                      <p className="text-2xl font-semibold text-slate-50">
                        {insights.avgCompletion !== null ? `${insights.avgCompletion}%` : '—'}
                      </p>
                      <p className="text-xs text-slate-400">
                        {insights.trackedSessions > 0
                          ? `Based on ${insights.trackedSessions} tracked sessions.`
                          : 'Provider does not report playback progress.'}
                      </p>
                    </div>
                  </div>

                  {/* Sessions */}
                  <div className="group relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/10 via-white/5 to-white/0 px-4 py-4 shadow-[0_14px_40px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
                    <div className="absolute inset-0 bg-gradient-to-br from-fuchsia-500/15 via-transparent to-red-500/10 opacity-0 transition group-hover:opacity-100" />
                    <div className="relative flex flex-col gap-2">
                      <div className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] text-slate-400">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[11px]">
                          ⚡
                        </span>
                        Total Sessions
                      </div>
                      <p className="text-2xl font-semibold text-slate-50">
                        {insights.totalSessions}
                      </p>
                      <p className="text-xs text-slate-400">
                        Individual viewing sessions you’ve started.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Taste profile */}
            <section className="rounded-[30px] border border-white/10 bg-white/5 p-[1px] shadow-[0_18px_60px_rgba(0,0,0,0.75)]">
              <div className="rounded-[29px] bg-gradient-to-br from-black/80 via-black/65 to-black/80 p-5 backdrop-blur-2xl sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="text-sm font-medium uppercase tracking-[0.2em] text-slate-400">
                    Taste Profile
                  </h2>
                  <span className="rounded-full bg-red-500/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-red-200">
                    Personalized
                  </span>
                </div>

                <div className="grid gap-5 md:grid-cols-3">
                  <div className="space-y-2">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-slate-400">
                      Favorite Genres
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {insights.favoriteGenres.length ? (
                        insights.favoriteGenres.map((g) => (
                          <span
                            key={g}
                            className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200"
                          >
                            {g}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-slate-500">
                          Watch a bit more to reveal your top genres.
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-slate-400">
                      Preferred Format
                    </p>
                    <p className="text-sm font-medium text-slate-100">
                      {insights.preferredType === 'movie'
                        ? 'Feature-length Stories'
                        : insights.preferredType === 'tv'
                        ? 'Series & Long-form Worlds'
                        : 'Balanced between Movies & Series'}
                    </p>
                    <p className="text-xs text-slate-400">
                      Your sessions lean slightly toward{' '}
                      <span className="text-slate-100">
                        {insights.preferredType === 'movie'
                          ? 'films'
                          : insights.preferredType === 'tv'
                          ? 'shows'
                          : 'both formats equally'}
                      </span>
                      .
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-slate-400">
                      Binge Tendency
                    </p>
                    <p className="text-sm font-medium text-slate-100">
                      {insights.bingeTendency === 'high'
                        ? 'Certified Binge-Watcher'
                        : insights.bingeTendency === 'medium'
                        ? 'Controlled Marathoner'
                        : 'Slow & Selective'}
                    </p>
                    <p className="text-xs text-slate-400">
                      Most active during{' '}
                      <span className="text-slate-100">
                        {formatTimeOfDay(insights.activeTimeOfDay)}
                      </span>
                      .
                    </p>
                  </div>
                </div>

                <div className="mt-5 rounded-2xl border border-white/10 bg-gradient-to-r from-red-500/15 via-transparent to-purple-500/10 px-4 py-3 text-xs text-slate-200">
                  {insights.favoriteGenres.length > 0 ? (
                    <p>
                      You tend to gravitate toward{' '}
                      <span className="font-semibold">
                        {insights.favoriteGenres.join(', ')}
                      </span>{' '}
                      with a{' '}
                      <span className="font-semibold">
                        {insights.bingeTendency === 'high'
                          ? 'strong binge streak'
                          : insights.bingeTendency === 'medium'
                          ? 'steady viewing rhythm'
                          : 'focused, selective approach'}
                      </span>
                      . Your screen lights up most often in the{' '}
                      <span className="font-semibold">
                        {formatTimeOfDay(insights.activeTimeOfDay)}
                      </span>
                      .
                    </p>
                  ) : (
                    <p>
                      Once you’ve spent a bit more time here, this space will transform
                      into a cinematic map of your streaming personality.
                    </p>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Right column: activity + viewing behavior */}
          <div className="space-y-7">
            {/* Recent Activity */}
            <section className="rounded-[30px] border border-white/10 bg-white/5 p-[1px] shadow-[0_18px_60px_rgba(0,0,0,0.8)]">
              <div className="rounded-[29px] bg-gradient-to-br from-black/85 via-black/70 to-black/85 p-5 backdrop-blur-2xl sm:p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-sm font-medium uppercase tracking-[0.2em] text-slate-400">
                    Recent Activity
                  </h2>
                </div>

                {recentHistory.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Your latest watches will appear here as you explore more stories.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {recentHistory.map((h) => {
                      const details = detailMap.get(`${h.media_type}:${h.tmdb_id}`);
                      if (!details) return null;

                      const title = getTitle(details as any);
                      const date = new Date(h.updated_at);
                      const progress = getEffectivePercent(h);
                      const isCompleted =
                        h.status === 'completed' ||
                        (progress !== null && progress >= 95);
                      const itemHref = `/${h.media_type}/${h.tmdb_id}`;

                      return (
                        <li key={`${h.media_type}:${h.tmdb_id}`}>
                          <Link
                            href={itemHref}
                            className="group flex items-center gap-3 overflow-hidden rounded-2xl border border-white/5 bg-white/5 px-3 py-2.5 text-xs text-slate-200 shadow-[0_10px_30px_rgba(0,0,0,0.65)] backdrop-blur-2xl transition hover:border-red-400/60 hover:bg-white/10 hover:shadow-red-500/25"
                          >
                            <div className="relative h-10 w-7 shrink-0 overflow-hidden rounded-lg bg-slate-800/80">
                              {details.poster_path ? (
                                <Image
                                  src={getPosterUrl(details.poster_path, 'w300')}
                                  alt={title}
                                  fill
                                  sizes="28px"
                                  className="object-cover"
                                />
                              ) : null}
                            </div>
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-[13px] font-medium">
                                  {title}
                                </p>
                                <span className="shrink-0 rounded-full bg-white/8 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-slate-300">
                                  {h.media_type === 'movie' ? 'Movie' : 'Series'}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <p className="truncate text-[11px] text-slate-400">
                                  Last watched{' '}
                                  {date.toLocaleDateString(undefined, {
                                    month: 'short',
                                    day: 'numeric',
                                  })}{' '}
                                  at{' '}
                                  {date.toLocaleTimeString(undefined, {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </p>
                                <span className="shrink-0 text-[11px] text-slate-300">
                                  {progress !== null
                                    ? `${progress.toFixed(0)}%`
                                    : isCompleted
                                    ? 'Watched'
                                    : 'Logged'}
                                </span>
                              </div>
                              {progress !== null && (
                                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800/80">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-red-500 via-rose-500 to-orange-400 shadow-[0_0_12px_rgba(248,113,113,0.8)] transition-[width]"
                                    style={{ width: `${progress}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>

            {/* Viewing behavior summary */}
            <section className="rounded-[30px] border border-white/10 bg-white/5 p-[1px] shadow-[0_18px_60px_rgba(0,0,0,0.8)]">
              <div className="rounded-[29px] bg-gradient-to-br from-black/85 via-black/70 to-black/85 p-5 backdrop-blur-2xl sm:p-6">
                <h2 className="mb-3 text-sm font-medium uppercase tracking-[0.2em] text-slate-400">
                  Viewing Behavior
                </h2>
                <ul className="space-y-2.5 text-xs text-slate-200">
                  <li className="flex gap-2">
                    <span className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-red-400 shadow-[0_0_10px_rgba(248,113,113,0.8)]" />
                    <p>
                      You{' '}
                      <span className="font-semibold">
                        {insights.preferredType === 'movie'
                          ? 'lean toward cinematic, one-sitting stories.'
                          : insights.preferredType === 'tv'
                          ? 'tend to live inside long-form series worlds.'
                          : 'balance movies and series in your watch list.'}
                      </span>
                    </p>
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400/90" />
                    <p>
                      Most of your sessions happen around{' '}
                      <span className="font-semibold">
                        {formatTimeOfDay(insights.activeTimeOfDay)}.
                      </span>{' '}
                      That’s when your streaming universe really lights up.
                    </p>
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/90" />
                    <p>
                      {insights.avgCompletion !== null ? (
                        <>
                          Your average completion rate of{' '}
                          <span className="font-semibold">{insights.avgCompletion}%</span>{' '}
                          suggests you{' '}
                          <span className="font-semibold">
                            {insights.avgCompletion >= 80
                              ? 'stay loyal to your stories.'
                              : insights.avgCompletion >= 50
                              ? 'give most titles a fair chance.'
                              : 'are highly selective and quick to move on.'}
                          </span>
                        </>
                      ) : (
                        <>
                          Completion tracking isn’t reported by your current embed
                          provider yet, so sessions are shown as logged activity.
                        </>
                      )}
                    </p>
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-fuchsia-400/90" />
                    <p>
                      With roughly{' '}
                      <span className="font-semibold">
                        {insights.totalSessions} sessions
                      </span>{' '}
                      logged, your watch history is quietly training a smarter,
                      more personalized home screen.
                    </p>
                  </li>
                </ul>
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}