import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { Navbar } from '@/components/navbar';
import { HeroBanner } from '@/components/hero-banner';
import { SectionRow } from '@/components/section-row';
import { CountrySectionRow, CountryItem } from '@/components/country-section-row';
import { GenreSectionRow } from '@/components/genre-section-row';
import { getUserWatchlist } from '@/lib/watchlist';
import {
  fetchPopularMovies,
  fetchPopularTv,
  fetchTrendingAll,
  fetchTrendingMovies,
  fetchTrendingTv,
  fetchTopRatedMovies,
  fetchTopRatedTv,
  fetchMovieRecommendations,
  fetchTvRecommendations,
  fetchNowPlayingMovies,
  fetchMovieGenres,
  fetchMovieDetails,
  fetchTvDetails,
  fetchMovieTrailer,
  fetchTvTrailer,
  getTitle,
  TmdbListResponse,
  TmdbMovie,
} from '@/lib/tmdb';
import { RatingNotice } from '@/components/rating-notice';

export const dynamic = 'force-dynamic';

type HomeMediaItem = {
  id: number;
  title?: string;
  name?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average: number;
  vote_count: number;
  popularity: number;
  original_language?: string;
  media_type: 'movie' | 'tv';
  trailerKey?: string | null;
  href?: string;
  season?: number | null;
  episode?: number | null;
  progress?: number | null;
  genre_ids?: number[];
  genres?: { id: number; name: string }[];
};

type PagedResponse<T> = {
  page: number;
  results: T[];
  total_pages: number;
  total_results: number;
};

type WatchHistoryRow = {
  id: number;
  user_id: string;
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  season_number?: number | null;
  episode_number?: number | null;
  progress_percent?: number | null;
  status?: string | null;
  updated_at: string;
};

type WatchHistoryCompletionRow = {
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  season_number?: number | null;
  episode_number?: number | null;
  progress_percent?: number | null;
  status?: string | null;
};

type WatchlistRow = {
  tmdb_id: number;
  media_type: 'movie' | 'tv';
};

const EMPTY_LIST_RESPONSE: PagedResponse<HomeMediaItem> = {
  page: 1,
  results: [],
  total_pages: 1,
  total_results: 0,
};

const POPULAR_COUNTRIES: CountryItem[] = [
  { iso: 'IN', name: 'India', flag: '🇮🇳' },
  { iso: 'US', name: 'United States', flag: '🇺🇸' },
  { iso: 'KR', name: 'South Korea', flag: '🇰🇷' },
  { iso: 'JP', name: 'Japan', flag: '🇯🇵' },
  { iso: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { iso: 'FR', name: 'France', flag: '🇫🇷' },
  { iso: 'ES', name: 'Spain', flag: '🇪🇸' },
];

function withMediaType<T extends { id: number }>(
  items: T[] = [],
  mediaType: 'movie' | 'tv'
): (T & { media_type: 'movie' | 'tv' })[] {
  return items.map((item) => ({
    ...item,
    media_type: mediaType,
  }));
}

function takeFirst(items: HomeMediaItem[], limit: number) {
  return items.slice(0, limit);
}

function mixAndLimit(limit: number, ...groups: HomeMediaItem[][]) {
  return groups.flat().slice(0, limit);
}

async function safe<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch {
    return fallback;
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function run() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => run())
  );
  return results;
}

function createMediaDetailsLoader() {
  const cache = new Map<string, Promise<HomeMediaItem | null>>();

  return (mediaType: 'movie' | 'tv', tmdbId: number) => {
    const key = `${mediaType}:${tmdbId}`;
    const existing = cache.get(key);
    if (existing) return existing;

    const promise = (async () => {
      try {
        if (mediaType === 'movie') {
          const item = await fetchMovieDetails(tmdbId);
          return { ...(item as unknown as HomeMediaItem), media_type: 'movie' as const };
        }
        const item = await fetchTvDetails(tmdbId);
        return { ...(item as unknown as HomeMediaItem), media_type: 'tv' as const };
      } catch {
        return null;
      }
    })();

    cache.set(key, promise);
    return promise;
  };
}

async function withTrailerKeys(
  items: HomeMediaItem[],
  limit?: number
): Promise<HomeMediaItem[]> {
  const sliced = typeof limit === 'number' ? items.slice(0, limit) : items;

  return mapWithConcurrency(sliced, 4, async (item) => {
    try {
      const trailer =
        item.media_type === 'tv'
          ? await fetchTvTrailer(item.id)
          : await fetchMovieTrailer(item.id);

      return {
        ...item,
        trailerKey: trailer?.key ?? null,
      };
    } catch {
      return {
        ...item,
        trailerKey: null,
      };
    }
  });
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

async function getSessionUser() {
  const supabase = await getSupabaseServer();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, avatar_url, created_at')
    .eq('id', user.id)
    .maybeSingle();

  return {
    id: user.id,
    displayName:
      profile?.display_name ??
      user.user_metadata?.display_name ??
      user.email?.split('@')[0] ??
      'User',
    avatarUrl: profile?.avatar_url ?? user.user_metadata?.avatar_url ?? null,
    createdAt: profile?.created_at ?? user.created_at ?? null,
  };
}

async function getContinueWatching(
  userId: string,
  loadDetails: ReturnType<typeof createMediaDetailsLoader>
): Promise<HomeMediaItem[]> {
  const supabase = await getSupabaseServer();

  const [{ data }, { data: completedRows }] = await Promise.all([
    supabase
      .from('continue_watching')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(30),
    supabase
      .from('watch_history')
      .select('tmdb_id, media_type, season_number, episode_number, progress_percent, status')
      .eq('user_id', userId)
      .or('status.eq.completed,progress_percent.gte.95'),
  ]);

  type ContinueWatchingRow = {
    user_id: string;
    tmdb_id: number;
    media_type: 'movie' | 'tv';
    season_number?: number | null;
    episode_number?: number | null;
    provider_key?: string | null;
    progress_percent?: number | null;
    updated_at: string;
  };

  const completedMovies = new Set<number>();
  const completedEpisodes = new Set<string>();

  for (const h of (completedRows ?? []) as WatchHistoryCompletionRow[]) {
    if (h.media_type === 'movie') {
      completedMovies.add(Number(h.tmdb_id));
    } else if (h.season_number != null && h.episode_number != null) {
      completedEpisodes.add(
        `${Number(h.tmdb_id)}:${Number(h.season_number)}:${Number(h.episode_number)}`
      );
    }
  }

  const rows = (data ?? []) as ContinueWatchingRow[];
  const filtered = rows.filter((row) => {
    if ((row.progress_percent ?? 0) >= 95) return false;

    if (row.media_type === 'movie' && completedMovies.has(Number(row.tmdb_id))) {
      return false;
    }

    if (row.media_type === 'tv') {
      if (row.season_number == null || row.episode_number == null) return false;
      const epKey = `${Number(row.tmdb_id)}:${Number(row.season_number)}:${Number(row.episode_number)}`;
      if (completedEpisodes.has(epKey)) return false;
    }

    return true;
  });

  const latestByTitle = new Map<string, ContinueWatchingRow>();

  for (const row of filtered) {
    const key =
      row.media_type === 'movie'
        ? `movie:${row.tmdb_id}`
        : `tv:${row.tmdb_id}`;

    const existing = latestByTitle.get(key);
    if (
      !existing ||
      new Date(row.updated_at).getTime() > new Date(existing.updated_at).getTime()
    ) {
      latestByTitle.set(key, row);
    }
  }

  const uniqueRows = [...latestByTitle.values()].slice(0, 10);

  const items = await mapWithConcurrency(uniqueRows, 4, async (row) => {
    const item = await loadDetails(row.media_type, Number(row.tmdb_id));
    if (!item) return null;

    const progress =
      typeof row.progress_percent === 'number' ? row.progress_percent : null;

    if (row.media_type === 'movie') {
      const movieParams = new URLSearchParams();
      if (row.provider_key) movieParams.set('provider', row.provider_key);
      const qs = movieParams.toString();

      return {
        ...item,
        media_type: 'movie' as const,
        progress,
        href: qs
          ? `/watch/movie/${row.tmdb_id}?${qs}`
          : `/watch/movie/${row.tmdb_id}`,
      };
    }

    const season = Number(row.season_number ?? 1);
    const episode = Number(row.episode_number ?? 1);
    const tvParams = new URLSearchParams({
      season: String(season),
      episode: String(episode),
    });
    if (row.provider_key) tvParams.set('provider', row.provider_key);

    return {
      ...item,
      media_type: 'tv' as const,
      season,
      episode,
      progress,
      href: `/watch/tv/${row.tmdb_id}?${tvParams.toString()}`,
    };
  });

  return items.filter((item): item is NonNullable<typeof item> => item !== null) as HomeMediaItem[];
}

async function getLatestWatched(userId: string): Promise<WatchHistoryRow | null> {
  const supabase = await getSupabaseServer();

  const { data } = await supabase
    .from('watch_history')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as WatchHistoryRow) ?? null;
}

async function getFullWatchHistory(userId: string): Promise<WatchHistoryRow[]> {
  const supabase = await getSupabaseServer();

  const { data } = await supabase
    .from('watch_history')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(100);

  return (data ?? []) as WatchHistoryRow[];
}

async function getWatchlistItems(
  watchlistRows: WatchlistRow[],
  loadDetails: ReturnType<typeof createMediaDetailsLoader>
): Promise<HomeMediaItem[]> {
  const items = await mapWithConcurrency(watchlistRows, 4, async (row) =>
    loadDetails(row.media_type, Number(row.tmdb_id))
  );
  return items.filter((item): item is HomeMediaItem => item !== null);
}

async function getGlobalMostWatchedCandidates() {
  const supabase = await getSupabaseServer();

  const { data, error } = await supabase
    .from('watch_history')
    .select('tmdb_id, media_type');

  if (error || !data) return [];

  const counts = new Map<
    string,
    { tmdb_id: number; media_type: 'movie' | 'tv'; count: number }
  >();

  for (const row of data as { tmdb_id: number; media_type: 'movie' | 'tv' }[]) {
    const key = `${row.media_type}:${row.tmdb_id}`;
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, {
        tmdb_id: Number(row.tmdb_id),
        media_type: row.media_type,
        count: 1,
      });
    }
  }

  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 12);
}

async function getBecauseYouWatchedTight(
  latestWatched: WatchHistoryRow | null,
  loadDetails: ReturnType<typeof createMediaDetailsLoader>
): Promise<HomeMediaItem[]> {
  if (!latestWatched?.tmdb_id || !latestWatched.media_type) {
    return [];
  }

  const latestDetails = await loadDetails(
    latestWatched.media_type,
    Number(latestWatched.tmdb_id)
  );
  if (!latestDetails) return [];

  const latestGenres: number[] = latestDetails.genres?.map((g) => g.id) ?? [];

  let recommendations: HomeMediaItem[] = [];
  try {
    if (latestWatched.media_type === 'movie') {
      const recs = await fetchMovieRecommendations(Number(latestWatched.tmdb_id));
      recommendations = withMediaType(
        (recs.results ?? []) as HomeMediaItem[],
        'movie'
      );
    } else {
      const recs = await fetchTvRecommendations(Number(latestWatched.tmdb_id));
      recommendations = withMediaType(
        (recs.results ?? []) as HomeMediaItem[],
        'tv'
      );
    }
  } catch {
    return [];
  }

  if (!recommendations.length) return [];

  type Scored = HomeMediaItem & { score: number };

  const scored: Array<Scored | null> = recommendations.map((item, index) => {
    const itemGenres: number[] = item.genre_ids ?? [];
    const overlap = itemGenres.filter((g) => latestGenres.includes(g)).length;
    if (overlap === 0) return null;

    const score =
      overlap * 4 +
      (item.vote_average ?? 0) / 2 +
      (item.popularity ?? 0) / 80 +
      Math.max(0, 3 - index * 0.15);

    return { ...item, score };
  });

  let filtered = scored.filter((i): i is Scored => i !== null);

  if (filtered.length < 6) {
    const seen = new Set(filtered.map((i) => `${i.media_type}:${i.id}`));
    const fallback = recommendations
      .slice(0, 10)
      .filter((item) => {
        const key = `${item.media_type}:${item.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((item) => ({ ...item, score: 0 }));

    filtered = [...filtered, ...fallback];
  }

  filtered.sort((a, b) => b.score - a.score);

  const finalMap = new Map<string, Scored>();
  for (const item of filtered) {
    const key = `${item.media_type}:${item.id}`;
    if (!finalMap.has(key)) {
      finalMap.set(key, item);
    }
  }

  return [...finalMap.values()].slice(0, 10);
}

async function getForYouPersonalized(
  userId: string,
  trendingMovies: TmdbListResponse<TmdbMovie>,
  trendingTv: TmdbListResponse<TmdbMovie>,
  topRatedMovies: TmdbListResponse<TmdbMovie>,
  topRatedTv: TmdbListResponse<TmdbMovie>,
  loadDetails: ReturnType<typeof createMediaDetailsLoader>
): Promise<HomeMediaItem[]> {
  const history = await getFullWatchHistory(userId);
  if (!history.length) return [];

  const uniqueHistoryMap = new Map<string, WatchHistoryRow>();
  for (const row of history) {
    const key = `${row.media_type}:${row.tmdb_id}`;
    if (!uniqueHistoryMap.has(key)) {
      uniqueHistoryMap.set(key, row);
    }
  }
  const uniqueHistory = [...uniqueHistoryMap.values()].slice(0, 40);

  const detailedHistory = await mapWithConcurrency(
    uniqueHistory,
    4,
    async (row) => {
      const details = await loadDetails(row.media_type, Number(row.tmdb_id));
      return details ? { row, details } : null;
    }
  );

  const historyItems = detailedHistory.filter(
    (
      item
    ): item is { row: WatchHistoryRow; details: HomeMediaItem } => item !== null
  );

  const genreCounts = new Map<number, number>();
  const nowMs = Date.now();

  for (const { row, details } of historyItems) {
    const genres = details.genres ?? [];
    if (!genres.length) continue;

    const daysAgo = (nowMs - new Date(row.updated_at).getTime()) / 86_400_000;
    const recencyWeight = Math.max(0.25, 1 - daysAgo / 90);
    const completionWeight = Math.max(0.2, (row.progress_percent ?? 0) / 100);
    const combinedWeight = recencyWeight * completionWeight;

    for (const g of genres) {
      genreCounts.set(g.id, (genreCounts.get(g.id) ?? 0) + combinedWeight);
    }
  }

  if (!genreCounts.size) return [];

  const topGenres = [...genreCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id]) => id);

  const candidatesRaw: HomeMediaItem[] = [
    ...withMediaType((trendingMovies.results ?? []) as HomeMediaItem[], 'movie'),
    ...withMediaType((trendingTv.results ?? []) as HomeMediaItem[], 'tv'),
    ...withMediaType((topRatedMovies.results ?? []) as HomeMediaItem[], 'movie'),
    ...withMediaType((topRatedTv.results ?? []) as HomeMediaItem[], 'tv'),
  ];

  if (!candidatesRaw.length) return [];

  const watchedKeySet = new Set(
    history.map((row) => `${row.media_type}:${row.tmdb_id}`)
  );

  type Scored = HomeMediaItem & { score: number; genreIds: number[] };

  const bestByKey = new Map<string, Scored>();

  for (const item of candidatesRaw) {
    const key = `${item.media_type}:${item.id}`;
    const itemGenreIds: number[] =
      item.genre_ids ?? item.genres?.map((g) => g.id) ?? [];
    const overlap = itemGenreIds.filter((g) => topGenres.includes(g)).length;

    let baseScore =
      overlap * 1.5 +
      (item.popularity ?? 0) / 50 +
      (item.vote_average ?? 0) / 2;

    if (watchedKeySet.has(key)) baseScore -= 5;

    const existing = bestByKey.get(key);
    if (!existing || baseScore > existing.score) {
      bestByKey.set(key, { ...item, genreIds: itemGenreIds, score: baseScore });
    }
  }

  const maxPerGenre = 3;
  const perGenreCount = new Map<number, number>();
  const diversified: Scored[] = [];

  for (const item of [...bestByKey.values()].sort((a, b) => b.score - a.score)) {
    if (!item.genreIds.length) {
      diversified.push(item);
      continue;
    }

    const dominant =
      item.genreIds.find((g) => topGenres.includes(g)) ?? item.genreIds[0];
    const count = perGenreCount.get(dominant) ?? 0;
    if (count >= maxPerGenre) continue;

    perGenreCount.set(dominant, count + 1);
    diversified.push(item);
  }

  const strongCore = diversified.slice(0, 8);
  const coreKeys = new Set(strongCore.map((i) => `${i.media_type}:${i.id}`));

  const exploration = diversified
    .slice(8)
    .filter(
      (item) =>
        !watchedKeySet.has(`${item.media_type}:${item.id}`) &&
        !coreKeys.has(`${item.media_type}:${item.id}`)
    )
    .sort((a, b) => b.vote_average - a.vote_average)
    .slice(0, 2);

  const finalMap = new Map<string, Scored>();
  for (const item of [...strongCore, ...exploration]) {
    const key = `${item.media_type}:${item.id}`;
    if (!finalMap.has(key)) {
      finalMap.set(key, item);
    }
  }

  return [...finalMap.values()].slice(0, 10);
}

export default async function Page() {
  const user = await getSessionUser();
  if (!user) redirect('/auth/sign-in');

  const loadDetails = createMediaDetailsLoader();

  const [
    continueWatching,
    watchlistRows,
    latestWatched,
    _nowPlaying,
    trendingAll,
    trendingMovies,
    trendingTv,
    _popularMovies,
    _popularTv,
    topRatedMovies,
    topRatedTv,
    genres,
    _globalMostWatched,
  ] = await Promise.all([
    safe(getContinueWatching(user.id, loadDetails), [] as HomeMediaItem[]),
    safe(getUserWatchlist(), [] as WatchlistRow[]),
    safe(getLatestWatched(user.id), null),
    safe(fetchNowPlayingMovies(), EMPTY_LIST_RESPONSE),
    safe(fetchTrendingAll('week'), EMPTY_LIST_RESPONSE),
    safe(fetchTrendingMovies('week'), EMPTY_LIST_RESPONSE),
    safe(fetchTrendingTv('week'), EMPTY_LIST_RESPONSE),
    safe(fetchPopularMovies(), EMPTY_LIST_RESPONSE),
    safe(fetchPopularTv(), EMPTY_LIST_RESPONSE),
    safe(fetchTopRatedMovies(), EMPTY_LIST_RESPONSE),
    safe(fetchTopRatedTv(), EMPTY_LIST_RESPONSE),
    safe(fetchMovieGenres(), []),
    safe(getGlobalMostWatchedCandidates(), []),
  ]);

  const latestWatchedDisplay = latestWatched
    ? await loadDetails(latestWatched.media_type, Number(latestWatched.tmdb_id))
    : null;

  const heroSource = [
    ...withMediaType(trendingMovies.results ?? [], 'movie'),
    ...withMediaType(trendingTv.results ?? [], 'tv'),
  ]
    .filter((item) => item.backdrop_path)
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));

  const seenHero = new Set<string>();
  const uniqueHeroSource = heroSource.filter((item) => {
    const key = `${item.media_type}:${item.id}`;
    if (seenHero.has(key)) return false;
    seenHero.add(key);
    return true;
  });

  const heroMoviesBase = takeFirst(uniqueHeroSource, 12);

  const [heroMovies, becauseYouWatched, forYou, watchlistItems] =
    await Promise.all([
      withTrailerKeys(heroMoviesBase, 12),
      latestWatched
        ? getBecauseYouWatchedTight(latestWatched, loadDetails)
        : Promise.resolve([] as HomeMediaItem[]),
      getForYouPersonalized(
        user.id,
        trendingMovies,
        trendingTv,
        topRatedMovies,
        topRatedTv,
        loadDetails
      ),
      getWatchlistItems(watchlistRows as WatchlistRow[], loadDetails),
    ]);

  const top10Today = mixAndLimit(
    10,
    withMediaType(topRatedMovies.results ?? [], 'movie'),
    withMediaType(topRatedTv.results ?? [], 'tv')
  );

  const trendingToday =
    (trendingAll.results?.length ?? 0) > 0
      ? ((trendingAll.results ?? []).slice(0, 10) as HomeMediaItem[])
      : mixAndLimit(
          10,
          withMediaType(trendingMovies.results ?? [], 'movie'),
          withMediaType(trendingTv.results ?? [], 'tv')
        );

  const watchlistKeySet = new Set(
    (watchlistRows as WatchlistRow[]).map(
      (row) => `${row.media_type}:${row.tmdb_id}`
    )
  );

  return (
    <main className="page-shell bg-black text-[#f5f5f7]">
      <RatingNotice />
      {heroMovies.length > 0 ? (
        <HeroBanner
          movies={heroMovies}
          watchlistKeys={[...watchlistKeySet]}
          navbar={
            <Navbar
              displayName={user.displayName}
              avatarUrl={user.avatarUrl}
              createdAt={user.createdAt}
            />
          }
        />
      ) : (
        <Navbar
          displayName={user.displayName}
          avatarUrl={user.avatarUrl}
          createdAt={user.createdAt}
        />
      )}

      <div style={{ padding: '0 18px 40px' }}>
        {continueWatching.length > 0 && (
          <SectionRow
            title={
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: '8px',
                  flexWrap: 'wrap',
                }}
              >
                <span>Continue Watching</span>
                <span
                  style={{
                    fontFamily:
                      "-apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif",
                    fontSize: '0.8rem',
                    fontWeight: 500,
                    color: '#86868b',
                    letterSpacing: '0.01em',
                    textTransform: 'none',
                  }}
                >
                  (Removal available on desktop)
                </span>
              </div>
            }
            href="/profile/history"
            items={continueWatching}
            showRank={false}
            continueWatchingMode
          />
        )}

        {watchlistItems.length > 0 && (
          <SectionRow
            title="My Watchlist"
            href="/watchlist"
            items={watchlistItems}
            watchlistMode
            showRank={false}
          />
        )}

        {top10Today.length > 0 && (
          <SectionRow
            title="Top 10 Today"
            href="/browse?sort=top-rated"
            items={top10Today}
          />
        )}

        {forYou.length > 0 && (
          <SectionRow
            title="For You"
            href="/browse?filter=for-you"
            items={forYou}
          />
        )}

        {becauseYouWatched.length > 0 && latestWatchedDisplay && (
          <SectionRow
            title={
              <span>
                Because You Watched{' '}
                <span className="font-serif italic font-medium tracking-wide text-red-300 drop-shadow-[0_0_12px_rgba(252,165,165,0.35)]">
                  “{getTitle(latestWatchedDisplay)}”
                </span>
              </span>
            }
            href="/browse?filter=because-you-watched"
            items={becauseYouWatched}
          />
        )}

        {trendingToday.length > 0 && (
          <SectionRow
            title="Trending Today"
            href="/trending"
            items={trendingToday}
          />
        )}

        {genres.length > 0 && (
          <GenreSectionRow
            title="Browse by Genre"
            href="/browse"
            genres={genres}
          />
        )}

        <CountrySectionRow
          title="Browse by Country"
          countries={POPULAR_COUNTRIES}
        />
      </div>
    </main>
  );
}