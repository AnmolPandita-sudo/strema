import { NextRequest, NextResponse } from 'next/server';
import { fetchDiscoverMovies, fetchDiscoverTv } from '@/lib/tmdb';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const type = searchParams.get('type') === 'tv' ? 'tv' : 'movie';
  const genre = searchParams.get('genre');
  const rawCountry = searchParams.get('country');
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const parsedGenre = genre ? Number(genre) : undefined;
  const genreId =
    typeof parsedGenre === 'number' && Number.isFinite(parsedGenre)
      ? parsedGenre
      : undefined;
  const countryCode = rawCountry?.trim() ? rawCountry.trim().toUpperCase() : undefined;

  try {
    const data =
      type === 'tv'
        ? await fetchDiscoverTv(genreId, page, countryCode)
        : await fetchDiscoverMovies(genreId, page, countryCode);

    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load discover results';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}