'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { MonitorPlay, Tv, Film, LoaderCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  buildPlayerUrl,
  getProviderLabel,
  type MediaType as CoreMediaType,
} from '@/lib/player';
import { AmbientBackdrop } from '@/components/ambient-backdrop';

type Provider = 'vidsrc' | 'vidfast';
type MediaType = CoreMediaType;

const PROVIDERS: Provider[] = ['vidsrc', 'vidfast'];

type WatchPlayerProps = {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  season?: number;
  episode?: number;
  episodeCount?: number;
  backdropUrl?: string | null;
  initialProvider?: Provider;
  initialProgressSeconds?: number;
};

type PlayerEventPayload = {
  event?: 'timeupdate' | 'play' | 'pause' | 'ended' | 'seeked' | string;
  currentTime?: number;
  duration?: number;
  progress?: number;
  season?: number | string | null;
  episode?: number | string | null;
  server?: string | null;
};

type ProgressSnapshot = {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  seasonNumber: number | null;
  episodeNumber: number | null;
  providerKey: Provider;
  serverKey: string | null;
  progressSeconds: number;
  durationSeconds: number;
  progressPercent: number;
  status: 'playing' | 'paused' | 'completed';
};

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function buildEpisodeNumbers(max = 20) {
  const count = Math.max(1, Math.floor(max));
  return Array.from({ length: count }, (_, i) => i + 1);
}

function isAllowedPlayerOrigin(origin: string, provider: Provider) {
  try {
    const { protocol, hostname } = new URL(origin);
    if (protocol !== 'https:') return false;

    if (provider === 'vidfast') {
      return hostname === 'vidfast.vc' || hostname.endsWith('.vidfast.vc');
    }

    return (
      hostname === 'vsembed.ru' ||
      hostname.endsWith('.vsembed.ru') ||
      hostname === 'vidsrc.cc' ||
      hostname.endsWith('.vidsrc.cc') ||
      hostname === 'vidfast.vc' ||
      hostname.endsWith('.vidfast.vc')
    );
  } catch {
    return false;
  }
}

function normalizePlayerPayload(parsed: any): PlayerEventPayload | null {
  if (!parsed || typeof parsed !== 'object') return null;

  // vsembed.ru / VidSrc format:
  // { type: 'PLAYER_EVENT', data: { player_progress, player_duration, player_status, player_info, quality } }
  if (parsed.type === 'PLAYER_EVENT' && parsed.data && typeof parsed.data === 'object') {
    const inner = parsed.data;
    const status = String(inner.player_status ?? '').toLowerCase();
    const mappedEvent =
      status === 'ended'
        ? 'ended'
        : status === 'paused' || status === 'pause'
        ? 'pause'
        : status === 'playing' || status === 'play'
        ? 'timeupdate'
        : typeof inner.event === 'string'
        ? inner.event
        : 'timeupdate';

    const progressSeconds = Number(
      inner.player_progress ?? inner.currentTime ?? 0
    );
    const durationSeconds = Number(
      inner.player_duration ?? inner.duration ?? 0
    );
    const progressPercent =
      durationSeconds > 0 && Number.isFinite(progressSeconds)
        ? clampNumber((progressSeconds / durationSeconds) * 100, 0, 100)
        : undefined;

    const info = inner.player_info && typeof inner.player_info === 'object'
      ? inner.player_info
      : null;

    return {
      event: mappedEvent,
      currentTime: Number.isFinite(progressSeconds) ? progressSeconds : 0,
      duration: Number.isFinite(durationSeconds) ? durationSeconds : 0,
      progress: progressPercent,
      season: info?.season ?? inner.season ?? null,
      episode: info?.episode ?? inner.episode ?? null,
      server: inner.quality?.label ?? inner.server ?? null,
    };
  }

  if (typeof parsed.event === 'string') {
    return parsed as PlayerEventPayload;
  }

  return null;
}

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function sendProgressBeacon(payload: ProgressSnapshot) {
  const body = JSON.stringify(payload);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/watch/progress', blob);
      if (sent) return;
    }
  } catch {
    // fallback to keepalive fetch
  }

  void fetch('/api/watch/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body,
  }).catch(() => {});
}

export function WatchPlayer({
  tmdbId,
  mediaType,
  title,
  season = 1,
  episode = 1,
  episodeCount = 20,
  backdropUrl = null,
  initialProvider = 'vidsrc',
  initialProgressSeconds = 0,
}: WatchPlayerProps) {
  const router = useRouter();
  const [provider, setProvider] = useState<Provider>(initialProvider);
  const [activeSeason, setActiveSeason] = useState(season);
  const [activeEpisode, setActiveEpisode] = useState(episode);
  const [playerEvent, setPlayerEvent] = useState<PlayerEventPayload | null>(null);
  const [isFrameLoading, setIsFrameLoading] = useState(true);
  const playerShellRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasSeenPlaybackRef = useRef(false);
  const lastProgressSendRef = useRef<number>(0);
  const lastEpisodeRef = useRef<{ season: number | null; episode: number | null } | null>(null);
  const advancedForEpisodeRef = useRef<string | null>(null);
  const seededEntryRef = useRef<string | null>(null);
  const latestSnapshotRef = useRef<ProgressSnapshot | null>(null);

  useEffect(() => {
    setProvider(initialProvider);
  }, [initialProvider]);

  useEffect(() => {
    setActiveSeason(season);
    setActiveEpisode(episode);
    advancedForEpisodeRef.current = null;
  }, [season, episode]);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    };
  }, []);

  const src = useMemo(() => {
    return buildPlayerUrl({
      provider,
      mediaType,
      tmdbId,
      season: activeSeason,
      episode: activeEpisode,
      autoplay: true,
      subtitleLanguage: 'en',
      startAt: initialProgressSeconds,
    });
  }, [provider, tmdbId, mediaType, activeSeason, activeEpisode, initialProgressSeconds]);

  const focusIframe = () => {
    try {
      iframeRef.current?.focus();
    } catch {
      // ignore
    }
  };

  const syncEpisodeUrl = useCallback(
    (nextSeason: number, nextEpisode: number) => {
      setActiveSeason(nextSeason);
      setActiveEpisode(nextEpisode);
      router.replace(
        `/watch/tv/${tmdbId}?season=${nextSeason}&episode=${nextEpisode}&provider=${provider}`,
        { scroll: false }
      );
    },
    [provider, router, tmdbId]
  );

  const handleSelectProvider = (nextProvider: Provider) => {
    setProvider(nextProvider);

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('provider', nextProvider);
      window.history.replaceState(null, '', url.toString());
    }

    void fetch('/api/watch/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ preferredProvider: nextProvider }),
    }).catch(() => {});
  };

  useEffect(() => {
    setIsFrameLoading(true);
    setPlayerEvent(null);
    hasSeenPlaybackRef.current = false;
    lastProgressSendRef.current = 0;
    advancedForEpisodeRef.current = null;
  }, [src]);

  // Seed Continue Watching immediately when opening a movie/episode so it appears
  // even if the embed provider does not emit timeupdate postMessage events.
  useEffect(() => {
    const entryKey = `${mediaType}:${tmdbId}:${mediaType === 'tv' ? `${activeSeason}:${activeEpisode}` : 'movie'}`;
    if (seededEntryRef.current === entryKey) return;
    seededEntryRef.current = entryKey;

    const seedSeconds = Math.max(0, Math.floor(Number(initialProgressSeconds || 0)));
    const seedSnapshot: ProgressSnapshot = {
      tmdbId,
      mediaType,
      title,
      seasonNumber: mediaType === 'tv' ? activeSeason : null,
      episodeNumber: mediaType === 'tv' ? activeEpisode : null,
      providerKey: provider,
      serverKey: null,
      progressSeconds: seedSeconds,
      durationSeconds: 0,
      progressPercent: 0,
      status: 'playing',
    };

    latestSnapshotRef.current = seedSnapshot;

    void fetch('/api/watch/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(seedSnapshot),
    }).catch(() => {});
  }, [tmdbId, mediaType, title, activeSeason, activeEpisode, provider, initialProgressSeconds]);

  // Flush the latest known progress snapshot when the app is minimized, backgrounded, or closed.
  useEffect(() => {
    const flushLatestProgress = () => {
      const snapshot = latestSnapshotRef.current;
      if (!snapshot) return;
      sendProgressBeacon(snapshot);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushLatestProgress();
      }
    };

    window.addEventListener('pagehide', flushLatestProgress);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pagehide', flushLatestProgress);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (!isAllowedPlayerOrigin(event.origin, provider)) {
        return;
      }

      const raw = event.data;
      if (!raw) return;

      let parsed: any = null;
      if (typeof raw === 'string') {
        try {
          parsed = JSON.parse(raw);
        } catch {
          return;
        }
      } else if (typeof raw === 'object') {
        parsed = raw;
      }

      const payload = normalizePlayerPayload(parsed);
      if (!payload?.event) return;

      const trackedEvents = new Set([
        'timeupdate',
        'play',
        'pause',
        'ended',
        'seeked',
        'episodeChanged',
      ]);
      if (!trackedEvents.has(payload.event)) return;

      setPlayerEvent(payload);

      if (
        payload.event === 'play' ||
        (payload.event === 'timeupdate' && Number(payload.currentTime ?? 0) > 0)
      ) {
        hasSeenPlaybackRef.current = true;
      }
    };

    window.addEventListener('message', handler);
    return () => {
      window.removeEventListener('message', handler);
    };
  }, [provider]);

  useEffect(() => {
    if (!playerEvent) return;

    const progressSeconds = Math.max(
      0,
      Math.floor(Number(playerEvent.currentTime ?? 0))
    );
    const durationSeconds = Math.max(
      0,
      Math.floor(Number(playerEvent.duration ?? 0))
    );

    const calculatedPercent =
      durationSeconds > 0
        ? clampNumber((progressSeconds / durationSeconds) * 100, 0, 100)
        : 0;

    const progressPercent = Number(
      clampNumber(
        Number(playerEvent.progress ?? calculatedPercent),
        0,
        100
      ).toFixed(2)
    );

    const isNearComplete = progressPercent >= 99 || playerEvent.event === 'ended';
    const isCompletion = playerEvent.event === 'ended' || progressPercent >= 95;
    const status: 'playing' | 'paused' | 'completed' = isCompletion
      ? 'completed'
      : playerEvent.event === 'pause'
      ? 'paused'
      : 'playing';

    const effectiveSeason =
      mediaType === 'tv'
        ? parsePositiveInt(playerEvent.season) ?? activeSeason
        : null;

    const effectiveEpisode =
      mediaType === 'tv'
        ? parsePositiveInt(playerEvent.episode) ?? activeEpisode
        : null;

    const snapshot: ProgressSnapshot = {
      tmdbId,
      mediaType,
      title,
      seasonNumber: effectiveSeason,
      episodeNumber: effectiveEpisode,
      providerKey: provider,
      serverKey: playerEvent?.server ?? null,
      progressSeconds,
      durationSeconds,
      progressPercent,
      status,
    };

    latestSnapshotRef.current = snapshot;

    if (
      mediaType === 'tv' &&
      provider !== 'vidsrc' &&
      effectiveSeason !== null &&
      effectiveEpisode !== null &&
      isNearComplete &&
      effectiveEpisode < episodeCount
    ) {
      const episodeKey = `${effectiveSeason}:${effectiveEpisode}`;
      if (advancedForEpisodeRef.current !== episodeKey) {
        advancedForEpisodeRef.current = episodeKey;
        syncEpisodeUrl(effectiveSeason, effectiveEpisode + 1);
      }
    }

    const lastEp = lastEpisodeRef.current;
    const isNewEpisode =
      mediaType === 'tv' &&
      (lastEp?.season !== effectiveSeason || lastEp?.episode !== effectiveEpisode);

    if (isNewEpisode) {
      lastProgressSendRef.current = 0;
    }
    lastEpisodeRef.current = { season: effectiveSeason, episode: effectiveEpisode };

    const isImmediateSync = isCompletion || playerEvent.event === 'pause';
    const now = Date.now();
    const tooSoon = !isImmediateSync && now - lastProgressSendRef.current < 10_000;

    if (tooSoon) {
      return;
    }

    lastProgressSendRef.current = now;

    void fetch('/api/watch/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(snapshot),
    }).catch(() => {});
  }, [
    playerEvent,
    tmdbId,
    mediaType,
    title,
    activeSeason,
    activeEpisode,
    episodeCount,
    provider,
    syncEpisodeUrl,
  ]);

  return (
    <div className="space-y-6">
      <div className="rounded-[28px] border border-white/10 bg-black/80 p-5 backdrop-blur-2xl">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_18px_rgba(239,68,68,0.95)]" />
              <span className="text-xs font-bold uppercase tracking-[0.28em] text-red-400">
                Strema Player
              </span>
            </div>

            <h1 className="mt-3 text-3xl font-black tracking-tight text-white">
              {title}
            </h1>

            <div className="num-tabular mt-3 flex flex-wrap items-center gap-3 text-sm text-gray-400">
              <span className="inline-flex items-center gap-1.5">
                {mediaType === 'movie' ? <Film size={15} /> : <Tv size={15} />}
                {mediaType === 'movie'
                  ? 'Movie'
                  : `Season ${activeSeason} · Episode ${activeEpisode}`}
              </span>

              <span className="h-1 w-1 rounded-full bg-gray-600" />

              <span className="inline-flex items-center gap-1.5">
                <MonitorPlay size={15} />
                {getProviderLabel(provider)}
              </span>
            </div>

            {/* Provider Switcher */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[0.65rem] font-semibold uppercase tracking-[0.22em] text-gray-400">
                Source
              </span>
              {PROVIDERS.map((item) => {
                const active = provider === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handleSelectProvider(item)}
                    className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-red-500 text-white shadow-[0_8px_22px_rgba(239,68,68,0.45)]'
                        : 'border border-white/10 bg-white/5 text-gray-300 hover:bg-white/10'
                    }`}
                  >
                    {getProviderLabel(item)}
                  </button>
                );
              })}
            </div>

            {mediaType === 'tv' && provider === 'vidsrc' && (
              <p className="mt-3 text-sm text-gray-400">
                VidSrc does not report episode changes back to Strema—use the pills above to switch or sync episodes.
              </p>
            )}

            {mediaType === 'tv' && (
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[0.65rem] font-semibold uppercase tracking-[0.22em] text-gray-400">
                    Episodes · Season {activeSeason}
                  </span>
                  <span className="num-tabular rounded-full bg-white/10 px-3 py-1 text-[0.7rem] font-semibold text-gray-100">
                    Current: E{activeEpisode}
                  </span>
                </div>

                <div className="flex gap-2 overflow-x-auto pb-2 pt-1 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-white/10">
                  {buildEpisodeNumbers(episodeCount).map((ep) => {
                    const active = ep === activeEpisode;

                    return (
                      <Link
                        key={ep}
                        href={`/watch/tv/${tmdbId}?season=${activeSeason}&episode=${ep}&provider=${provider}`}
                        onClick={() => {
                          setActiveEpisode(ep);
                          advancedForEpisodeRef.current = null;
                        }}
                        className={`num-tabular scroll-mx-2 flex-shrink-0 rounded-full px-3 py-1.5 text-[0.7rem] font-semibold transition ${
                          active
                            ? 'bg-red-500 text-white shadow-[0_8px_22px_rgba(239,68,68,0.45)]'
                            : 'border border-white/10 bg-white/5 text-gray-300 hover:bg-white/10'
                        }`}
                      >
                        E{ep}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Player Shell with Ambient Theater Bias Lighting */}
      <div className="relative">
        <AmbientBackdrop imageUrl={backdropUrl} />

        <div
          ref={playerShellRef}
          className="group relative overflow-hidden rounded-[34px] border border-white/10 bg-black shadow-[0_30px_100px_rgba(0,0,0,0.85)]"
          onClick={focusIframe}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-32 bg-gradient-to-b from-black/90 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-32 bg-gradient-to-t from-black/90 to-transparent" />

          <div className="pointer-events-none absolute left-5 top-5 z-30 flex items-center gap-3">
            <div className="h-3 w-3 rounded-full bg-red-500 shadow-[0_0_18px_rgba(239,68,68,0.9)]" />
            <span className="hidden text-sm font-bold tracking-[0.28em] text-white md:inline-block">
              STREMA
            </span>
          </div>

          <div className="relative aspect-video w-full bg-black">
            <iframe
              ref={iframeRef}
              key={`${provider}-${mediaType}-${tmdbId}-${activeSeason}-${activeEpisode}`}
              src={src}
              title={`${title} player`}
              className="absolute inset-0 h-full w-full border-0"
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              tabIndex={0}
              onLoad={() => {
                setIsFrameLoading(false);
                if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
                focusTimerRef.current = setTimeout(() => {
                  focusIframe();
                }, 150);
              }}
            />
          </div>

          {isFrameLoading && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm">
              <div className="rounded-2xl border border-white/10 bg-black/70 px-6 py-5 text-center backdrop-blur-xl">
                <LoaderCircle
                  className="mx-auto mb-3 animate-spin text-red-400"
                  size={28}
                />
                <p className="text-sm font-medium text-white">Loading player...</p>
                <p className="mt-1 text-xs text-gray-400">
                  Initializing {getProviderLabel(provider)}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}