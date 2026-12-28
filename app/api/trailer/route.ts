import { NextRequest, NextResponse } from 'next/server';
import { fetchMovieTrailer, fetchTvTrailer } from '@/lib/tmdb';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const type = searchParams.get('type') === 'tv' ? 'tv' : 'movie';
  const id = Number(searchParams.get('id'));

  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ key: null }, { status: 400 });
  }

  try {
    const trailer =
      type === 'tv' ? await fetchTvTrailer(id) : await fetchMovieTrailer(id);

    return NextResponse.json(
      { key: trailer?.key ?? null },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
        },
      }
    );
  } catch {
    return NextResponse.json({ key: null }, { status: 200 });
  }
}