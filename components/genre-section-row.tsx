'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { SectionRow } from '@/components/section-row';
import { TmdbMovie } from '@/lib/tmdb';

type Genre = {
  id: number;
  name: string;
};

type MixedMediaItem = TmdbMovie & {
  media_type?: 'movie' | 'tv';
};

export function GenreSectionRow({
  title,
  href,
  genres,
}: {
  title: string;
  href?: string;
  genres: Genre[];
}) {
  const [selectedGenre, setSelectedGenre] = useState<number | null>(
    genres[0]?.id ?? null
  );
  const [items, setItems] = useState<MixedMediaItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!genres.length) return;
    if (selectedGenre === null || !genres.some((g) => g.id === selectedGenre)) {
      setSelectedGenre(genres[0].id);
    }
  }, [genres, selectedGenre]);

  const selectedGenreName =
    genres.find((g) => g.id === selectedGenre)?.name ?? 'Genre';

  useEffect(() => {
    if (!selectedGenre) return;

    const controller = new AbortController();

    async function loadGenreItems() {
      setLoading(true);
      try {
        const res = await fetch(`/api/genre/mixed?genreId=${selectedGenre}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Failed to fetch genre items');
        const data = await res.json();
        if (data.results?.length) {
          setItems(data.results);
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          // keep previous items visible on error
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadGenreItems();
    return () => controller.abort();
  }, [selectedGenre]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (!dropdownRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const genreDropdown = (
    <div
      ref={dropdownRef}
      className="relative"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-2 rounded-full border border-white/15 bg-zinc-900/90 px-3.5 py-1.5 text-xs font-medium tracking-wide text-[#f5f5f7] backdrop-blur-md transition hover:border-white/25 hover:bg-zinc-800/90"
      >
        <span>{selectedGenreName}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-[calc(100%+6px)] z-50 max-h-72 min-w-[180px] overflow-y-auto rounded-xl border border-white/12 bg-zinc-950/95 p-1 shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-xl"
        >
          {genres.map((genre) => {
            const selected = genre.id === selectedGenre;
            return (
              <button
                key={genre.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  setSelectedGenre(genre.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                  selected
                    ? 'bg-white/12 text-white'
                    : 'text-zinc-400 hover:bg-white/6 hover:text-zinc-100'
                }`}
              >
                <span>{genre.name}</span>
                {selected && <Check className="h-3.5 w-3.5 text-red-400" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div
      style={{
        opacity: loading ? 0.55 : 1,
        transition: 'opacity 180ms ease',
        pointerEvents: loading ? 'none' : 'auto',
      }}
    >
      <SectionRow
        title={title}
        href={href}
        items={items}
        headerRight={genreDropdown}
      />
    </div>
  );
}