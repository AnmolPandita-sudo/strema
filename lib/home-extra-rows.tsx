import { headers } from 'next/headers';
import { fetchTmdbDiscover, fetchTvDetails } from '@/lib/tmdb';
import type { HomeMediaItem } from '@/lib/home-feed';

const COUNTRY_NAMES: Record<string, string> = {
  IN: 'India',
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  DE: 'Germany',
  FR: 'France',
  ES: 'Spain',
  JP: 'Japan',
  KR: 'South Korea',
};

function withMediaType<T extends { id: number }>(
  items: T[] = [],
  mediaType: 'movie' | 'tv'
): (T & { media_type: 'movie' | 'tv' })[] {
  return items.map((item) => ({ ...item, media_type: mediaType }));
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function safe<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch {
    return fallback;
  }
}

export async function getUserCountry() {
  const h = await headers();
  const iso = (
    h.get('x-vercel-ip-country') ||
    h.get('cf-ipcountry') ||
    'IN'
  )
    .trim()
    .toUpperCase();

  return {
    iso,
    name: COUNTRY_NAMES[iso] || iso,
  };
}

async function filterWithUpcomingSeasonDate(
  items: HomeMediaItem[],
  limit = 10
): Promise<HomeMediaItem[]> {
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const checked = await Promise.all(
    items.map(async (item) => {
      const details = await safe(fetchTvDetails(item.id), null);
      const nextAirDate = details?.next_episode_to_air?.air_date;
      if (!nextAirDate || nextAirDate < today) return null;
      return { ...item, next_air_date: nextAirDate };
    })
  );

  return checked
    .filter((item): item is HomeMediaItem & { next_air_date: string } => item !== null)
    .sort((a, b) => a.next_air_date.localeCompare(b.next_air_date))
    .slice(0, limit);
}

export async function loadExtraHomeRows() {
  const userCountry = await getUserCountry();
  const today = new Date().toISOString().slice(0, 10);

  const [
    topInCountryRaw,
    mostRewatchedP1,
    mostRewatchedP2,
    criticallyAcclaimedRaw,
    usBlendRaw,
    genzP1,
    genzP2,
    upcomingRaw,
    booksRaw,
    hindiCrimeRaw,
    suspensefulRaw,
    chillyMoviesRaw,
    chillyTvRaw,
  ] = await Promise.all([
    // 1. Top 10 shows in user's country
    safe(
      fetchTmdbDiscover('tv', {
        with_origin_country: userCountry.iso,
        sort_by: 'popularity.desc',
        'vote_count.gte': 20,
      }),
      { results: [] }
    ),
    // 2. Most rewatched (evergreen high vote_count + popularity across pages 1–2 ≈ 40 shows)
    safe(
      fetchTmdbDiscover('tv', {
        sort_by: 'vote_count.desc',
        'vote_count.gte': 2500,
        'vote_average.gte': 7.5,
        with_genres: '35|18', // Comedy | Drama
        page: 1,
      }),
      { results: [] }
    ),
    safe(
      fetchTmdbDiscover('tv', {
        sort_by: 'vote_count.desc',
        'vote_count.gte': 2500,
        'vote_average.gte': 7.5,
        with_genres: '35|18',
        page: 2,
      }),
      { results: [] }
    ),
    // 3. Critically acclaimed TV
    safe(
      fetchTmdbDiscover('tv', {
        'vote_average.gte': 8.2,
        'vote_count.gte': 250,
        sort_by: 'vote_average.desc',
      }),
      { results: [] }
    ),
    // 4. US TV blend (Drama | Mystery | Crime)
    safe(
      fetchTmdbDiscover('tv', {
        with_origin_country: 'US',
        with_genres: '18|9648|80',
        sort_by: 'popularity.desc',
        'vote_count.gte': 100,
      }),
      { results: [] }
    ),
    // 5. Gen Z rewatch favorites (2015+ high-engagement Comedy/Drama/Sci-Fi & Fantasy)
    safe(
      fetchTmdbDiscover('tv', {
        'first_air_date.gte': '2015-01-01',
        with_genres: '35|18|10765',
        sort_by: 'vote_count.desc',
        'vote_count.gte': 800,
        page: 1,
      }),
      { results: [] }
    ),
    safe(
      fetchTmdbDiscover('tv', {
        'first_air_date.gte': '2015-01-01',
        with_genres: '35|18|10765',
        sort_by: 'vote_count.desc',
        'vote_count.gte': 800,
        page: 2,
      }),
      { results: [] }
    ),
    // 6. Catch up before the new season (only shows with upcoming air dates)
    safe(
      fetchTmdbDiscover('tv', {
        with_origin_country: 'US|IN',
        with_status: '0',
        'air_date.gte': today,
        sort_by: 'popularity.desc',
        'vote_count.gte': 10,
      }),
      { results: [] }
    ),
    // 7. TV Dramas based on books (keyword 818 = based on novel or book)
    safe(
      fetchTmdbDiscover('tv', {
        with_genres: '18',
        with_keywords: '818',
        sort_by: 'popularity.desc',
        'vote_count.gte': 80,
      }),
      { results: [] }
    ),
    // 8. Hindi-language crime movies
    safe(
      fetchTmdbDiscover('movie', {
        with_original_language: 'hi',
        with_genres: '80|53',
        sort_by: 'popularity.desc',
        'vote_count.gte': 10,
      }),
      { results: [] }
    ),
    // 9. Suspenseful TV shows
    safe(
      fetchTmdbDiscover('tv', {
        with_genres: '9648|80',
        sort_by: 'popularity.desc',
        'vote_count.gte': 200,
      }),
      { results: [] }
    ),
    // 10. Chilly Thrillers (Movies & TV)
    safe(
      fetchTmdbDiscover('movie', {
        with_genres: '53|9648',
        sort_by: 'popularity.desc',
        'vote_count.gte': 300,
      }),
      { results: [] }
    ),
    safe(
      fetchTmdbDiscover('tv', {
        with_genres: '9648|80',
        with_keywords: '10183|10714|207317',
        sort_by: 'popularity.desc',
        'vote_count.gte': 80,
      }),
      { results: [] }
    ),
  ]);

  const dedupe = (items: HomeMediaItem[]) => {
    const seen = new Set<number>();
    return items.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  };

  const mostRewatchedPool = dedupe(
    withMediaType(
      [...(mostRewatchedP1.results ?? []), ...(mostRewatchedP2.results ?? [])],
      'tv'
    ) as HomeMediaItem[]
  );

  const genzPool = dedupe(
    withMediaType(
      [...(genzP1.results ?? []), ...(genzP2.results ?? [])],
      'tv'
    ) as HomeMediaItem[]
  );

  const upcomingPool = dedupe(
      withMediaType(upcomingRaw.results ?? [], 'tv') as HomeMediaItem[]
    );

  const upcomingSeasons = await filterWithUpcomingSeasonDate(
    shuffle(upcomingPool),
    10
  );

  return {
    userCountry,
    topInCountry: withMediaType(topInCountryRaw.results ?? [], 'tv').slice(
      0,
      10
    ) as HomeMediaItem[],
    mostRewatched: shuffle(mostRewatchedPool).slice(0, 10),
    criticallyAcclaimedTv: shuffle(
      withMediaType(criticallyAcclaimedRaw.results ?? [], 'tv')
    ).slice(0, 10) as HomeMediaItem[],
    usTvBlend: shuffle(
      withMediaType(usBlendRaw.results ?? [], 'tv')
    ).slice(0, 10) as HomeMediaItem[],
    genzRewatch: shuffle(genzPool).slice(0, 10),
    upcomingSeasons,
    tvBasedOnBooks: shuffle(
      withMediaType(booksRaw.results ?? [], 'tv')
    ).slice(0, 10) as HomeMediaItem[],
    hindiCrimeMovies: shuffle(
      withMediaType(hindiCrimeRaw.results ?? [], 'movie')
    ).slice(0, 10) as HomeMediaItem[],
    suspensefulTv: shuffle(
      withMediaType(suspensefulRaw.results ?? [], 'tv')
    ).slice(0, 10) as HomeMediaItem[],
    chillyMovies: shuffle(
      withMediaType(chillyMoviesRaw.results ?? [], 'movie')
    ).slice(0, 10) as HomeMediaItem[],
    chillyTv: shuffle(
      withMediaType(
        (chillyTvRaw.results?.length ?? 0) >= 6
          ? chillyTvRaw.results
          : suspensefulRaw.results ?? [],
        'tv'
      )
    ).slice(0, 10) as HomeMediaItem[],
  };
}