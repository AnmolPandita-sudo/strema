'use client';

import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { SectionRow } from '@/components/section-row';
import type { HomeMediaItem } from '@/lib/home-feed';

type Props = {
  movies: HomeMediaItem[];
  tvShows: HomeMediaItem[];
};

const OPTIONS = [
  { value: 'movie', label: 'Movies' },
  { value: 'tv', label: 'TV Shows' },
] as const;

export function ChillyThrillersRow({ movies, tvShows }: Props) {
  const [mode, setMode] = useState<'movie' | 'tv'>('movie');
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const items = mode === 'movie' ? movies : tvShows;
  const activeLabel = OPTIONS.find((o) => o.value === mode)?.label ?? 'Movies';

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  if (!movies.length && !tvShows.length) return null;

  return (
    <SectionRow
      title={
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <span>Chilly Thrillers</span>

          <div
            ref={menuRef}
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
              <span>{activeLabel}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${
                  open ? 'rotate-180' : ''
                }`}
              />
            </button>

            {open && (
              <div
                role="listbox"
                className="absolute left-0 top-[calc(100%+6px)] z-50 min-w-[136px] overflow-hidden rounded-xl border border-white/12 bg-zinc-950/95 p-1 shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-xl"
              >
                {OPTIONS.map((opt) => {
                  const selected = opt.value === mode;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        setMode(opt.value);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                        selected
                          ? 'bg-white/12 text-white'
                          : 'text-zinc-400 hover:bg-white/6 hover:text-zinc-100'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-red-400" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      }
      href={
        mode === 'movie'
          ? '/browse?type=movie&genre=53'
          : '/browse?type=tv&genre=9648'
      }
      items={items}
    />
  );
}