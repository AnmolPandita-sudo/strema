import { NextRequest, NextResponse } from 'next/server';
import { searchMovies, searchTv, type TmdbMovie } from '@/lib/tmdb';

type SearchMediaType = 'movie' | 'tv';
type SearchResultItem = TmdbMovie & {
  media_type: SearchMediaType;
  name?: string;
  first_air_date?: string;
  popularity?: number;
  vote_count?: number;
};

function getItemTitle(item: SearchResultItem) {
  return (item.title || item.name || '').trim().toLowerCase();
}

function scoreResult(item: SearchResultItem, query: string, mediaType: SearchMediaType) {
  const q = query.trim().toLowerCase();
  const title = getItemTitle(item);

  let score = (item.popularity ?? 0) + Math.log10((item.vote_count ?? 0) + 1) * 18;

  if (title === q) score += 250;
  else if (title.startsWith(q)) score += 120;
  else if (title.includes(q)) score += 55;

  // Slight boost for items with posters so broken/blank cards don't crowd top slots
  if (item.poster_path) score += 20;
  if (mediaType === 'tv' && (item.vote_count ?? 0) > 200) score += 10;

  return score;
}

function dedupeAndRank(items: SearchResultItem[], query: string) {
  const seen = new Set<string>();
  const deduped: SearchResultItem[] = [];

  for (const item of items) {
    const key = `${item.media_type}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  return deduped.sort(
    (a, b) =>
      scoreResult(b, query, b.media_type) - scoreResult(a, query, a.media_type)
  );
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const query = (searchParams.get('q') ?? '').trim();
  const rawType = (searchParams.get('type') ?? 'all').toLowerCase();
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);

  if (!query) {
    return NextResponse.json({
      results: [],
      total_pages: 0,
      total_results: 0,
      page: 1,
    });
  }

  try {
    if (rawType === 'movie') {
      const data = await searchMovies(query, page);
      const results = dedupeAndRank(
        (data.results ?? []).map((item) => ({
          ...item,
          media_type: 'movie' as const,
        })),
        query
      );

      return NextResponse.json({
        ...data,
        results,
      });
    }

    if (rawType === 'tv') {
      const data = await searchTv(query, page);
      const results = dedupeAndRank(
        (data.results ?? []).map((item) => ({
          ...(item as unknown as TmdbMovie),
          media_type: 'tv' as const,
        })),
        query
      );

      return NextResponse.json({
        ...data,
        results,
      });
    }

    // Default 'all' / 'multi': blend both TV and Movie results so flagship shows aren't missed
    const [tvData, movieData] = await Promise.all([
      searchTv(query, page),
      searchMovies(query, page),
    ]);

    const combined: SearchResultItem[] = [
      ...(tvData.results ?? []).map((item) => ({
        ...(item as unknown as TmdbMovie),
        media_type: 'tv' as const,
      })),
      ...(movieData.results ?? []).map((item) => ({
        ...item,
        media_type: 'movie' as const,
      })),
    ];

    const results = dedupeAndRank(combined, query);

    return NextResponse.json({
      page,
      results,
      total_pages: Math.max(tvData.total_pages ?? 0, movieData.total_pages ?? 0),
      total_results: (tvData.total_results ?? 0) + (movieData.total_results ?? 0),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Search failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}