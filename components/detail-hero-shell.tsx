'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Volume2, VolumeX } from 'lucide-react';
import { HeroTopControls } from '@/components/hero-top-controls';

type DetailHeroShellProps = {
  imageSrc: string;
  imageAlt: string;
  trailerUrl?: string | null;
  trailerDelayMs?: number;
  children: React.ReactNode;
};

function extractYouTubeVideoId(url?: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      return parsed.pathname.replace(/^\/+/, '').split('/')[0] || null;
    }
    if (parsed.pathname.includes('/embed/')) {
      return parsed.pathname.split('/embed/')[1]?.split(/[/?#]/)[0] || null;
    }
    return parsed.searchParams.get('v');
  } catch {
    return null;
  }
}

function buildHeroTrailerSrc(videoId: string, origin?: string) {
  const params = new URLSearchParams({
    autoplay: '1',
    mute: '1',
    controls: '0',
    rel: '0',
    playsinline: '1',
    enablejsapi: '1',
    loop: '1',
    playlist: videoId,
    iv_load_policy: '3',
    cc_load_policy: '0',
    fs: '0',
    disablekb: '1',
    modestbranding: '1',
  });
  if (origin) params.set('origin', origin);
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

export function DetailHeroShell({
  imageSrc,
  imageAlt,
  trailerUrl,
  trailerDelayMs = 2200,
  children,
}: DetailHeroShellProps) {
  const [muted, setMuted] = useState(true);
  const [shouldMountTrailer, setShouldMountTrailer] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [origin, setOrigin] = useState<string | undefined>(undefined);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const videoId = useMemo(() => extractYouTubeVideoId(trailerUrl), [trailerUrl]);
  const embedSrc = useMemo(
    () => (videoId ? buildHeroTrailerSrc(videoId, origin) : null),
    [videoId, origin]
  );

  useEffect(() => {
    setShouldMountTrailer(false);
    setVideoReady(false);
    setMuted(true);

    if (!embedSrc) return;

    const mountTimer = window.setTimeout(() => {
      setShouldMountTrailer(true);
    }, trailerDelayMs);

    return () => window.clearTimeout(mountTimer);
  }, [embedSrc, trailerDelayMs]);

  useEffect(() => {
    const postCommand = (func: string, args: unknown[] = []) => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    };

    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== 'https://www.youtube-nocookie.com' &&
        event.origin !== 'https://www.youtube.com'
      ) {
        return;
      }
      if (
        iframeRef.current?.contentWindow &&
        event.source !== iframeRef.current.contentWindow
      ) {
        return;
      }
      try {
        const data =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        const state =
          data?.event === 'infoDelivery'
            ? data?.info?.playerState
            : data?.event === 'onStateChange'
            ? data?.info
            : null;

        if (state === 1) {
          setVideoReady(true);
        } else if (state === 0 || state === 5) {
          postCommand('seekTo', [0, true]);
          postCommand('playVideo');
        } else if (state === 2 && muted) {
          postCommand('playVideo');
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [muted]);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({
        event: 'command',
        func: muted ? 'mute' : 'unMute',
        args: [],
      }),
      '*'
    );
  }, [muted]);

  const showTrailer = shouldMountTrailer && Boolean(embedSrc);

  return (
    <section className="relative min-h-[680px] overflow-hidden bg-black md:min-h-[740px]">
      <div className="absolute inset-0 z-0">
        <Image
          src={imageSrc}
          alt={imageAlt}
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
        />
      </div>

      {showTrailer && embedSrc && (
        <div className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">
          <div
            className={`absolute left-1/2 top-1/2 aspect-video w-[max(122vw,calc(100vh*16/9*1.22))] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700 ${
              videoReady ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <iframe
              ref={iframeRef}
              key={embedSrc}
              src={embedSrc}
              title={`${imageAlt} trailer`}
              allow="autoplay; encrypted-media; picture-in-picture"
              className="pointer-events-none h-full w-full border-0"
              onLoad={() => {
                const ping = () => {
                  const win = iframeRef.current?.contentWindow;
                  if (!win) return;
                  win.postMessage(JSON.stringify({ event: 'listening' }), '*');
                  win.postMessage(
                    JSON.stringify({
                      event: 'command',
                      func: muted ? 'mute' : 'unMute',
                      args: [],
                    }),
                    '*'
                  );
                  win.postMessage(
                    JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
                    '*'
                  );
                };
                ping();
                window.setTimeout(ping, 350);
              }}
            />
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-28 bg-gradient-to-b from-black/85 via-black/30 to-transparent" />

      <div
        className="pointer-events-none absolute inset-0 z-[3]"
        style={{
          background:
            'linear-gradient(to right, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.62) 26%, rgba(0,0,0,0.22) 50%, rgba(0,0,0,0) 75%)',
        }}
      />

      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] h-[44%]"
        style={{
          background:
            'linear-gradient(to top, #000000 0%, rgba(0,0,0,0.92) 18%, rgba(0,0,0,0.64) 44%, rgba(0,0,0,0.22) 74%, rgba(0,0,0,0) 100%)',
        }}
      />

      <div className="pointer-events-none relative z-20">
        <HeroTopControls
          muted={muted}
          onToggleMute={() => setMuted((prev) => !prev)}
        />
      </div>

      {embedSrc && (
        <button
          type="button"
          onClick={() => setMuted((prev) => !prev)}
          aria-label={muted ? 'Unmute trailer' : 'Mute trailer'}
          className="absolute right-6 top-24 z-30 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-black/75 text-white shadow-[0_10px_30px_rgba(0,0,0,0.6)] backdrop-blur-xl transition hover:border-white/40 hover:bg-black/95 active:scale-95 md:right-10 md:top-28"
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
      )}

      <div className="relative z-10 flex min-h-[680px] items-end md:min-h-[740px]">
        <div className="mx-auto w-full max-w-7xl px-6 pb-20 md:px-10 md:pb-24">
          <div className="max-w-3xl">{children}</div>
        </div>
      </div>
    </section>
  );
}