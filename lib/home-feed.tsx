import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getUserWatchlist } from '@/lib/watchlist';
import { getForYouRecommendations } from '@/lib/for-you-recommendations';
import {
  fetchTrendingAll,
  fetchTrendingMovies,
  fetchTrendingTv,
  fetchTopRatedMovies,
  fetchTopRatedTv,
  fetchMovieRecommendations,
  fetchTvRecommendations,
  fetchMovieGenres,
  fetchMovieDetails,
  fetchTvDetails,
  fetchMovieTrailer,
  fetchTvTrailer,
  TmdbGenre,
} from '@/lib/tmdb';

export type HomeMediaItem = {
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

export type WatchHistoryRow = {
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

const EMPTY_LIST_RESPONSE = {
  page: 1,
  results: [] as HomeMediaItem[],
  total_pages: 1,
  total_results: 0,
};

function withMediaType<T extends { id: number }>(
  items: T[] = [],
  mediaType: 'movie' | 'tv'
): (T & { media_type: 'movie' | 'tv' })[] {
  return items.map((item) => ({ ...item, media_type: mediaType }));
}

function mixAndLimit(limit: number, ...groups: HomeMediaItem[][]) {
  return groups.flat().slice(0, limit);
}

async function safe<T>(
  promise: PromiseLike<T>,
  fallback: T
): Promise<T> {
  try {
    return await Promise.resolve(promise);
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
  prefetchLimit = 5
): Promise<HomeMediaItem[]> {
  return mapWithConcurrency(items, 4, async (item, ) => {
    const idx = items.indexOf(item);
    if (idx >= prefetchLimit) {
      return { ...item, trailerKey: null };
    }
    try {
      const trailer =
        item.media_type === 'tv'
          ? await fetchTvTrailer(item.id)
          : await fetchMovieTrailer(item.id);
      return { ...item, trailerKey: trailer?.key ?? null };
    } catch {
      return { ...item, trailerKey: null };
    }
  });
}

export async function getSupabaseServer() {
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

export async function getSessionUser(
  supabase: Awaited<ReturnType<typeof getSupabaseServer>>
) {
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
  supabase: Awaited<ReturnType<typeof getSupabaseServer>>,
  userId: string,
  completedRows: WatchHistoryCompletionRow[],
  loadDetails: ReturnType<typeof createMediaDetailsLoader>
): Promise<HomeMediaItem[]> {
  const { data } = await supabase
    .from('continue_watching')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(30);

  const completedMovies = new Set<number>();
  const completedEpisodes = new Set<string>();

  for (const h of completedRows) {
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
    const key = `${row.media_type}:${row.tmdb_id}`;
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

async function getBecauseYouWatchedTight(
  latestWatched: WatchHistoryRow | null,
  loadDetails: ReturnType<typeof createMediaDetailsLoader>
): Promise<HomeMediaItem[]> {
  if (!latestWatched?.tmdb_id || !latestWatched.media_type) return [];

  const latestDetails = await loadDetails(
    latestWatched.media_type,
    Number(latestWatched.tmdb_id)
  );
  if (!latestDetails) return [];

  const latestGenres: number[] = latestDetails.genres?.map((g) => g.id) ?? [];

  let recommendations: HomeMediaItem[] = [];
  try {
    const recs =
      latestWatched.media_type === 'movie'
        ? await fetchMovieRecommendations(Number(latestWatched.tmdb_id))
        : await fetchTvRecommendations(Number(latestWatched.tmdb_id));
    recommendations = withMediaType(
      (recs.results ?? []) as HomeMediaItem[],
      latestWatched.media_type
    );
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
    if (!finalMap.has(key)) finalMap.set(key, item);
  }

  return [...finalMap.values()].slice(0, 10);
}

export async function loadHomeFeed(
  supabase: Awaited<ReturnType<typeof getSupabaseServer>>,
  userId: string
) {
  const loadDetails = createMediaDetailsLoader();

  const [
    watchlistRows,
    watchHistory,
    trendingAll,
    trendingMovies,
    trendingTv,
    topRatedMovies,
    topRatedTv,
    genres,
  ] = await Promise.all([
    safe(getUserWatchlist(), [] as WatchlistRow[]),
    safe(
      supabase
        .from('watch_history')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(100)
        .then((res) => (res.data ?? []) as WatchHistoryRow[]),
      [] as WatchHistoryRow[]
    ),
    safe(fetchTrendingAll('week'), EMPTY_LIST_RESPONSE),
    safe(fetchTrendingMovies('week'), EMPTY_LIST_RESPONSE),
    safe(fetchTrendingTv('week'), EMPTY_LIST_RESPONSE),
    safe(fetchTopRatedMovies(), EMPTY_LIST_RESPONSE),
    safe(fetchTopRatedTv(), EMPTY_LIST_RESPONSE),
    safe(fetchMovieGenres(), [] as TmdbGenre[]),
  ]);

  const latestWatched = watchHistory[0] ?? null;
  const completedRows = watchHistory.filter(
    (h) => h.status === 'completed' || (h.progress_percent ?? 0) >= 95
  );

  const heroSource = [
    ...withMediaType(trendingMovies.results ?? [], 'movie'),
    ...withMediaType(trendingTv.results ?? [], 'tv'),
  ]
    .filter((item) => item.backdrop_path)
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));

  const seenHero = new Set<string>();
  const heroMoviesBase = heroSource
    .filter((item) => {
      const key = `${item.media_type}:${item.id}`;
      if (seenHero.has(key)) return false;
      seenHero.add(key);
      return true;
    })
    .slice(0, 12);

  const [
    continueWatching,
    latestWatchedDisplay,
    heroMovies,
    becauseYouWatched,
    forYou,
    watchlistItems,
  ] = await Promise.all([
    safe(
      getContinueWatching(supabase, userId, completedRows, loadDetails),
      [] as HomeMediaItem[]
    ),
    latestWatched
      ? loadDetails(latestWatched.media_type, Number(latestWatched.tmdb_id))
      : Promise.resolve(null),
    withTrailerKeys(heroMoviesBase, 5),
    latestWatched
      ? getBecauseYouWatchedTight(latestWatched, loadDetails)
      : Promise.resolve([] as HomeMediaItem[]),
    getForYouRecommendations({
      supabase,
      userId,
      history: watchHistory,
      trendingMovies,
      trendingTv,
      topRatedMovies,
      topRatedTv,
      loadDetails,
    }),
    mapWithConcurrency(watchlistRows as WatchlistRow[], 4, (row) =>
      loadDetails(row.media_type, Number(row.tmdb_id))
    ).then((items) =>
      items.filter((item): item is HomeMediaItem => item !== null)
    ),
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

  const watchlistKeys = (watchlistRows as WatchlistRow[]).map(
    (row) => `${row.media_type}:${row.tmdb_id}`
  );

  return {
    heroMovies,
    continueWatching,
    watchlistItems,
    watchlistKeys,
    top10Today,
    forYou,
    becauseYouWatched,
    latestWatchedDisplay,
    trendingToday,
    genres,
  };
}