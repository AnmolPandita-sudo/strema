'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Play, Plus, Volume2, VolumeX, X } from 'lucide-react';
import { removeContinueWatching } from '@/app/actions/continue-watching';
import { toggleWatchlist } from '@/app/actions/watchlist';
import { WATCHLIST_CHANGE_EVENT } from '@/components/watchlist-button';
import { getBackdropUrl, getPosterUrl, getReleaseDate, getTitle, TmdbMovie } from '@/lib/tmdb';

const trailerCache = new Map<string, string | null>();
const savedCache = new Map<string, boolean>();
const removedCwCache = new Map<string, boolean>();
const PREVIEW_EVENT = 'strema:active-preview';
export const CW_CHANGE_EVENT = 'strema:continue-watching-change';
const CARD_FONT =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const buildPreviewUrl = (key: string) => {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const params = new URLSearchParams({
    autoplay: '1',
    mute: '1',
    controls: '0',
    rel: '0',
    playsinline: '1',
    enablejsapi: '1',
    iv_load_policy: '3',
    cc_load_policy: '0',
    fs: '0',
    disablekb: '1',
    ...(origin ? { origin } : {}),
  });
  return `https://www.youtube-nocookie.com/embed/${key}?${params.toString()}`;
};

type MediaCardItem = TmdbMovie & {
  media_type?: 'movie' | 'tv';
  trailerKey?: string | null;
  season?: number | null;
  episode?: number | null;
  progress?: number | null;
};

export function MediaCard({
  item,
  href,
  rank,
  mediaType = 'Movie',
  watchlistMode = false,
  disablePreview = false,
  continueWatchingMode = false,
}: {
  item: MediaCardItem;
  href: string;
  rank?: number;
  mediaType?: 'Movie' | 'TV Show';
  watchlistMode?: boolean;
  disablePreview?: boolean;
  continueWatchingMode?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isHovered, setIsHovered] = useState(false);
  const [portalRect, setPortalRect] = useState<{
    top: number;
    left: number;
    centered?: boolean;
  } | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [trailerKey, setTrailerKey] = useState<string | null>(item.trailerKey ?? null);
  const [isTouch, setIsTouch] = useState(false);

  const type = item.media_type === 'tv' ? 'tv' : 'movie';
  const cacheKey = `${type}:${item.id}`;
  const cardId = `${cacheKey}:${rank ?? 'x'}`;

  const [saved, setSaved] = useState<boolean>(() => {
    if (savedCache.has(cacheKey)) return savedCache.get(cacheKey)!;
    return watchlistMode;
  });
  const [removed, setRemoved] = useState<boolean>(
    () => removedCwCache.get(cacheKey) ?? false
  );
  const [isRemoving, setIsRemoving] = useState(false);

  const cardRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  const title = getTitle(item);
  const year = getReleaseDate(item) ? new Date(getReleaseDate(item)!).getFullYear() : '—';
  const rating = item.vote_average ? item.vote_average.toFixed(1) : '0.0';
  const canPreview = !continueWatchingMode && !disablePreview;

  const playHref =
    type === 'tv'
      ? `/watch/tv/${item.id}?season=${Number(item.season ?? 1)}&episode=${Number(item.episode ?? 1)}`
      : `/watch/movie/${item.id}`;

  const backdropSrc = item.backdrop_path
    ? getBackdropUrl(item.backdrop_path, 'w780')
    : getPosterUrl(item.poster_path, 'w500');

  useEffect(() => {
    if (watchlistMode) {
      savedCache.set(cacheKey, true);
      setSaved(true);
    }
  }, [cacheKey, watchlistMode]);

  useEffect(() => {
    const onWatchlistChange = (e: Event) => {
      const detail = (
        e as CustomEvent<{ tmdbId: number; mediaType: 'movie' | 'tv'; saved: boolean }>
      ).detail;
      if (detail && detail.tmdbId === item.id && detail.mediaType === type) {
        savedCache.set(cacheKey, detail.saved);
        setSaved(detail.saved);
      }
    };
    window.addEventListener(WATCHLIST_CHANGE_EVENT, onWatchlistChange);
    return () => window.removeEventListener(WATCHLIST_CHANGE_EVENT, onWatchlistChange);
  }, [cacheKey, item.id, type]);

  useEffect(() => {
    if (!continueWatchingMode) return;
    const onCwChange = (e: Event) => {
      const detail = (
        e as CustomEvent<{ tmdbId: number; mediaType: 'movie' | 'tv'; removed: boolean }>
      ).detail;
      if (detail && detail.tmdbId === item.id && detail.mediaType === type) {
        removedCwCache.set(cacheKey, detail.removed);
        setRemoved(detail.removed);
        if (detail.removed) setIsRemoving(false);
      }
    };
    window.addEventListener(CW_CHANGE_EVENT, onCwChange);
    return () => window.removeEventListener(CW_CHANGE_EVENT, onCwChange);
  }, [continueWatchingMode, cacheKey, item.id, type]);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    timers.current.push(id);
    return id;
  }, []);

  const closePreview = useCallback(
    (immediate = false) => {
      clearTimers();
      setIsVisible(false);
      setIsVideoReady(false);
      setIsMuted(true);
      if (immediate) setPortalRect(null);
      else schedule(() => setPortalRect(null), 200);
    },
    [clearTimers, schedule]
  );

  useEffect(() => {
    setIsTouch(window.matchMedia('(hover: none)').matches);
    return clearTimers;
  }, [clearTimers]);

  useEffect(() => {
    if (!portalRect) return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => setIsVisible(true));
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [portalRect]);

  useEffect(() => {
    if (!portalRect) return;
    const onOther = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== cardId) closePreview(true);
    };
    const onScroll = () => {
      if (!portalRect.centered) closePreview(true);
    };
    window.addEventListener(PREVIEW_EVENT, onOther);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener(PREVIEW_EVENT, onOther);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [portalRect, cardId, closePreview]);

  useEffect(() => {
    if (!portalRect || !trailerKey) return;
    let revealed = false;

    const onMessage = (e: MessageEvent) => {
      if (
        (e.origin !== 'https://www.youtube-nocookie.com' &&
          e.origin !== 'https://www.youtube.com') ||
        (iframeRef.current?.contentWindow && e.source !== iframeRef.current.contentWindow)
      ) {
        return;
      }
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        const state =
          data?.event === 'infoDelivery'
            ? data?.info?.playerState
            : data?.event === 'onStateChange'
            ? data?.info
            : null;

        if (state === 1 && !revealed) {
          revealed = true;
          schedule(() => setIsVideoReady(true), 1500);
        } else if (state === 0) {
          setIsVideoReady(false);
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [portalRect, trailerKey, schedule]);

  const prefetchTrailer = useCallback(async () => {
    if (trailerKey) return;
    if (trailerCache.has(cacheKey)) {
      setTrailerKey(trailerCache.get(cacheKey) ?? null);
      return;
    }
    try {
      const res = await fetch(`/api/trailer?type=${type}&id=${item.id}`);
      if (!res.ok) return;
      const { key = null } = (await res.json()) as { key?: string | null };
      trailerCache.set(cacheKey, key);
      setTrailerKey(key);
    } catch {
      // keep backdrop
    }
  }, [trailerKey, cacheKey, type, item.id]);

  const handleMouseEnter = () => {
    setIsHovered(true);
    if (!canPreview || isTouch) return;
    clearTimers();
    void prefetchTrailer();
    schedule(() => {
      const rect = cardRef.current?.getBoundingClientRect();
      if (!rect) return;
      const left = Math.max(
        20,
        Math.min(rect.left + rect.width / 2 - 165, window.innerWidth - 350)
      );
      const top = Math.max(20, rect.top - 26);
      window.dispatchEvent(new CustomEvent(PREVIEW_EVENT, { detail: cardId }));
      setPortalRect({ top, left });
    }, 300);
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    if (isTouch) return;
    clearTimers();
    schedule(() => closePreview(), 140);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!canPreview || !isTouch) return;
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    longPressTriggeredRef.current = false;
    clearTimers();
    void prefetchTrailer();

    schedule(() => {
      longPressTriggeredRef.current = true;
      window.dispatchEvent(new CustomEvent(PREVIEW_EVENT, { detail: cardId }));
      setPortalRect({ top: 0, left: 0, centered: true });
    }, 420);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touch = e.touches[0];
    const dx = Math.abs(touch.clientX - touchStartRef.current.x);
    const dy = Math.abs(touch.clientY - touchStartRef.current.y);
    if (dx > 10 || dy > 10) {
      clearTimers();
      touchStartRef.current = null;
    }
  };

  const handleTouchEnd = () => {
    clearTimers();
    touchStartRef.current = null;
  };

  const handleCardClickCapture = (e: React.MouseEvent) => {
    if (longPressTriggeredRef.current) {
      e.preventDefault();
      e.stopPropagation();
      longPressTriggeredRef.current = false;
    }
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !isMuted;
    setIsMuted(next);
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func: next ? 'mute' : 'unMute', args: [] }),
      '*'
    );
  };

  const handlePlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    closePreview(true);
    router.push(playHref);
  };

  const handleWatchlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    clearTimers();
    setIsVisible(true);

    const previous = saved;
    const next = !previous;
    savedCache.set(cacheKey, next);
    setSaved(next);

    window.dispatchEvent(
      new CustomEvent(WATCHLIST_CHANGE_EVENT, {
        detail: { tmdbId: item.id, mediaType: type, saved: next },
      })
    );

    startTransition(async () => {
      try {
        const res = await toggleWatchlist({ tmdbId: item.id, mediaType: type });
        const confirmed = typeof res?.saved === 'boolean' ? res.saved : next;
        savedCache.set(cacheKey, confirmed);
        setSaved(confirmed);
        window.dispatchEvent(
          new CustomEvent(WATCHLIST_CHANGE_EVENT, {
            detail: { tmdbId: item.id, mediaType: type, saved: confirmed },
          })
        );
      } catch {
        savedCache.set(cacheKey, previous);
        setSaved(previous);
        window.dispatchEvent(
          new CustomEvent(WATCHLIST_CHANGE_EVENT, {
            detail: { tmdbId: item.id, mediaType: type, saved: previous },
          })
        );
      }
    });
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isRemoving || removed) return;

    const previous = removed;
    setIsRemoving(true);

    startTransition(async () => {
      try {
        await removeContinueWatching({
          tmdbId: item.id,
          mediaType: type,
        });
        removedCwCache.set(cacheKey, true);
        setRemoved(true);
        setIsRemoving(false);
        window.dispatchEvent(
          new CustomEvent(CW_CHANGE_EVENT, {
            detail: { tmdbId: item.id, mediaType: type, removed: true },
          })
        );
      } catch {
        setIsRemoving(false);
        removedCwCache.set(cacheKey, previous);
        setRemoved(previous);
        window.dispatchEvent(
          new CustomEvent(CW_CHANGE_EVENT, {
            detail: { tmdbId: item.id, mediaType: type, removed: previous },
          })
        );
      }
    });
  };

  if (continueWatchingMode && removed) {
    return null;
  }

  const previewUrl = portalRect && trailerKey ? buildPreviewUrl(trailerKey) : null;
  const overlayVisible = isTouch || (isHovered && !canPreview);

  return (
    <>
      <div
        ref={cardRef}
        style={{ fontFamily: CARD_FONT }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onClickCapture={handleCardClickCapture}
        onContextMenu={(e) => {
          if (isTouch && canPreview) e.preventDefault();
        }}
        className={`select-none overflow-hidden rounded-[18px] border border-white/12 bg-[#14161c] shadow-[0_18px_50px_rgba(0,0,0,0.45)] transition-all duration-200 ${
          isHovered ? '-translate-y-1 border-white/20' : 'translate-y-0'
        } ${isRemoving ? 'pointer-events-none scale-[0.98] opacity-35 saturate-50' : 'opacity-100'}`}
      >
        <div className="relative">
          <Link href={href} aria-label={title} className="block">
            <div className="relative aspect-[0.72/1] overflow-hidden bg-black">
              {typeof rank === 'number' && (
                <div className="absolute left-0 top-0 z-10 rounded-br-[14px] bg-[#e53935] px-2 pb-2.5 pt-2 text-[0.7rem] font-extrabold leading-none tracking-wide text-white shadow-[0_10px_25px_rgba(229,57,53,0.25)]">
                  TOP
                  <br />
                  {String(rank).padStart(2, '0')}
                </div>
              )}

              <img
                src={getPosterUrl(item.poster_path, 'w500')}
                alt={title}
                className="block h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#14161c]" />
            </div>
          </Link>

          <div
            className={`absolute inset-x-3 bottom-3 z-20 flex items-center justify-between gap-2.5 transition-all duration-200 ${
              overlayVisible
                ? 'pointer-events-auto translate-y-0 opacity-100'
                : 'pointer-events-none translate-y-2.5 opacity-0'
            }`}
          >
            {continueWatchingMode ? (
              <>
                <button
                  type="button"
                  onClick={handlePlay}
                  aria-label={`Play ${title}`}
                  className="inline-flex h-9 min-w-[86px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-bold text-[#0b1020] shadow-lg"
                >
                  <Play size={15} fill="currentColor" />
                  <span>Play</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemove}
                  disabled={isPending || isRemoving}
                  aria-label={`Remove ${title} from continue watching`}
                  className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-white/25 bg-[#0a0c12]/75 text-white backdrop-blur-md disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <X size={16} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handlePlay}
                  aria-label={`Play ${title}`}
                  className="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-white text-[#0b1020] shadow-lg"
                >
                  <Play size={16} fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={handleWatchlist}
                  disabled={isPending}
                  aria-label={
                    saved ? `Remove ${title} from watchlist` : `Add ${title} to watchlist`
                  }
                  className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-white/25 bg-[#0a0c12]/75 text-white backdrop-blur-md disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saved ? <X size={16} /> : <Plus size={16} />}
                </button>
              </>
            )}
          </div>
        </div>

        <Link href={href} className="grid gap-1.5 p-3 pt-2">
          <h3 className="line-clamp-1 text-sm font-bold leading-snug text-[#f5f5f7]">
            {title}
          </h3>
          <div className="flex items-center justify-between gap-1.5 text-[0.72rem] font-semibold text-[#f5f7fb]/70">
            <span className="font-bold text-[#46d369]">★ {rating}</span>
            <span>{year}</span>
            <span className="rounded border border-white/25 px-1.5 py-0.5 text-[0.64rem] leading-none text-[#f5f7fb]/85">
              {mediaType}
            </span>
          </div>
        </Link>
      </div>

      {portalRect &&
        createPortal(
          <>
            {portalRect.centered && (
              <div
                onClick={() => closePreview()}
                className={`fixed inset-0 z-[9998] bg-black/70 backdrop-blur-sm transition-opacity duration-200 ${
                  isVisible ? 'opacity-100' : 'opacity-0'
                }`}
              />
            )}

            <div
              style={
                portalRect.centered
                  ? { fontFamily: CARD_FONT }
                  : { top: portalRect.top, left: portalRect.left, fontFamily: CARD_FONT }
              }
              onMouseEnter={() => {
                if (portalRect.centered) return;
                clearTimers();
                setIsVisible(true);
              }}
              onMouseLeave={() => {
                if (!portalRect.centered) closePreview();
              }}
              className={`fixed z-[9999] overflow-hidden rounded-[18px] border border-white/12 bg-[#14161c] shadow-[0_28px_80px_rgba(0,0,0,0.85)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                portalRect.centered
                  ? 'left-1/2 top-1/2 w-[min(92vw,360px)] -translate-x-1/2 -translate-y-1/2'
                  : 'w-[330px]'
              } ${
                isVisible
                  ? 'pointer-events-auto scale-100 opacity-100'
                  : 'pointer-events-none scale-90 opacity-0'
              }`}
            >
              <div className="relative aspect-video w-full overflow-hidden bg-black">
                <img
                  src={backdropSrc}
                  alt={title}
                  className="block h-full w-full object-cover"
                />

                {previewUrl && (
                  <div
                    className={`pointer-events-none absolute inset-0 z-10 overflow-hidden transition-opacity duration-700 ${
                      isVideoReady ? 'opacity-100' : 'opacity-0'
                    }`}
                  >
                    <iframe
                      ref={iframeRef}
                      src={previewUrl}
                      title={`${title} preview`}
                      allow="autoplay; encrypted-media; picture-in-picture"
                      className="pointer-events-none absolute left-0 top-1/2 h-[300%] w-full -translate-y-1/2 border-0"
                      onLoad={() => {
                        const ping = () =>
                          iframeRef.current?.contentWindow?.postMessage(
                            JSON.stringify({ event: 'listening' }),
                            '*'
                          );
                        ping();
                        schedule(ping, 250);
                        schedule(ping, 600);
                      }}
                    />
                  </div>
                )}

                <div className="pointer-events-none absolute inset-0 z-20 bg-gradient-to-b from-transparent via-transparent to-[#14161c]" />

                {portalRect.centered && (
                  <button
                    type="button"
                    onClick={() => closePreview()}
                    aria-label="Close preview"
                    className="absolute right-3 top-3 z-30 grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-white/25 bg-[#0a0c12]/70 text-white backdrop-blur-md"
                  >
                    <X size={15} />
                  </button>
                )}

                {isVideoReady && previewUrl && (
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={isMuted ? 'Unmute preview' : 'Mute preview'}
                    className="absolute bottom-3 right-3 z-30 grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-white/25 bg-[#0a0c12]/65 text-white backdrop-blur-md"
                  >
                    {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                )}
              </div>

              <div className="grid gap-2.5 p-3.5 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePlay}
                      aria-label={`Play ${title}`}
                      className="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-white text-[#0b1020]"
                    >
                      <Play size={16} fill="currentColor" />
                    </button>
                    <button
                      type="button"
                      onClick={handleWatchlist}
                      disabled={isPending}
                      aria-label={
                        saved ? `Remove ${title} from watchlist` : `Add ${title} to watchlist`
                      }
                      className="grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-white/25 bg-white/5 text-white"
                    >
                      {saved ? <X size={16} /> : <Plus size={16} />}
                    </button>
                  </div>

                  <Link
                    href={href}
                    onClick={() => closePreview(true)}
                    aria-label={`More info about ${title}`}
                    className="grid h-9 w-9 place-items-center rounded-full border border-white/25 bg-white/5 text-white"
                  >
                    <ChevronDown size={17} />
                  </Link>
                </div>

                <Link href={href} onClick={() => closePreview(true)}>
                  <h4 className="line-clamp-1 text-base font-bold text-[#f5f5f7]">
                    {title}
                  </h4>
                </Link>

                <div className="flex items-center gap-2.5 text-xs font-semibold text-[#f5f7fb]/70">
                  <span className="font-bold text-[#46d369]">★ {rating}</span>
                  <span>{year}</span>
                  <span className="rounded border border-white/25 px-1.5 py-0.5 text-[0.68rem] text-[#f5f7fb]/85">
                    {mediaType}
                  </span>
                </div>

                {item.overview && (
                  <p className="line-clamp-3 text-xs leading-relaxed text-[#f5f7fb]/65">
                    {item.overview}
                  </p>
                )}
              </div>
            </div>
          </>,
          document.body
        )}
    </>
  );
}