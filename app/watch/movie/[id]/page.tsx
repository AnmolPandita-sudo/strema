import '../../../globals.css';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import {
  fetchMovieDetailsFull,
  getReleaseDate,
  getTitle,
} from '@/lib/tmdb';
import { WatchPlayer } from '@/components/watch-player';
import { SubtitleConverterPanel } from '@/components/subtitle-converter-panel';

export const dynamic = 'force-dynamic';

type Provider = 'vidsrc' | 'vidfast';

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

export default async function WatchMoviePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ provider?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const movieId = Number(id);

  if (!Number.isInteger(movieId) || movieId <= 0) notFound();

  const supabase = await getSupabaseServer();
  const [movie, { data: { user } }] = await Promise.all([
    fetchMovieDetailsFull(movieId).catch(() => null),
    supabase.auth.getUser(),
  ]);

  if (!movie) notFound();

  let savedProgress: { provider_key?: string | null; progress_seconds?: number | null } | null = null;
  let preferences: { preferred_provider?: string | null } | null = null;

  if (user) {
    const [{ data: prog }, { data: pref }] = await Promise.all([
      supabase
        .from('continue_watching')
        .select('provider_key, progress_seconds')
        .eq('user_id', user.id)
        .eq('media_type', 'movie')
        .eq('tmdb_id', movie.id)
        .maybeSingle(),
      supabase
        .from('playback_preferences')
        .select('preferred_provider')
        .eq('user_id', user.id)
        .maybeSingle(),
    ]);
    savedProgress = prog ?? null;
    preferences = pref ?? null;
  }

  const rawProvider =
    query.provider ??
    savedProgress?.provider_key ??
    preferences?.preferred_provider ??
    'vidsrc';

  const initialProvider: Provider =
    rawProvider === 'vidfast' ? 'vidfast' : 'vidsrc';
  const initialProgressSeconds = Number(savedProgress?.progress_seconds ?? 0);

  return (
    <main className="min-h-screen bg-black text-white">
      <section className="mx-auto max-w-7xl px-6 py-8 md:px-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href={`/movie/${movie.id}`}
              className="mb-3 inline-flex items-center gap-2 text-sm text-gray-400 transition hover:text-white"
            >
              ← Back to details
            </Link>

            <h1 className="text-3xl font-black tracking-tight md:text-5xl">
              {getTitle(movie)}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-400 md:text-base">
              {movie.vote_average ? (
                <span className="font-semibold text-red-500">
                  ★ {movie.vote_average.toFixed(1)}
                </span>
              ) : null}
              <span>{getReleaseDate(movie) ?? 'Release unavailable'}</span>
              {movie.runtime ? <span>· {movie.runtime} min</span> : null}
            </div>
          </div>
        </div>

        <WatchPlayer
          tmdbId={movie.id}
          mediaType="movie"
          title={getTitle(movie)}
          initialProvider={initialProvider}
          initialProgressSeconds={initialProgressSeconds}
        />

        <SubtitleConverterPanel title={getTitle(movie)} />
      </section>
    </main>
  );
}