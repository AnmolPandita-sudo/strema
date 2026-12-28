'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Film, Tv, X, RotateCcw } from 'lucide-react';
import { MediaCard } from '@/components/media-card';
import { TmdbGenre, TmdbMovie, TmdbListResponse } from '@/lib/tmdb';

type MediaTab = 'movie' | 'tv';

type CacheEntry = {
  items: TmdbMovie[];
  totalPages: number;
};

const discoverCache = new Map<string, CacheEntry>();

function dedupeItems(list: TmdbMovie[], fallbackType: MediaTab) {
  const seen = new Set<string>();
  return list.filter((item) => {
    const key = `${item.media_type ?? fallbackType}:${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function BrowseClient({
  movieGenres,
  tvGenres,
  initialItems,
  initialTotalPages,
  initialTab = 'movie',
  initialGenre,
  activeCountry,
  countryLabel,
}: {
  movieGenres: TmdbGenre[];
  tvGenres: TmdbGenre[];
  initialItems: TmdbMovie[];
  initialTotalPages: number;
  initialTab?: MediaTab;
  initialGenre?: number;
  activeCountry?: string;
  countryLabel?: string;
}) {
  const router = useRouter();

  const [tab, setTab] = useState<MediaTab>(initialTab);
  const [genreId, setGenreId] = useState<number | undefined>(initialGenre);
  const [items, setItems] = useState<TmdbMovie[]>(
    initialTab === 'movie' ? initialItems : []
  );
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [isReplacing, setIsReplacing] = useState(initialTab === 'tv');
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const genres = tab === 'movie' ? movieGenres : tvGenres;

  // Seed cache with SSR movie payload
  useEffect(() => {
    if (initialTab === 'movie' && initialItems.length > 0) {
      const key = `movie:${initialGenre ?? 'all'}:${activeCountry ?? 'all'}:1`;
      discoverCache.set(key, { items: initialItems, totalPages: initialTotalPages });
    }
  }, [initialTab, initialGenre, activeCountry, initialItems, initialTotalPages]);

  const syncUrl = useCallback(
    (nextTab: MediaTab, nextGenre: number | undefined) => {
      const params = new URLSearchParams();
      if (nextTab !== 'movie') params.set('type', nextTab);
      if (typeof nextGenre === 'number') params.set('genre', String(nextGenre));
      if (activeCountry) params.set('country', activeCountry);
      const qs = params.toString();
      window.history.replaceState(null, '', qs ? `/browse?${qs}` : '/browse');
    },
    [activeCountry]
  );

  const load = useCallback(
    async (
      nextTab: MediaTab,
      nextGenre: number | undefined,
      nextPage: number,
      replace = true
    ) => {
      const cacheKey = `${nextTab}:${nextGenre ?? 'all'}:${activeCountry ?? 'all'}:${nextPage}`;

      if (replace && discoverCache.has(cacheKey)) {
        abortRef.current?.abort();
        const cached = discoverCache.get(cacheKey)!;
        setError(null);
        setIsReplacing(false);
        setItems(cached.items);
        setPage(nextPage);
        setTotalPages(cached.totalPages);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setError(null);
      if (replace) {
        setIsReplacing(true);
        setItems([]);
      } else {
        setIsLoadingMore(true);
      }

      const params = new URLSearchParams({
        type: nextTab,
        page: String(nextPage),
      });
      if (typeof nextGenre === 'number') params.set('genre', String(nextGenre));
      if (activeCountry) params.set('country', activeCountry);

      try {
        const res = await fetch(`/api/discover?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Request failed (${res.status})`);

        const data: TmdbListResponse<TmdbMovie> = await res.json();
        const incoming = data.results ?? [];
        const nextTotal = data.total_pages ?? 1;

        if (replace) {
          const unique = dedupeItems(incoming, nextTab);
          discoverCache.set(cacheKey, { items: unique, totalPages: nextTotal });
          setItems(unique);
        } else {
          setItems((prev) => dedupeItems([...prev, ...incoming], nextTab));
        }

        setTotalPages(nextTotal);
        setPage(nextPage);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError('Could not load titles. Please try again.');
      } finally {
        if (!controller.signal.aborted) {
          setIsReplacing(false);
          setIsLoadingMore(false);
        }
      }
    },
    [activeCountry]
  );

  // If user landed directly on /browse?type=tv, fetch TV items immediately
  useEffect(() => {
    if (initialTab === 'tv') {
      void load('tv', initialGenre, 1, true);
    }
    return () => abortRef.current?.abort();
  }, [initialTab, initialGenre, load]);

  const handleTab = (next: MediaTab) => {
    if (next === tab) return;
    setTab(next);
    setGenreId(undefined);
    syncUrl(next, undefined);
    void load(next, undefined, 1, true);
  };

  const handleGenre = (id: number | undefined) => {
    if (id === genreId) return;
    setGenreId(id);
    syncUrl(tab, id);
    void load(tab, id, 1, true);
  };

  const handleLoadMore = () => {
    if (page >= totalPages || isLoadingMore) return;
    void load(tab, genreId, page + 1, false);
  };

  return (
    <section className="mx-auto max-w-[1440px] px-4 pb-16 pt-4 md:px-6">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-black tracking-tight text-ink md:text-5xl">
            Browse
          </h1>

          {countryLabel && (
            <button
              type="button"
              onClick={() => router.push('/browse')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-accent/35 bg-accent/15 px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:bg-accent/25"
            >
              <span>Region: {countryLabel}</span>
              <X size={14} />
            </button>
          )}
        </div>

        <p className="text-sm font-medium text-ink/60">
          {isReplacing
            ? `Loading ${tab === 'movie' ? 'movies' : 'TV shows'}...`
            : `${items.length} titles`}
        </p>
      </div>

      {/* Movie / TV Tabs */}
      <div className="mb-5 flex items-center gap-2.5">
        {(['movie', 'tv'] as MediaTab[]).map((t) => {
          const active = tab === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => handleTab(t)}
              className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-5 text-sm font-bold transition-all ${
                active
                  ? 'bg-white text-[#04060a] shadow-[0_12px_32px_rgba(0,0,0,0.5)]'
                  : 'border border-white/12 bg-white/[0.06] text-ink/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              {t === 'movie' ? <Film size={16} /> : <Tv size={16} />}
              <span>{t === 'movie' ? 'Movies' : 'TV Shows'}</span>
            </button>
          );
        })}
      </div>

      {/* Genre Chips: horizontal scroll on mobile, wrap on desktop */}
      <div className="mb-6 flex flex-nowrap gap-2 overflow-x-auto pb-2 [scrollbar-width:none] md:flex-wrap md:overflow-visible [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => handleGenre(undefined)}
          className={`h-9 shrink-0 cursor-pointer rounded-full border px-4 text-xs font-semibold transition ${
            genreId === undefined
              ? 'border-accent/40 bg-accent/15 text-white'
              : 'border-white/10 bg-white/[0.05] text-ink/75 hover:border-white/20 hover:text-white'
          }`}
        >
          All
        </button>

        {genres.map((g) => {
          const active = genreId === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => handleGenre(g.id)}
              className={`h-9 shrink-0 cursor-pointer rounded-full border px-4 text-xs font-semibold transition ${
                active
                  ? 'border-accent/40 bg-accent/15 text-white'
                  : 'border-white/10 bg-white/[0.05] text-ink/75 hover:border-white/20 hover:text-white'
              }`}
            >
              {g.name}
            </button>
          );
        })}
      </div>

      {/* Error State */}
      {error && (
        <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load(tab, genreId, 1, true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
          >
            <RotateCcw size={13} />
            Retry
          </button>
        </div>
      )}

      {/* Grid: matching MediaCard skeletons vs real cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {isReplacing
          ? Array.from({ length: 12 }).map((_, idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-[18px] border border-white/10 bg-surface"
              >
                <div className="aspect-[0.72/1] w-full animate-pulse bg-white/[0.06]" />
                <div className="grid gap-2 p-3 pt-2.5">
                  <div className="h-3.5 w-3/4 animate-pulse rounded-full bg-white/10" />
                  <div className="flex items-center justify-between">
                    <div className="h-2.5 w-10 animate-pulse rounded-full bg-white/10" />
                    <div className="h-2.5 w-10 animate-pulse rounded-full bg-white/10" />
                    <div className="h-4 w-12 animate-pulse rounded bg-white/10" />
                  </div>
                </div>
              </div>
            ))
          : items.map((item) => (
              <MediaCard
                key={`${tab}-${item.id}`}
                item={item}
                href={`/${tab}/${item.id}`}
                mediaType={tab === 'movie' ? 'Movie' : 'TV Show'}
              />
            ))}
      </div>

      {/* Empty State */}
      {!isReplacing && !error && items.length === 0 && (
        <div className="rounded-2xl border border-white/10 bg-surface/60 py-16 text-center text-sm text-ink/60">
          No titles found for this filter.
        </div>
      )}

      {/* Load More */}
      {!isReplacing && page < totalPages && items.length > 0 && (
        <div className="mt-10 flex justify-center">
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={isLoadingMore}
            className="h-12 cursor-pointer rounded-full border border-white/15 bg-surface px-9 text-sm font-bold text-ink transition hover:border-white/30 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoadingMore ? 'Loading more...' : 'Load more'}
          </button>
        </div>
      )}
    </section>
  );
}