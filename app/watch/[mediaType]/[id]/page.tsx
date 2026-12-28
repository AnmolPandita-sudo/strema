import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { Navbar } from '@/components/navbar';
import { WatchPlayer } from '@/components/watch-player';
import { AmbientBackdrop } from '@/components/ambient-backdrop';
import {
  fetchMovieDetails,
  fetchTvDetails,
  fetchMovieTrailer,
  fetchTvTrailer,
} from '@/lib/tmdb';

type MediaType = 'movie' | 'tv';
type Provider = 'vidsrc' | 'vidfast';

type WatchPageProps = {
  params: Promise<{
    mediaType: string;
    id: string;
  }>;
  searchParams: Promise<{
    season?: string;
    episode?: string;
    provider?: string;
    server?: string;
  }>;
};

type SessionUser = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string | null;
};

type SubtitleTrack = {
  id: string;
  name: string;
  language: string;
  url: string;
  label: string | null;
};

type SubtitleApiResponse = {
  tracks: SubtitleTrack[];
  defaultSubtitleId: string | null;
};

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

async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await getSupabaseServer();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  return {
    id: user.id,
    displayName:
      user.user_metadata?.display_name ??
      user.email?.split('@')[0] ??
      'User',
    avatarUrl: user.user_metadata?.avatar_url ?? null,
    createdAt: user.created_at ?? null,
  };
}

async function getPlaybackPreferences(userId: string) {
  const supabase = await getSupabaseServer();

  const { data } = await supabase
    .from('playback_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  return data ?? null;
}

async function getSavedProgress(
  userId: string,
  mediaType: MediaType,
  tmdbId: number,
  seasonNumber: number,
  episodeNumber: number
) {
  const supabase = await getSupabaseServer();

  let query = supabase
    .from('continue_watching')
    .select('*')
    .eq('user_id', userId)
    .eq('media_type', mediaType)
    .eq('tmdb_id', tmdbId);

  if (mediaType === 'tv') {
    query = query
      .eq('season_number', seasonNumber)
      .eq('episode_number', episodeNumber);
  }

  const { data } = await query.maybeSingle();
  return data ?? null;
}

function formatYear(date?: string) {
  if (!date) return '';
  const year = new Date(date).getFullYear();
  return Number.isNaN(year) ? '' : String(year);
}

function tmdbImage(path: string | null | undefined, size = 'w780') {
  return path ? `/tmdb-images/${size}${path}` : '/poster-placeholder.png';
}

function parsePositiveInt(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

async function getSubtitles(params: {
  mediaType: MediaType;
  tmdbId: number;
  season?: number;
  episode?: number;
  originalLanguage?: string | null;
  userLanguage?: string | null;
}): Promise<SubtitleApiResponse> {
  const query = new URLSearchParams({
    mediaType: params.mediaType,
    tmdbId: String(params.tmdbId),
    ...(params.originalLanguage ? { originalLanguage: params.originalLanguage } : {}),
    ...(params.userLanguage ? { userLanguage: params.userLanguage } : {}),
    ...(params.season ? { season: String(params.season) } : {}),
    ...(params.episode ? { episode: String(params.episode) } : {}),
  });

  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    'http://localhost:3000';

  try {
    const res = await fetch(`${baseUrl}/api/subtitles?${query.toString()}`, {
      cache: 'no-store',
    });

    if (!res.ok) {
      return { tracks: [], defaultSubtitleId: null };
    }

    return (await res.json()) as SubtitleApiResponse;
  } catch {
    return { tracks: [], defaultSubtitleId: null };
  }
}

export default async function WatchPage(props: WatchPageProps) {
  const { mediaType, id } = await props.params;
  const query = await props.searchParams;

  if (mediaType !== 'movie' && mediaType !== 'tv') {
    notFound();
  }

  const typedMediaType = mediaType as MediaType;

  const user = await getSessionUser();
  if (!user) redirect('/auth/sign-in');

  const tmdbId = Number(id);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    notFound();
  }

  const [details, trailer] = await Promise.all([
    typedMediaType === 'movie'
      ? fetchMovieDetails(tmdbId).catch(() => null)
      : fetchTvDetails(tmdbId).catch(() => null),
    typedMediaType === 'movie'
      ? fetchMovieTrailer(tmdbId).catch(() => null)
      : fetchTvTrailer(tmdbId).catch(() => null),
  ]);

  if (!details) {
    notFound();
  }

  const seasonNumber =
    typedMediaType === 'tv' ? parsePositiveInt(query.season, 1) : 0;

  const episodeNumber =
    typedMediaType === 'tv' ? parsePositiveInt(query.episode, 1) : 0;

  const currentSeason =
    typedMediaType === 'tv' &&
    'seasons' in details &&
    Array.isArray(details.seasons)
      ? details.seasons.find(
          (s: { season_number?: number; episode_count?: number }) =>
            s.season_number === seasonNumber
        )
      : null;

  const episodeCount =
    typeof currentSeason?.episode_count === 'number' &&
    currentSeason.episode_count > 0
      ? currentSeason.episode_count
      : undefined;

  const [preferences, savedProgress] = await Promise.all([
    getPlaybackPreferences(user.id),
    getSavedProgress(
      user.id,
      typedMediaType,
      tmdbId,
      seasonNumber,
      episodeNumber
    ),
  ]);

  const preferredSubtitleLanguage: string | null =
    preferences?.subtitle_language ?? null;

  const initialProvider: Provider =
    query.provider === 'vidfast' || query.provider === 'vidsrc'
      ? query.provider
      : savedProgress?.provider_key === 'vidfast'
      ? 'vidfast'
      : 'vidsrc';

  const initialProgressSeconds = Number(savedProgress?.progress_seconds ?? 0);

  const title = typedMediaType === 'movie' ? details.title : details.name;
  const releaseDate =
    typedMediaType === 'movie' ? details.release_date : details.first_air_date;

  const posterPath = details.poster_path ?? null;
  const backdropPath = details.backdrop_path ?? null;
  const originalLanguage = details.original_language ?? null;
  const detailHref = `/${typedMediaType}/${tmdbId}`;

  const subtitleData = await getSubtitles({
    mediaType: typedMediaType,
    tmdbId,
    season: typedMediaType === 'tv' ? seasonNumber : undefined,
    episode: typedMediaType === 'tv' ? episodeNumber : undefined,
    originalLanguage,
    userLanguage: preferredSubtitleLanguage,
  });

  return (
    <main className="relative min-h-dvh overflow-x-clip bg-[#04060a] text-[#f5f5f7]">
      <div className="film-grain" aria-hidden="true" />
      <AmbientBackdrop
        imageUrl={backdropPath ? tmdbImage(backdropPath, 'w780') : null}
      />

      <Navbar
        displayName={user.displayName}
        avatarUrl={user.avatarUrl}
        createdAt={user.createdAt}
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 pt-6 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.26em] text-white/55">
              <Link
                href={detailHref}
                className="transition hover:text-white"
              >
                ← Details
              </Link>
              <span className="text-white/25">/</span>
              <span className="inline-flex items-center gap-1.5 text-[#e50914]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#e50914]" />
                {typedMediaType === 'movie' ? 'Movie' : 'TV Show'}
              </span>
            </div>

            <h1 className="text-3xl font-black leading-[1.03] tracking-[-0.04em] text-white md:text-5xl">
              {title ?? 'Untitled'}
            </h1>

            <p className="num-tabular mt-2 text-sm text-white/60 md:text-base">
              {[
                formatYear(releaseDate),
                details.vote_average
                  ? `${Number(details.vote_average).toFixed(1)}/10`
                  : null,
                typedMediaType === 'tv'
                  ? `S${seasonNumber} · E${episodeNumber}`
                  : null,
                subtitleData.tracks.length
                  ? `${subtitleData.tracks.length} subtitle tracks`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>

          {trailer?.key ? (
            <a
              href={`https://www.youtube.com/watch?v=${trailer.key}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/15 bg-white/[0.06] px-5 text-sm font-semibold text-white transition hover:border-white/30 hover:bg-white/[0.12]"
            >
              Watch trailer
            </a>
          ) : null}
        </div>

        <div className="mt-6">
          <WatchPlayer
            tmdbId={tmdbId}
            mediaType={typedMediaType}
            title={title ?? 'Untitled'}
            season={typedMediaType === 'tv' ? seasonNumber : undefined}
            episode={typedMediaType === 'tv' ? episodeNumber : undefined}
            episodeCount={episodeCount}
            initialProvider={initialProvider}
            initialProgressSeconds={initialProgressSeconds}
          />
        </div>

        <section className="mt-8 grid grid-cols-1 gap-6 pb-14 lg:grid-cols-[1.5fr_1fr_0.9fr]">
          <article className="card-obsidian rounded-[24px] p-6">
            <h2 className="text-xs font-bold uppercase tracking-[0.24em] text-white/50">
              Overview
            </h2>
            <p className="mt-3.5 text-sm leading-7 text-white/78 md:text-[15px]">
              {details.overview ?? 'No overview available.'}
            </p>
          </article>

          <article className="card-obsidian rounded-[24px] p-6">
            <h2 className="text-xs font-bold uppercase tracking-[0.24em] text-white/50">
              Playback
            </h2>
            <dl className="num-tabular mt-3.5 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-white/55">Autoplay</dt>
                <dd className="font-semibold text-white">
                  {preferences?.autoplay ? 'On' : 'Off'}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4">
                <dt className="text-white/55">Saved progress</dt>
                <dd className="font-semibold text-white">
                  {savedProgress?.progress_seconds
                    ? `${Math.floor(savedProgress.progress_seconds)}s`
                    : 'None'}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4">
                <dt className="text-white/55">Subtitle default</dt>
                <dd className="font-semibold text-white">
                  {subtitleData.defaultSubtitleId
                    ? subtitleData.tracks.find(
                        (item) => item.id === subtitleData.defaultSubtitleId
                      )?.label ?? 'Selected'
                    : 'Unavailable'}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4">
                <dt className="text-white/55">Original language</dt>
                <dd className="font-semibold text-white">
                  {originalLanguage?.toUpperCase() ?? 'Unknown'}
                </dd>
              </div>
            </dl>
          </article>

          <article className="card-obsidian rounded-[24px] p-6">
            <h2 className="text-xs font-bold uppercase tracking-[0.24em] text-white/50">
              Artwork
            </h2>
            <div className="mt-3.5 grid grid-cols-2 gap-3 lg:grid-cols-1">
              <img
                src={tmdbImage(posterPath, 'w500')}
                alt={`${title ?? 'Untitled'} poster`}
                className="w-full rounded-xl border border-white/10 bg-white/[0.03] object-cover"
              />
              <img
                src={tmdbImage(backdropPath, 'w780')}
                alt={`${title ?? 'Untitled'} backdrop`}
                className="w-full rounded-xl border border-white/10 bg-white/[0.03] object-cover"
              />
            </div>
          </article>
        </section>
      </div>
    </main>
  );
}