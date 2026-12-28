'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Volume2, VolumeX } from 'lucide-react';
import { HeroTopControls } from '@/components/hero-top-controls';

type DetailHeroShellProps = {
  imageSrc: string;
  imageAlt: string;
  trailerUrl?: string | null;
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

function buildHeroTrailerSrc(videoId: string) {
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
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

export function DetailHeroShell({
  imageSrc,
  imageAlt,
  trailerUrl,
  children,
}: DetailHeroShellProps) {
  const [muted, setMuted] = useState(true);
  const [videoReady, setVideoReady] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const videoId = useMemo(() => extractYouTubeVideoId(trailerUrl), [trailerUrl]);
  const embedSrc = useMemo(
    () => (videoId ? buildHeroTrailerSrc(videoId) : null),
    [videoId]
  );

  // Preserve the children subtree across mute/videoReady state transitions
  const heroContent = useMemo(
    () => (
      <div className="relative z-10 flex min-h-[680px] items-end md:min-h-[740px]">
        <div className="mx-auto w-full max-w-7xl px-6 pb-20 md:px-10 md:pb-24">
          <div className="max-w-3xl">{children}</div>
        </div>
      </div>
    ),
    [children]
  );

  useEffect(() => {
    setVideoReady(false);
    setMuted(true);
    if (!embedSrc) return;

    const timer = window.setTimeout(() => setVideoReady(true), 1400);
    return () => window.clearTimeout(timer);
  }, [embedSrc]);

  useEffect(() => {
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

        if (state === 1) setVideoReady(true);
        if (state === 0) {
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'seekTo', args: [0, true] }),
            '*'
          );
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
            '*'
          );
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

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

  return (
    <section className="relative min-h-[680px] overflow-hidden bg-[#04060a] md:min-h-[740px]">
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

      {embedSrc && (
        <div className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">
          <div
            className={`absolute left-1/2 top-1/2 h-[152%] w-[178vw] min-w-[1100px] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700 md:h-[146%] md:w-[144vw] md:min-w-[1360px] ${
              videoReady ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <iframe
              ref={iframeRef}
              key={embedSrc}
              src={embedSrc}
              title={`${imageAlt} trailer`}
              allow="autoplay; encrypted-media; picture-in-picture"
              className="pointer-events-none h-full w-full scale-[1.34] border-0"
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
                };
                ping();
                window.setTimeout(ping, 350);
              }}
            />
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-24 bg-gradient-to-b from-[#04060a]/85 to-transparent" />

      <div
        className="pointer-events-none absolute inset-0 z-[3]"
        style={{
          background:
            'linear-gradient(to right, rgba(4,6,10,0.92) 0%, rgba(4,6,10,0.68) 24%, rgba(4,6,10,0.25) 48%, rgba(4,6,10,0) 72%)',
        }}
      />

      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] h-[52%]"
        style={{
          background:
            'linear-gradient(to top, #04060a 0%, rgba(4,6,10,0.86) 35%, rgba(4,6,10,0.38) 72%, rgba(4,6,10,0) 100%)',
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
          className="absolute right-6 top-24 z-30 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#04060a]/75 text-white shadow-[0_10px_30px_rgba(0,0,0,0.6)] backdrop-blur-xl transition hover:border-white/40 hover:bg-[#04060a]/95 active:scale-95 md:right-10 md:top-28"
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
      )}

      {heroContent}
    </section>
  );
}