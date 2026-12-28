export type MediaType = 'movie' | 'tv';

export type PlayerProviderKey =
  | 'superembed'
  | 'superembed_vip'
  | 'vidsrc'
  | 'vidfast';

export type BuildPlayerUrlInput = {
  provider: PlayerProviderKey;
  mediaType: MediaType;
  tmdbId: number;
  imdbId?: string | null;
  season?: number | null;
  episode?: number | null;
  server?: string | null;
  autoplay?: boolean;
  subtitleLanguage?: string | null;
  startAt?: number | null;
};

export const PROVIDER_PRIORITY: PlayerProviderKey[] = [
  'vidfast',
  'vidsrc',
  'superembed',
  'superembed_vip',
];

export function normalizeMediaType(value: string): MediaType {
  return value === 'tv' ? 'tv' : 'movie';
}

export function isValidProvider(
  value: string | null | undefined
): value is PlayerProviderKey {
  return (
    value === 'superembed' ||
    value === 'superembed_vip' ||
    value === 'vidsrc' ||
    value === 'vidfast'
  );
}

export function getProviderLabel(provider: PlayerProviderKey) {
  switch (provider) {
    case 'superembed':
      return 'SuperEmbed';
    case 'superembed_vip':
      return 'SuperEmbed VIP';
    case 'vidsrc':
      return 'VidSrc';
    case 'vidfast':
      return 'VidFast';
    default:
      return 'Player';
  }
}

export function getDefaultSeasonEpisode(
  mediaType: MediaType,
  season?: number | null,
  episode?: number | null
) {
  if (mediaType === 'movie') {
    return {
      season: null,
      episode: null,
    };
  }

  return {
    season: season && season > 0 ? season : 1,
    episode: episode && episode > 0 ? episode : 1,
  };
}

export function buildPlayerUrl({
  provider,
  mediaType,
  tmdbId,
  imdbId,
  season,
  episode,
  server,
  autoplay = true,
  subtitleLanguage,
  startAt,
}: BuildPlayerUrlInput) {
  const normalized = getDefaultSeasonEpisode(mediaType, season, episode);

  if (provider === 'vidfast') {
    const params = new URLSearchParams();

    params.set('autoPlay', autoplay ? 'true' : 'false');
    params.set('sub', subtitleLanguage || 'en');
    params.set('theme', 'ef4444'); // Matches Strema's red accent

    if (server) {
      params.set('server', server);
    }

    if (typeof startAt === 'number' && startAt > 0) {
      params.set('startAt', String(Math.floor(startAt)));
    }

    if (mediaType === 'tv') {
      params.set('nextButton', 'true');
      params.set('autoNext', 'true');
      return `https://player.vidfast.vc/tv/${tmdbId}/${normalized.season}/${normalized.episode}?${params.toString()}`;
    }

    return `https://player.vidfast.vc/movie/${tmdbId}?${params.toString()}`;
  }

  if (provider === 'vidsrc') {
    const params = new URLSearchParams();

    if (imdbId) {
      params.set('imdb', imdbId);
    } else {
      params.set('tmdb', String(tmdbId));
    }

    params.set('ds_lang', subtitleLanguage || 'en');

    if (autoplay) {
      params.set('autoplay', '1');
    }

    if (mediaType === 'movie') {
      return `https://vsembed.ru/embed/movie?${params.toString()}`;
    }

    params.set('season', String(normalized.season));
    params.set('episode', String(normalized.episode));
    params.set('autonext', '1');

    return `https://vsembed.ru/embed/tv?${params.toString()}`;
  }

  if (provider === 'superembed_vip') {
    const params = new URLSearchParams({
      video_id: String(tmdbId),
      tmdb: '1',
      vip: '1',
    });

    if (mediaType === 'tv') {
      params.set('season', String(normalized.season));
      params.set('episode', String(normalized.episode));
    }

    if (server) params.set('server', server);

    return `/se_player.php?${params.toString()}`;
  }

  const params = new URLSearchParams({
    video_id: String(tmdbId),
    tmdb: '1',
  });

  if (mediaType === 'tv') {
    params.set('season', String(normalized.season));
    params.set('episode', String(normalized.episode));
  }

  if (server) params.set('server', server);

  return `/se_player.php?${params.toString()}`;
}