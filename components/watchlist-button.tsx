'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Plus, X } from 'lucide-react';
import { toggleWatchlist } from '@/app/actions/watchlist';

export const WATCHLIST_CHANGE_EVENT = 'strema:watchlist-change';

export function WatchlistButton({
  tmdbId,
  mediaType,
  initialSaved = false,
  revalidate = [],
  className = '',
  filledLabel = 'In Watchlist',
  emptyLabel = 'Watchlist',
  compact = false,
  useRemoveIcon = false,
}: {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  initialSaved?: boolean;
  revalidate?: string[];
  className?: string;
  filledLabel?: string;
  emptyLabel?: string;
  compact?: boolean;
  useRemoveIcon?: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setSaved(initialSaved);
  }, [initialSaved]);

  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (
        e as CustomEvent<{ tmdbId: number; mediaType: 'movie' | 'tv'; saved: boolean }>
      ).detail;
      if (detail && detail.tmdbId === tmdbId && detail.mediaType === mediaType) {
        setSaved(detail.saved);
      }
    };
    window.addEventListener(WATCHLIST_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(WATCHLIST_CHANGE_EVENT, onChange);
  }, [tmdbId, mediaType]);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const previous = saved;
    const optimisticNext = !previous;
    setSaved(optimisticNext);

    window.dispatchEvent(
      new CustomEvent(WATCHLIST_CHANGE_EVENT, {
        detail: { tmdbId, mediaType, saved: optimisticNext },
      })
    );

    startTransition(async () => {
      try {
        const result = await toggleWatchlist({
          tmdbId,
          mediaType,
          revalidate,
        });

        setSaved(result.saved);
        window.dispatchEvent(
          new CustomEvent(WATCHLIST_CHANGE_EVENT, {
            detail: { tmdbId, mediaType, saved: result.saved },
          })
        );
        router.refresh();
      } catch {
        setSaved(previous);
        window.dispatchEvent(
          new CustomEvent(WATCHLIST_CHANGE_EVENT, {
            detail: { tmdbId, mediaType, saved: previous },
          })
        );
      }
    });
  };

  const SavedIcon = useRemoveIcon ? X : Check;

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        aria-label={saved ? 'Remove from watchlist' : 'Add to watchlist'}
        className={
          className ||
          'inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-white/10 font-bold text-white transition hover:bg-white/20 active:scale-95 disabled:opacity-60'
        }
      >
        {saved ? <SavedIcon size={17} /> : <Plus size={18} />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className={
        className ||
        'inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-7 py-3 font-bold text-white transition hover:bg-white/20 active:scale-95 disabled:opacity-60'
      }
    >
      {saved ? <SavedIcon size={17} /> : <Plus size={18} />}
      <span>{saved ? filledLabel : emptyLabel}</span>
    </button>
  );
}