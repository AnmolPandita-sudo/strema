import {
  fetchMovieRecommendations,
  fetchTvRecommendations,
  TmdbListResponse,
  TmdbMovie,
} from '@/lib/tmdb';

export type ForYouHistoryRow = {
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  title?: string | null;
  progress_percent?: number | null;
  status?: string | null;
  updated_at: string;
};

export type ForYouMediaItem = TmdbMovie & {
  media_type: 'movie' | 'tv';
  genre_ids?: number[];
  genres?: { id: number; name: string }[];
};

export type MediaDetailsLoader = (
  mediaType: 'movie' | 'tv',
  tmdbId: number
) => Promise<ForYouMediaItem | null>;

const REFRESH_INTERVAL_MS = 84 * 60 * 60 * 1000; // 3.5 days (twice a week)
const POOL_SIZE = 30;
const DISPLAY_SIZE = 10;

function getConfiguredModel() {
  return (process.env.FOR_YOU_MODEL || 'gemini-3.5-flash-lite').trim();
}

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

function buildFallbackForYou(
  trendingMovies: TmdbListResponse<TmdbMovie>,
  trendingTv: TmdbListResponse<TmdbMovie>,
  topRatedMovies: TmdbListResponse<TmdbMovie>,
  topRatedTv: TmdbListResponse<TmdbMovie>,
  watchedKeys: Set<string>
): ForYouMediaItem[] {
  const combined: ForYouMediaItem[] = [
    ...withMediaType(trendingMovies.results ?? [], 'movie'),
    ...withMediaType(trendingTv.results ?? [], 'tv'),
    ...withMediaType(topRatedMovies.results ?? [], 'movie'),
    ...withMediaType(topRatedTv.results ?? [], 'tv'),
  ];

  const seen = new Set<string>();
  const unwatched: ForYouMediaItem[] = [];
  const all: ForYouMediaItem[] = [];

  for (const item of combined) {
    const key = `${item.media_type}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    all.push(item);
    if (!watchedKeys.has(key)) unwatched.push(item);
  }

  return (unwatched.length >= DISPLAY_SIZE ? unwatched : all).slice(0, DISPLAY_SIZE);
}

function extractRankedKeys(raw: string): string[] {
  const cleaned = raw
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string');
    }
    if (parsed && Array.isArray(parsed.rankedKeys)) {
      return parsed.rankedKeys.filter((x: unknown): x is string => typeof x === 'string');
    }
  } catch {
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (match) {
      try {
        const arr = JSON.parse(match[0]);
        if (Array.isArray(arr)) {
          return arr.filter((x): x is string => typeof x === 'string');
        }
      } catch {
        return [];
      }
    }
  }

  return [];
}

async function rankPoolWithAi(params: {
  model: string;
  watchedSummary: Array<{
    mediaType: 'movie' | 'tv';
    title: string;
    genres: string[];
    completion: number;
  }>;
  candidates: ForYouMediaItem[];
}): Promise<string[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return [];

  const isGemma = params.model.toLowerCase().includes('gemma');

  const compactCandidates = params.candidates.slice(0, 90).map((c) => ({
    key: `${c.media_type}:${c.id}`,
    title: c.title ?? c.name ?? 'Untitled',
    type: c.media_type,
    rating: Number((c.vote_average ?? 0).toFixed(1)),
    genres: c.genres?.map((g) => g.name) ?? c.genre_ids ?? [],
  }));

  const prompt = [
    'You are a movie and TV recommendation engine.',
    `Pick up to ${POOL_SIZE} diverse candidate keys from the Candidates list that best match the user's watch history taste.`,
    'Do not include any title already in Watch history.',
    'Return ONLY a valid JSON object: {"rankedKeys":["movie:123","tv:456"]}. No markdown, no explanation.',
    `Watch history: ${JSON.stringify(params.watchedSummary.slice(0, 25))}`,
    `Candidates: ${JSON.stringify(compactCandidates)}`,
  ].join('\n');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        params.model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 1024,
            ...(!isGemma ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      }
    );

    if (!res.ok) return [];
    const json = await res.json();
    const rawText: string = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return rawText ? extractRankedKeys(rawText) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export async function getForYouRecommendations(params: {
  supabase: any;
  userId: string;
  history: ForYouHistoryRow[];
  trendingMovies: TmdbListResponse<TmdbMovie>;
  trendingTv: TmdbListResponse<TmdbMovie>;
  topRatedMovies: TmdbListResponse<TmdbMovie>;
  topRatedTv: TmdbListResponse<TmdbMovie>;
  loadDetails: MediaDetailsLoader;
}): Promise<ForYouMediaItem[]> {
  const {
    supabase,
    userId,
    history,
    trendingMovies,
    trendingTv,
    topRatedMovies,
    topRatedTv,
    loadDetails,
  } = params;

  const watchedKeys = new Set(
    history.map((row) => `${row.media_type}:${Number(row.tmdb_id)}`)
  );

  // 0 watch history → keep current fallback
  if (!history.length) {
    return buildFallbackForYou(
      trendingMovies,
      trendingTv,
      topRatedMovies,
      topRatedTv,
      watchedKeys
    );
  }

  const uniqueHistory: ForYouHistoryRow[] = [];
  const seenHistory = new Set<string>();
  for (const row of history) {
    const key = `${row.media_type}:${Number(row.tmdb_id)}`;
    if (seenHistory.has(key)) continue;
    seenHistory.add(key);
    uniqueHistory.push(row);
  }

  const signature = uniqueHistory
    .slice(0, 20)
    .map((r) => `${r.media_type}:${r.tmdb_id}:${r.status ?? ''}`)
    .join('|');

  const model = getConfiguredModel();

  // Read cached 30-title pool from Supabase
  const { data: cachedRow } = await supabase
    .from('user_for_you_cache')
    .select('items, history_signature, generated_at')
    .eq('user_id', userId)
    .maybeSingle();

  const cachedItems = Array.isArray(cachedRow?.items)
    ? (cachedRow.items as ForYouMediaItem[])
    : [];
  const generatedMs = cachedRow?.generated_at
    ? new Date(cachedRow.generated_at).getTime()
    : 0;
  const ageMs = Date.now() - generatedMs;

  const isFresh = cachedItems.length > 0 && ageMs < REFRESH_INTERVAL_MS;
  const unchanged =
    cachedItems.length > 0 && cachedRow?.history_signature === signature;

  // Serve & reshuffle cached pool if fresh OR watch history hasn't changed
    const minCooldownMs = 12 * 60 * 60 * 1000;
    const canRefreshOnNewWatch = !unchanged && ageMs >= minCooldownMs;

    if ((isFresh && !canRefreshOnNewWatch) || unchanged) {
    const filtered = cachedItems.filter(
      (item) => !watchedKeys.has(`${item.media_type}:${item.id}`)
    );
    if (filtered.length >= DISPLAY_SIZE) {
      return shuffle(filtered).slice(0, DISPLAY_SIZE);
    }
  }

  // Build seed details & genre weights for fallback/tie-breaking
  const seedRows = uniqueHistory.slice(0, 10);
  const detailedSeeds = await Promise.all(
    seedRows.map(async (row) => {
      const details = await loadDetails(row.media_type, Number(row.tmdb_id));
      return details ? { row, details } : null;
    })
  );
  const validSeeds = detailedSeeds.filter(
    (x): x is { row: ForYouHistoryRow; details: ForYouMediaItem } => x !== null
  );

  const genreWeights = new Map<number, number>();
  const nowMs = Date.now();
  for (const { row, details } of validSeeds) {
    const daysAgo = Math.max(0, (nowMs - new Date(row.updated_at).getTime()) / 86_400_000);
    const recency = Math.max(0.3, 1 - daysAgo / 90);
    const completion =
      row.status === 'completed'
        ? 1
        : Math.max(0.25, Number(row.progress_percent ?? 50) / 100);
    for (const g of details.genres ?? []) {
      genreWeights.set(g.id, (genreWeights.get(g.id) ?? 0) + recency * completion);
    }
  }
  const topGenreIds = new Set(
    [...genreWeights.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id]) => id)
  );

  // Expand candidate pool from TMDB recommendations on 3 latest watched titles
  const recLists = await Promise.all(
    uniqueHistory.slice(0, 3).map(async (row) => {
      try {
        const res =
          row.media_type === 'tv'
            ? await fetchTvRecommendations(Number(row.tmdb_id))
            : await fetchMovieRecommendations(Number(row.tmdb_id));
        return withMediaType((res.results ?? []) as ForYouMediaItem[], row.media_type);
      } catch {
        return [];
      }
    })
  );

  const candidateMap = new Map<string, ForYouMediaItem>();
  const addCandidates = (list: ForYouMediaItem[]) => {
    for (const item of list) {
      const key = `${item.media_type}:${item.id}`;
      if (!watchedKeys.has(key) && !candidateMap.has(key)) {
        candidateMap.set(key, item);
      }
    }
  };

  addCandidates(recLists.flat());
  addCandidates(withMediaType((trendingMovies.results ?? []) as ForYouMediaItem[], 'movie'));
  addCandidates(withMediaType((trendingTv.results ?? []) as ForYouMediaItem[], 'tv'));
  addCandidates(withMediaType((topRatedMovies.results ?? []) as ForYouMediaItem[], 'movie'));
  addCandidates(withMediaType((topRatedTv.results ?? []) as ForYouMediaItem[], 'tv'));

  const candidates = [...candidateMap.values()];
  const watchedSummary = validSeeds.map(({ row, details }) => ({
    mediaType: row.media_type,
    title: details.title ?? details.name ?? row.title ?? 'Untitled',
    genres: (details.genres ?? []).map((g) => g.name),
    completion:
      row.status === 'completed'
        ? 100
        : Math.round(Number(row.progress_percent ?? 0)),
  }));

  const rankedKeys = await rankPoolWithAi({ model, watchedSummary, candidates });
  const rankIndexMap = new Map<string, number>();
  rankedKeys.forEach((key, idx) => {
    if (!rankIndexMap.has(key)) rankIndexMap.set(key, idx);
  });

  const pool = candidates
    .map((item) => {
      const key = `${item.media_type}:${item.id}`;
      const genres = item.genre_ids ?? item.genres?.map((g) => g.id) ?? [];
      const overlap = genres.filter((g) => topGenreIds.has(g)).length;
      const aiIdx = rankIndexMap.get(key);
      const aiScore = aiIdx !== undefined ? (POOL_SIZE - aiIdx) * 3 : 0;

      const score =
        aiScore +
        overlap * 2 +
        (item.vote_average ?? 0) * 0.5 +
        Math.min(8, (item.popularity ?? 0) / 35);

      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, POOL_SIZE)
    .map((x) => x.item);

  if (pool.length > 0) {
    await supabase.from('user_for_you_cache').upsert(
      {
        user_id: userId,
        items: pool,
        history_signature: signature,
        model_used: rankedKeys.length > 0 ? model : 'tmdb-fallback',
        generated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
  }

  return shuffle(pool).slice(0, DISPLAY_SIZE);
}