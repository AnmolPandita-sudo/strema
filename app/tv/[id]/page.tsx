import { notFound } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import {
  fetchTvDetailsFull,
  fetchTvSeasonDetails,
  getReleaseDate,
  getTitle,
  getYoutubeEmbedUrl,
  pickBestTrailer,
  type TmdbSeasonDetails,
} from '@/lib/tmdb';
import { DetailHeroShell } from '@/components/detail-hero-shell';
import { WatchlistButton } from '@/components/watchlist-button';
import { getUserWatchlist } from '@/lib/watchlist';
import { TvSeasonEpisodePicker } from '@/components/tv-season-episode-picker';
import { getSessionUser } from '@/lib/auth/session';
import { getLastProgressForTitle } from '@/lib/watch-progress';
import { MediaCard } from '@/components/media-card';
import { AmbientBackdrop } from '@/components/ambient-backdrop';

export const revalidate = 3600;

type EpisodeWithRelease = TmdbSeasonDetails['episodes'][number] & {
  isReleased?: boolean;
};

function tmdbImage(path: string | null | undefined, size: string) {
  return path ? `/tmdb-images/${size}${path}` : '/poster-placeholder.png';
}

function getTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function isFutureReleaseDate(dateStr?: string | null, todayIso = getTodayIsoDate()) {
  if (!dateStr) return false;
  return dateStr > todayIso;
}

function isEpisodeReleased(airDate?: string | null, todayIso = getTodayIsoDate()) {
  if (!airDate) return false;
  return airDate <= todayIso;
}

function isEpisodeReleasedFlag(episode: EpisodeWithRelease) {
  return episode.isReleased !== false;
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

async function getSeasonCollection(
  show: {
    id: number;
    seasons?: Array<{ season_number?: number }>;
  },
  todayIso: string
): Promise<TmdbSeasonDetails[]> {
  const candidateSeasons = (show.seasons ?? []).filter(
    (item) => typeof item.season_number === 'number' && item.season_number >= 1
  );

  const seasonDetails = await mapWithConcurrency(
    candidateSeasons,
    4,
    async (season) => {
      try {
        const seasonNumber = season.season_number!;
        const details = await fetchTvSeasonDetails(show.id, seasonNumber);
        if (!details || !Array.isArray(details.episodes)) return null;

        const episodes: EpisodeWithRelease[] = details.episodes
          .filter(
            (episode) =>
              typeof episode.episode_number === 'number' &&
              episode.episode_number >= 1
          )
          .map((episode) => ({
            ...episode,
            isReleased: isEpisodeReleased(episode.air_date, todayIso),
          }));

        if (!episodes.length) return null;
        return { ...details, episodes };
      } catch (error) {
        console.error(
          `Failed to fetch season ${season.season_number} for show ${show.id}:`,
          error
        );
        return null;
      }
    }
  );

  return seasonDetails.filter((s): s is TmdbSeasonDetails => Boolean(s));
}

export default async function TvPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tvId = Number(id);

  if (!Number.isInteger(tvId) || tvId <= 0) notFound();

  const todayIso = getTodayIsoDate();
  const user = await getSessionUser().catch(() => null);

  const [show, watchlistRows, lastProgress] = await Promise.all([
    fetchTvDetailsFull(tvId).catch(() => null),
    getUserWatchlist().catch(() => []),
    user
      ? getLastProgressForTitle(user.id, tvId).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (!show) notFound();

  const seasonCollection = await getSeasonCollection(show, todayIso);

  const cast = show.aggregate_credits?.cast?.slice(0, 14) ?? [];
  const crew = show.aggregate_credits?.crew?.slice(0, 5) ?? [];
  const related = show.recommendations?.results?.slice(0, 8) ?? [];
  const genres = show.genres ?? [];
  const trailer = pickBestTrailer(show.videos?.results ?? []);

  const isSaved = watchlistRows.some(
    (row) => row.media_type === 'tv' && Number(row.tmdb_id) === show.id
  );

  const trailerUrl = trailer?.key
    ? getYoutubeEmbedUrl(trailer.key, true, true)
    : null;
  const backdropUrl = show.backdrop_path
    ? tmdbImage(show.backdrop_path, 'w780')
    : null;

  const firstReleasedSeason = seasonCollection.find((season) =>
    (season.episodes as EpisodeWithRelease[]).some(isEpisodeReleasedFlag)
  );
  const firstReleasedEpisode = (
    firstReleasedSeason?.episodes as EpisodeWithRelease[] | undefined
  )?.find(isEpisodeReleasedFlag);
  const isUnreleased = isFutureReleaseDate(show.first_air_date, todayIso);

  let targetSeason = firstReleasedSeason?.season_number ?? 1;
  let targetEpisode = firstReleasedEpisode?.episode_number ?? 1;

  if (
    lastProgress &&
    lastProgress.media_type === 'tv' &&
    typeof lastProgress.season_number === 'number' &&
    typeof lastProgress.episode_number === 'number'
  ) {
    const progressSeason = seasonCollection.find(
      (s) => s.season_number === lastProgress.season_number
    );
    const progressEpisode = (
      progressSeason?.episodes as EpisodeWithRelease[] | undefined
    )?.find((e) => e.episode_number === lastProgress.episode_number);

    if (progressEpisode && isEpisodeReleasedFlag(progressEpisode)) {
      targetSeason = lastProgress.season_number;
      targetEpisode = lastProgress.episode_number;
    }
  }

  const startHref = `/watch/tv/${show.id}?season=${targetSeason}&episode=${targetEpisode}`;

  return (
    <main className="relative min-h-dvh overflow-x-clip bg-black text-[#f5f5f7]">
      <DetailHeroShell
        imageSrc={tmdbImage(show.backdrop_path, 'w1280')}
        imageAlt={getTitle(show)}
        trailerUrl={trailerUrl}
      >
        <div className="max-w-3xl space-y-4">
          <div className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.28em] text-white/60">
            <span className="h-1.5 w-1.5 rounded-full bg-[#e50914]" />
            <span>Series</span>
          </div>

          <h1 className="text-4xl font-black leading-[1.02] tracking-[-0.04em] md:text-6xl">
            {getTitle(show)}
          </h1>

          <div className="num-tabular flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/70 md:text-base">
            {show.vote_average ? (
              <span className="font-semibold text-[#46d369]">
                ★ {show.vote_average.toFixed(1)}
              </span>
            ) : null}
            <span>{getReleaseDate(show) ?? 'Release unavailable'}</span>
            {show.number_of_seasons ? (
              <span>
                · {show.number_of_seasons} season
                {show.number_of_seasons > 1 ? 's' : ''}
              </span>
            ) : null}
            {show.number_of_episodes ? (
              <span>· {show.number_of_episodes} episodes</span>
            ) : null}
            {genres.slice(0, 2).map((g) => (
              <span key={g.id}>· {g.name}</span>
            ))}
          </div>

          <p className="line-clamp-3 max-w-2xl text-sm leading-7 text-white/75 md:text-base">
            {show.overview || 'No overview available.'}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {!isUnreleased && firstReleasedEpisode ? (
              <Link
                href={startHref}
                className="inline-flex items-center gap-2.5 rounded-full bg-white px-7 py-3 text-sm font-bold text-black shadow-[0_16px_40px_rgba(255,255,255,0.16)] transition hover:bg-white/90 active:scale-[0.98]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
                {lastProgress ? 'Continue Watching' : 'Start Watching'}
              </Link>
            ) : isUnreleased ? (
              <div className="inline-flex cursor-not-allowed items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-7 py-3 text-sm font-semibold text-white/45">
                Unavailable
              </div>
            ) : null}

            <WatchlistButton
              tmdbId={show.id}
              mediaType="tv"
              initialSaved={isSaved}
            />
          </div>
        </div>
      </DetailHeroShell>

      <div className="relative">
        <AmbientBackdrop imageUrl={backdropUrl} />

        {/* Episode Picker Band */}
        <section className="relative z-10 mx-auto max-w-7xl px-6 pt-12 pb-4 md:px-10">
          <div className="mb-5 flex items-baseline justify-between">
            <h2 className="text-lg font-bold tracking-tight text-white/95">
              Episodes
            </h2>
            {firstReleasedEpisode ? (
              <span className="num-tabular text-xs uppercase tracking-[0.2em] text-white/40">
                S{targetSeason} · E{targetEpisode}
              </span>
            ) : null}
          </div>
          <TvSeasonEpisodePicker showId={show.id} seasons={seasonCollection} />
        </section>

        <section className="relative z-10 mx-auto grid max-w-7xl grid-cols-1 gap-12 px-6 py-12 md:px-10 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-16">
            {/* Cast Reel */}
            <section>
              <div className="mb-5 flex items-baseline justify-between">
                <h2 className="text-lg font-bold tracking-tight text-white/95">
                  Cast
                </h2>
                <span className="text-xs uppercase tracking-[0.2em] text-white/40">
                  Reel
                </span>
              </div>

              <div className="flex gap-4 overflow-x-auto pb-3 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {cast.map((person) => {
                  const character =
                    person.character ??
                    person.roles?.[0]?.character ??
                    'Role';

                  return (
                    <div
                      key={`${person.id}-${character}`}
                      className="card-obsidian group relative w-36 shrink-0 overflow-hidden rounded-2xl transition duration-300 hover:-translate-y-1 sm:w-40"
                    >
                      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#10131a]">
                        <Image
                          src={tmdbImage(person.profile_path, 'w185')}
                          alt={person.name}
                          fill
                          sizes="160px"
                          className="object-cover transition duration-500 group-hover:scale-105"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/25 to-transparent" />
                      </div>
                      <div className="absolute inset-x-0 bottom-0 p-3">
                        <div className="truncate text-sm font-semibold text-white">
                          {person.name}
                        </div>
                        <div className="truncate text-xs text-white/60">
                          {character}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Recommendations with live MediaCard hover previews */}
            <section>
              <div className="mb-5 flex items-baseline justify-between">
                <h2 className="text-lg font-bold tracking-tight text-white/95">
                  You may like
                </h2>
                <span className="text-xs uppercase tracking-[0.2em] text-white/40">
                  Curated
                </span>
              </div>

              <div className="grid grid-cols-2 gap-5 overflow-visible sm:grid-cols-3 md:grid-cols-4">
                {related.map((item) => {
                  const itemType = item.media_type === 'movie' ? 'movie' : 'tv';
                  return (
                    <MediaCard
                      key={item.id}
                      item={{ ...item, media_type: itemType }}
                      href={`/${itemType}/${item.id}`}
                      mediaType={itemType === 'movie' ? 'Movie' : 'TV Show'}
                    />
                  );
                })}
              </div>
            </section>
          </div>

          {/* Unified Dossier Rail */}
          <aside className="h-fit lg:sticky lg:top-24">
            <div className="card-obsidian divide-y divide-white/[0.07] rounded-[26px] p-6">
              <div className="pb-6">
                <h2 className="mb-4 text-xs font-bold uppercase tracking-[0.24em] text-white/50">
                  Details
                </h2>
                <dl className="num-tabular space-y-3.5 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Rating</dt>
                    <dd className="font-semibold text-white">
                      {show.vote_average ? show.vote_average.toFixed(1) : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Votes</dt>
                    <dd className="font-semibold text-white">
                      {show.vote_count ? show.vote_count.toLocaleString() : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Popularity</dt>
                    <dd className="font-semibold text-white">
                      {show.popularity ? show.popularity.toFixed(1) : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Seasons</dt>
                    <dd className="font-semibold text-white">
                      {show.number_of_seasons ?? '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Episodes</dt>
                    <dd className="font-semibold text-white">
                      {show.number_of_episodes ?? '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Language</dt>
                    <dd className="font-semibold text-white">
                      {show.original_language?.toUpperCase() ?? '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Status</dt>
                    <dd className="font-semibold text-white">
                      {show.status ?? '—'}
                    </dd>
                  </div>
                </dl>
              </div>

              {crew.length > 0 && (
                <div className="py-6">
                  <h2 className="mb-4 text-xs font-bold uppercase tracking-[0.24em] text-white/50">
                    Key Crew
                  </h2>
                  <ul className="space-y-3.5">
                    {crew.map((person) => {
                      const job = person.job ?? person.jobs?.[0]?.job ?? 'Crew';
                      return (
                        <li
                          key={`${person.id}-${job}`}
                          className="flex items-baseline justify-between gap-3 text-sm"
                        >
                          <span className="truncate font-medium text-white/90">
                            {person.name}
                          </span>
                          <span className="shrink-0 text-xs text-white/45">
                            {job}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {genres.length > 0 && (
                <div className="pt-6">
                  <h2 className="mb-3.5 text-xs font-bold uppercase tracking-[0.24em] text-white/50">
                    Genres
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {genres.map((genre) => (
                      <span
                        key={genre.id}
                        className="rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-white/80"
                      >
                        {genre.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </section>
      </div>
    </main>
  );
}