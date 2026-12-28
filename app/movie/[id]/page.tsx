import { notFound } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import {
  fetchMovieDetailsFull,
  getReleaseDate,
  getTitle,
  getYoutubeEmbedUrl,
  pickBestTrailer,
} from '@/lib/tmdb';
import { DetailHeroShell } from '@/components/detail-hero-shell';
import { WatchlistButton } from '@/components/watchlist-button';
import { getUserWatchlist } from '@/lib/watchlist';
import { MediaCard } from '@/components/media-card';
import { AmbientBackdrop } from '@/components/ambient-backdrop';

export const revalidate = 3600;

function tmdbImage(path: string | null | undefined, size: string) {
  return path ? `/tmdb-images/${size}${path}` : '/poster-placeholder.png';
}

function isFutureReleaseDate(dateStr?: string | null) {
  if (!dateStr) return false;
  const todayIso = new Date().toISOString().slice(0, 10);
  return dateStr > todayIso;
}

export default async function MoviePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const movieId = Number(id);

  if (!Number.isInteger(movieId) || movieId <= 0) notFound();

  const [movie, watchlistRows] = await Promise.all([
    fetchMovieDetailsFull(movieId).catch(() => null),
    getUserWatchlist().catch(() => []),
  ]);

  if (!movie) notFound();

  const cast = movie.credits?.cast?.slice(0, 14) ?? [];
  const crew = movie.credits?.crew?.slice(0, 5) ?? [];
  const related = movie.recommendations?.results?.slice(0, 8) ?? [];
  const genres = movie.genres ?? [];
  const trailer = pickBestTrailer(movie.videos?.results ?? []);

  const isSaved = watchlistRows.some(
    (row) => row.media_type === 'movie' && Number(row.tmdb_id) === movie.id
  );

  const trailerUrl = trailer?.key
    ? getYoutubeEmbedUrl(trailer.key, true, true)
    : null;
  const backdropUrl = movie.backdrop_path
    ? tmdbImage(movie.backdrop_path, 'w780')
    : null;
  const playHref = `/watch/movie/${movie.id}`;
  const isUnreleased = isFutureReleaseDate(movie.release_date);

  return (
    <main className="relative min-h-dvh overflow-x-clip bg-[#04060a] text-[#f5f5f7]">
      <div className="film-grain" aria-hidden="true" />

      <DetailHeroShell
        imageSrc={tmdbImage(movie.backdrop_path, 'w1280')}
        imageAlt={getTitle(movie)}
        trailerUrl={trailerUrl}
      >
        <div className="max-w-3xl space-y-4">
          <div className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.28em] text-white/60">
            <span className="h-1.5 w-1.5 rounded-full bg-[#e50914]" />
            <span>Feature Film</span>
          </div>

          <h1 className="text-4xl font-black leading-[1.02] tracking-[-0.04em] md:text-6xl">
            {getTitle(movie)}
          </h1>

          <div className="num-tabular flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/70 md:text-base">
            {movie.vote_average ? (
              <span className="font-semibold text-[#46d369]">
                ★ {movie.vote_average.toFixed(1)}
              </span>
            ) : null}
            <span>{getReleaseDate(movie) ?? 'Release unavailable'}</span>
            {movie.runtime ? <span>· {movie.runtime} min</span> : null}
            {genres.slice(0, 2).map((g) => (
              <span key={g.id}>· {g.name}</span>
            ))}
          </div>

          <p className="line-clamp-3 max-w-2xl text-sm leading-7 text-white/75 md:text-base">
            {movie.overview || 'No overview available.'}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {!isUnreleased ? (
              <Link
                href={playHref}
                className="inline-flex items-center gap-2.5 rounded-full bg-white px-7 py-3 text-sm font-bold text-[#04060a] shadow-[0_16px_40px_rgba(255,255,255,0.16)] transition hover:bg-white/90 active:scale-[0.98]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
                Play
              </Link>
            ) : (
              <div className="inline-flex cursor-not-allowed items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-7 py-3 text-sm font-semibold text-white/45">
                Unavailable
              </div>
            )}

            <WatchlistButton
              tmdbId={movie.id}
              mediaType="movie"
              initialSaved={isSaved}
            />
          </div>
        </div>
      </DetailHeroShell>

      <div className="relative">
        <AmbientBackdrop imageUrl={backdropUrl} />

        <section className="relative z-10 mx-auto grid max-w-7xl grid-cols-1 gap-12 px-6 py-14 md:px-10 lg:grid-cols-[minmax(0,1fr)_320px]">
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
                {cast.map((person) => (
                  <div
                    key={`${person.id}-${person.character ?? 'cast'}`}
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
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#04060a] via-[#04060a]/25 to-transparent" />
                    </div>
                    <div className="absolute inset-x-0 bottom-0 p-3">
                      <div className="truncate text-sm font-semibold text-white">
                        {person.name}
                      </div>
                      <div className="truncate text-xs text-white/60">
                        {person.character ?? 'Role'}
                      </div>
                    </div>
                  </div>
                ))}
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
                {related.map((item) => (
                  <MediaCard
                    key={item.id}
                    item={{ ...item, media_type: 'movie' }}
                    href={`/movie/${item.id}`}
                    mediaType="Movie"
                  />
                ))}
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
                      {movie.vote_average ? movie.vote_average.toFixed(1) : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Votes</dt>
                    <dd className="font-semibold text-white">
                      {movie.vote_count ? movie.vote_count.toLocaleString() : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Popularity</dt>
                    <dd className="font-semibold text-white">
                      {movie.popularity ? movie.popularity.toFixed(1) : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Runtime</dt>
                    <dd className="font-semibold text-white">
                      {movie.runtime ? `${movie.runtime} min` : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-white/50">Language</dt>
                    <dd className="font-semibold text-white">
                      {movie.original_language?.toUpperCase() ?? '—'}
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
                    {crew.map((person) => (
                      <li
                        key={`${person.id}-${person.job ?? 'crew'}`}
                        className="flex items-baseline justify-between gap-3 text-sm"
                      >
                        <span className="truncate font-medium text-white/90">
                          {person.name}
                        </span>
                        <span className="shrink-0 text-xs text-white/45">
                          {person.job ?? 'Crew'}
                        </span>
                      </li>
                    ))}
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