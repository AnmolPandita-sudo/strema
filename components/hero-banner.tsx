'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  getBackdropUrl,
  getTitle,
  getReleaseDate,
  TmdbMovie,
  getPosterUrl,
} from '@/lib/tmdb';
import { WatchlistButton } from '@/components/watchlist-button';

type HeroBannerItem = TmdbMovie & {
  media_type?: 'movie' | 'tv';
  trailerKey?: string | null;
  popularity?: number;
  vote_count?: number;
};

const AUTO_SLIDE_DELAY = 7000;

export const HeroBanner = memo(function HeroBanner({
  movies,
  navbar,
  watchlistKeys = [],
}: {
  movies: HeroBannerItem[];
  navbar?: React.ReactNode;
  watchlistKeys?: string[];
}) {
  const filteredMovies = useMemo(() => {
    return [...movies]
      .filter(
        (item) =>
          (item.backdrop_path || item.poster_path) &&
          (item.media_type === 'movie' || item.media_type === 'tv')
      )
      .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
      .slice(0, 12);
  }, [movies]);

  const [active, setActive] = useState(0);
  const [scrollY, setScrollY] = useState(0);
  const [viewport, setViewport] = useState({ width: 1440, height: 900 });
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);
  const slideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const count = filteredMovies.length;
  const safeActive = count ? active % count : 0;

  const nextSlide = useCallback(() => {
    if (!count) return;
    setActive((prev) => (prev + 1) % count);
  }, [count]);

  const prevSlide = useCallback(() => {
    if (!count) return;
    setActive((prev) => (prev === 0 ? count - 1 : prev - 1));
  }, [count]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const x = e.touches[0].clientX;
    touchStartX.current = x;
    touchEndX.current = x;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    const distance = touchStartX.current - touchEndX.current;
    if (Math.abs(distance) < 50) return;
    if (distance > 0) nextSlide();
    else prevSlide();
  };

  const watchlistSet = useMemo(() => new Set(watchlistKeys), [watchlistKeys]);

  const clearTimers = useCallback(() => {
    if (slideTimerRef.current) {
      clearTimeout(slideTimerRef.current);
      slideTimerRef.current = null;
    }
  }, []);

  const resetTimers = useCallback(() => {
    clearTimers();
    if (!count) return;
    slideTimerRef.current = setTimeout(() => {
      setActive((prev) => (prev + 1) % count);
    }, AUTO_SLIDE_DELAY);
  }, [clearTimers, count]);

  useEffect(() => {
    if (!count) return;
    resetTimers();
    return () => clearTimers();
  }, [safeActive, count, resetTimers, clearTimers]);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        setScrollY(window.scrollY);
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const update = () => {
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight || 900,
      });
    };
    update();
    window.addEventListener('resize', update, { passive: true });
    return () => window.removeEventListener('resize', update);
  }, []);

  const goTo = useCallback((index: number) => {
    setActive(index);
  }, []);

  if (!count) return null;

  const isMobile = viewport.width <= 768;
  const movie = filteredMovies[safeActive];
  const mediaType = movie.media_type === 'tv' ? 'tv' : 'movie';
  const detailHref = mediaType === 'tv' ? `/tv/${movie.id}` : `/movie/${movie.id}`;
  const playHref =
    mediaType === 'tv'
      ? `/watch/tv/${movie.id}?season=1&episode=1`
      : `/watch/movie/${movie.id}`;

  const title = getTitle(movie);
  const releaseDate = getReleaseDate(movie);
  const year = releaseDate ? new Date(releaseDate).getFullYear() : '—';
  const rating = movie.vote_average?.toFixed(1) ?? '0.0';
  const isSaved = watchlistSet.has(`${mediaType}:${movie.id}`);

  const scrollRatio = Math.min(scrollY / (viewport.height * 0.95), 1);
  const imgOpacity = 1 - scrollRatio * 0.28;
  const contentOpacity = Math.max(0, 1 - Math.pow(scrollRatio, 1.35) * 0.95);
  const contentShift = Math.min(scrollY * 0.08, 48);

  return (
    <section
      style={s.root}
      onMouseEnter={clearTimers}
      onMouseLeave={resetTimers}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <button
        type="button"
        onClick={prevSlide}
        aria-label="Previous slide"
        className="group absolute left-3.5 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-zinc-950/65 text-[#f5f5f7] backdrop-blur-md transition duration-200 hover:scale-105 hover:border-white/30 hover:bg-zinc-900/90 active:scale-95 md:flex"
      >
        <span className="text-sm transition-transform duration-200 group-hover:-translate-x-0.5">
          ❮
        </span>
      </button>

      {filteredMovies.map((m, i) => {
        const isCurrent = i === safeActive;
        const isAdjacent =
          i === (safeActive + 1) % count ||
          i === (safeActive - 1 + count) % count;

        if (!isCurrent && !isAdjacent) return null;

        const imageSrc =
          isMobile && m.poster_path
            ? getPosterUrl(m.poster_path, 'w780')
            : getBackdropUrl(m.backdrop_path, 'original');

        return (
          <Image
            key={`${m.media_type ?? 'movie'}-${m.id}`}
            src={imageSrc}
            alt={getTitle(m) || 'Movie Banner'}
            fill
            sizes="100vw"
            priority={isCurrent}
            draggable={false}
            style={{
              ...s.backdrop,
              opacity: isCurrent ? imgOpacity : 0,
              objectPosition: isMobile ? 'center center' : 'center top',
            }}
          />
        );
      })}

      <button
        type="button"
        onClick={nextSlide}
        aria-label="Next slide"
        className="group absolute right-3.5 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-zinc-950/65 text-[#f5f5f7] backdrop-blur-md transition duration-200 hover:scale-105 hover:border-white/30 hover:bg-zinc-900/90 active:scale-95 md:flex"
      >
        <span className="text-sm transition-transform duration-200 group-hover:translate-x-0.5">
          ❯
        </span>
      </button>

      <div style={s.topShade} />
      <div style={s.sideOverlay} />
      <div style={{ ...s.dynamicOverlay, opacity: scrollRatio * 0.16 }} />
      <div style={s.bottomFade} />

      {navbar && <div style={s.navbarSlot}>{navbar}</div>}

      <div
        key={`${mediaType}:${movie.id}`}
        style={{
          ...s.content,
          opacity: contentOpacity,
          transform: `translateY(${contentShift}px)`,
        }}
      >
        <div style={s.badge}>
          <span style={s.badgeTag} className="hidden sm:inline-flex">
            Trending This Week
          </span>
          <span style={s.meta}>
            ★ {rating} &nbsp;·&nbsp; {year}
          </span>
        </div>

        <h1 style={s.title}>{title}</h1>

        <p style={s.overview}>{movie.overview || 'No description available.'}</p>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={playHref}
            className="group inline-flex h-12 items-center justify-center gap-2.5 rounded-full bg-white px-6 text-[15px] font-bold tracking-[-0.01em] text-black shadow-[0_12px_30px_rgba(0,0,0,0.45)] transition duration-200 hover:-translate-y-0.5 hover:bg-zinc-100 active:translate-y-0 active:scale-[0.98]"
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="currentColor"
              className="transition-transform duration-200 group-hover:translate-x-0.5"
            >
              <path d="M8 5v14l11-7z" />
            </svg>
            <span>Play</span>
          </Link>

          <Link
            href={detailHref}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-white/18 bg-zinc-900/75 px-5 text-[14px] font-semibold tracking-[-0.01em] text-[#f5f5f7] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_24px_rgba(0,0,0,0.35)] backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:border-white/30 hover:bg-zinc-800/85 active:translate-y-0 active:scale-[0.98]"
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="currentColor"
              className="text-white/85"
            >
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
            </svg>
            <span>More Info</span>
          </Link>

          <WatchlistButton
            tmdbId={movie.id}
            mediaType={mediaType}
            initialSaved={isSaved}
            revalidate={['/']}
            compact
            className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-white/18 bg-zinc-900/75 text-[#f5f5f7] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_24px_rgba(0,0,0,0.35)] backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:border-white/30 hover:bg-zinc-800/85 active:translate-y-0 active:scale-[0.98]"
          />
        </div>
      </div>

      <div style={s.dots}>
        {filteredMovies.map((m, i) => (
          <button
            key={`${m.media_type ?? 'movie'}-${m.id}-${i}`}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Slide ${i + 1}`}
            style={{
              ...s.dot,
              background: i === safeActive ? '#ffffff' : 'rgba(255,255,255,0.28)',
              width: i === safeActive ? '28px' : '8px',
              opacity: i === safeActive ? 1 : 0.72,
            }}
          />
        ))}
      </div>
    </section>
  );
});

const s: Record<string, React.CSSProperties> = {
  root: {
    position: 'relative',
    width: '100%',
    height: '92vh',
    minHeight: '560px',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'flex-end',
    backgroundColor: '#000000',
  },
  backdrop: {
    objectFit: 'cover',
    objectPosition: 'center top',
    zIndex: 0,
    filter: 'saturate(1.06) contrast(1.04)',
    willChange: 'opacity',
    transition: 'opacity 600ms ease',
    userSelect: 'none',
    pointerEvents: 'none',
  },
  topShade: {
    position: 'absolute',
    inset: 0,
    zIndex: 2,
    pointerEvents: 'none',
    background:
      'linear-gradient(to bottom, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.22) 20%, rgba(0,0,0,0) 40%)',
  },
  sideOverlay: {
    position: 'absolute',
    inset: 0,
    zIndex: 3,
    pointerEvents: 'none',
    background:
      'linear-gradient(to right, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.72) 32%, rgba(0,0,0,0.34) 55%, rgba(0,0,0,0.06) 80%, transparent 100%)',
  },
  bottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '30%',
    zIndex: 4,
    pointerEvents: 'none',
    background:
      'linear-gradient(to top, #000000 0%, rgba(0,0,0,0.92) 24%, rgba(0,0,0,0.52) 60%, transparent 100%)',
  },
  dynamicOverlay: {
    position: 'absolute',
    inset: 0,
    zIndex: 5,
    background: '#000000',
    pointerEvents: 'none',
  },
  navbarSlot: {
    position: 'absolute',
    insetInline: 0,
    top: 0,
    zIndex: 20,
  },
  content: {
    position: 'relative',
    zIndex: 10,
    width: '100%',
    maxWidth: '640px',
    padding: '0 28px 88px',
    willChange: 'transform, opacity',
  },
  badge: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    marginBottom: '14px',
    flexWrap: 'wrap',
  },
  badgeTag: {
    background: '#e53935',
    color: '#ffffff',
    fontWeight: 700,
    fontSize: '0.7rem',
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    padding: '5px 10px',
    borderRadius: '999px',
    boxShadow: '0 6px 18px rgba(229,57,53,0.3)',
  },
  meta: {
    color: 'rgba(245,245,247,0.82)',
    fontSize: '0.9rem',
    fontWeight: 500,
  },
  title: {
    margin: '0 0 14px',
    fontWeight: 800,
    fontSize: 'clamp(2.2rem, 4.6vw, 4.25rem)',
    lineHeight: 1.02,
    letterSpacing: '-0.03em',
    color: '#ffffff',
    textTransform: 'uppercase',
    textWrap: 'balance',
    maxWidth: '16ch',
    textShadow: '0 10px 30px rgba(0,0,0,0.55)',
  },
  overview: {
    margin: '0 0 22px',
    color: 'rgba(245,245,247,0.82)',
    fontSize: 'clamp(0.92rem, 1.15vw, 1.05rem)',
    lineHeight: 1.6,
    maxWidth: '54ch',
    display: '-webkit-box',
    WebkitLineClamp: 3,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  dots: {
    position: 'absolute',
    bottom: '30px',
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 12,
    display: 'flex',
    alignItems: 'center',
    gap: '7px',
  },
  dot: {
    height: '7px',
    borderRadius: '999px',
    border: 'none',
    cursor: 'pointer',
    padding: 0,
    transition: 'width 260ms ease, background 260ms ease, opacity 260ms ease',
  },
};