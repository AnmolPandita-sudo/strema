import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { fetchTvDetails, fetchTvSeasonDetails } from '@/lib/tmdb';

type ProgressPayload = {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title?: string;
  posterPath?: string | null;
  backdropPath?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  providerKey?: string | null;
  serverKey?: string | null;
  progressSeconds?: number;
  durationSeconds?: number;
  progressPercent?: number;
  status?: 'playing' | 'paused' | 'completed';
};

type EpisodeCandidate = {
  seasonNumber: number;
  episodeNumber: number;
  airDate?: string | null;
};

async function getSupabaseServer() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: () => {},
      },
    }
  );
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function formatEpisodeTitle(
  rawTitle: string,
  mediaType: 'movie' | 'tv',
  seasonNumber: number,
  episodeNumber: number
) {
  const baseTitle = (rawTitle.trim() || 'Untitled').replace(
    /\s*[—-]\s*S\d+\s*E\d+\s*$/i,
    ''
  );
  return mediaType === 'tv'
    ? `${baseTitle} — S${seasonNumber} E${episodeNumber}`
    : baseTitle;
}

async function getNextUncompletedEpisode(
  supabase: any,
  userId: string,
  tmdbId: number,
  currentSeason: number,
  currentEpisode: number
): Promise<EpisodeCandidate | null> {
  const show = await fetchTvDetails(tmdbId).catch(() => null);
  const seasonNumbers = (show?.seasons ?? [])
    .map((s: { season_number?: number }) => s.season_number)
    .filter((n: unknown): n is number => typeof n === 'number' && n >= 1)
    .sort((a: number, b: number) => a - b);

  if (!seasonNumbers.length) return null;

  const todayIso = getTodayIsoDate();
  const seasonEpisodes = await Promise.all(
    seasonNumbers.map(async (seasonNumber: number) => {
      const details = await fetchTvSeasonDetails(tmdbId, seasonNumber).catch(
        () => null
      );
      const episodes = (details?.episodes ?? [])
        .filter(
          (ep: { episode_number?: number; air_date?: string | null }) =>
            typeof ep.episode_number === 'number' &&
            ep.episode_number >= 1 &&
            (!ep.air_date || ep.air_date <= todayIso)
        )
        .map((ep: { episode_number: number; air_date?: string | null }) => ({
          seasonNumber,
          episodeNumber: ep.episode_number,
          airDate: ep.air_date ?? null,
        }))
        .sort(
          (a: EpisodeCandidate, b: EpisodeCandidate) =>
            a.episodeNumber - b.episodeNumber
        );

      return { seasonNumber, episodes };
    })
  );

  const availableEpisodes = seasonEpisodes.flatMap((s) => s.episodes);
  if (!availableEpisodes.length) return null;

  const { data: historyRows } = await supabase
    .from('watch_history')
    .select('season_number, episode_number, status, progress_percent')
    .eq('user_id', userId)
    .eq('media_type', 'tv')
    .eq('tmdb_id', tmdbId);

  const completedSet = new Set<string>();
  for (const row of (historyRows ?? []) as Array<{
    season_number?: number | null;
    episode_number?: number | null;
    status?: string | null;
    progress_percent?: number | null;
  }>) {
    if (
      row.season_number != null &&
      row.episode_number != null &&
      (row.status === 'completed' || Number(row.progress_percent ?? 0) >= 95)
    ) {
      completedSet.add(
        `${Number(row.season_number)}:${Number(row.episode_number)}`
      );
    }
  }

  // First check remaining episodes in the current season after currentEpisode
  const sameSeasonNext = availableEpisodes.find(
    (ep) =>
      ep.seasonNumber === currentSeason &&
      ep.episodeNumber > currentEpisode &&
      !completedSet.has(`${ep.seasonNumber}:${ep.episodeNumber}`)
  );
  if (sameSeasonNext) return sameSeasonNext;

  // Next check subsequent seasons starting from episode 1 (or first uncompleted)
  const laterSeasonNext = availableEpisodes.find(
    (ep) =>
      ep.seasonNumber > currentSeason &&
      !completedSet.has(`${ep.seasonNumber}:${ep.episodeNumber}`)
  );
  if (laterSeasonNext) return laterSeasonNext;

  // Finally check any earlier uncompleted available episode (e.g. skipped episode)
  const anyRemaining = availableEpisodes.find(
    (ep) => !completedSet.has(`${ep.seasonNumber}:${ep.episodeNumber}`)
  );
  return anyRemaining ?? null;
}

export async function POST(request: Request) {
  try {
    const supabase = await getSupabaseServer();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await request.json()) as ProgressPayload;

    const tmdbId = Number(body.tmdbId);
    const mediaType = body.mediaType;
    const posterPath = body.posterPath ?? null;
    const backdropPath = body.backdropPath ?? null;
    const seasonNumber =
      mediaType === 'tv' ? Math.max(1, Number(body.seasonNumber ?? 1)) : 0;
    const episodeNumber =
      mediaType === 'tv' ? Math.max(1, Number(body.episodeNumber ?? 1)) : 0;
    const title = formatEpisodeTitle(
      body.title ?? 'Untitled',
      mediaType,
      seasonNumber,
      episodeNumber
    );
    const providerKey = body.providerKey ?? null;
    const serverKey = body.serverKey ?? null;
    const progressSeconds = Math.max(
      0,
      Math.floor(Number(body.progressSeconds ?? 0))
    );
    const durationSeconds = Math.max(
      0,
      Math.floor(Number(body.durationSeconds ?? 0))
    );

    const fallbackProgressPercent = clampNumber(
      Number(body.progressPercent ?? 0),
      0,
      100
    );

    let progressPercent: number;
    if (durationSeconds > 0) {
      progressPercent = clampNumber(
        (progressSeconds / durationSeconds) * 100,
        0,
        100
      );
    } else if (fallbackProgressPercent > 0) {
      progressPercent = fallbackProgressPercent;
    } else {
      progressPercent = progressSeconds > 0 ? 5 : 0;
    }

    progressPercent = Number(progressPercent.toFixed(2));
    const rawStatus = body.status ?? 'playing';

    if (!tmdbId || !['movie', 'tv'].includes(mediaType)) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const isCompleted = rawStatus === 'completed' || progressPercent >= 95;
    const status = isCompleted
      ? 'completed'
      : rawStatus === 'paused'
      ? 'paused'
      : 'playing';

    const now = new Date().toISOString();
    const hasProgressPayload =
      typeof body.progressSeconds === 'number' ||
      typeof body.durationSeconds === 'number' ||
      typeof body.progressPercent === 'number' ||
      isCompleted;

    // Prevent mount seed calls (all zeros) from overwriting an existing resume timestamp/duration.
    const isSeedOnly =
      !isCompleted &&
      progressSeconds === 0 &&
      durationSeconds === 0 &&
      fallbackProgressPercent === 0;

    const finalProgressPercent = isCompleted ? 100 : progressPercent;

    const metadataFields = {
      ...(posterPath ? { poster_path: posterPath } : {}),
      ...(backdropPath ? { backdrop_path: backdropPath } : {}),
      ...(providerKey ? { provider_key: providerKey } : {}),
      ...(serverKey ? { server_key: serverKey } : {}),
    };

    const baseRecord = {
      user_id: user.id,
      tmdb_id: tmdbId,
      media_type: mediaType,
      title,
      season_number: seasonNumber,
      episode_number: episodeNumber,
      ...metadataFields,
      ...(!isSeedOnly &&
        hasProgressPayload && {
          progress_seconds: progressSeconds,
          duration_seconds: durationSeconds,
          progress_percent: finalProgressPercent,
          status,
          last_watched_at: now,
        }),
      updated_at: now,
    };

    const { error: historyError } = await supabase
      .from('watch_history')
      .upsert(baseRecord, {
        onConflict: 'user_id,tmdb_id,media_type,season_number,episode_number',
      });

    if (historyError) {
      return NextResponse.json(
        { error: historyError.message || 'Failed to save watch history' },
        { status: 500 }
      );
    }

    if (isCompleted) {
      const deleteQuery = supabase
        .from('continue_watching')
        .delete()
        .eq('user_id', user.id)
        .eq('tmdb_id', tmdbId)
        .eq('media_type', mediaType);

      const { error: continueDeleteError } =
        mediaType === 'movie'
          ? await deleteQuery
          : await deleteQuery
              .eq('season_number', seasonNumber)
              .eq('episode_number', episodeNumber);

      if (continueDeleteError) {
        return NextResponse.json(
          {
            error:
              continueDeleteError.message ||
              'Failed to clear continue watching',
          },
          { status: 500 }
        );
      }

      if (mediaType === 'tv') {
        const nextEp = await getNextUncompletedEpisode(
          supabase,
          user.id,
          tmdbId,
          seasonNumber,
          episodeNumber
        );

        if (nextEp) {
          const nextTitle = formatEpisodeTitle(
            body.title ?? 'Untitled',
            'tv',
            nextEp.seasonNumber,
            nextEp.episodeNumber
          );

          const { error: nextUpsertError } = await supabase
            .from('continue_watching')
            .upsert(
              {
                user_id: user.id,
                tmdb_id: tmdbId,
                media_type: 'tv',
                title: nextTitle,
                season_number: nextEp.seasonNumber,
                episode_number: nextEp.episodeNumber,
                ...metadataFields,
                progress_seconds: 0,
                duration_seconds: 0,
                progress_percent: 0,
                last_position_at: now,
                updated_at: now,
              },
              {
                onConflict:
                  'user_id,tmdb_id,media_type,season_number,episode_number',
              }
            );

          if (nextUpsertError) {
            return NextResponse.json(
              {
                error:
                  nextUpsertError.message ||
                  'Failed to advance continue watching',
              },
              { status: 500 }
            );
          }
        }
      }
    } else {
      const continueRecord = {
        user_id: user.id,
        tmdb_id: tmdbId,
        media_type: mediaType,
        title,
        season_number: seasonNumber,
        episode_number: episodeNumber,
        ...metadataFields,
        ...(!isSeedOnly &&
          hasProgressPayload && {
            progress_seconds: progressSeconds,
            duration_seconds: durationSeconds,
            progress_percent: finalProgressPercent,
            last_position_at: now,
          }),
        updated_at: now,
      };

      const { error: continueError } = await supabase
        .from('continue_watching')
        .upsert(continueRecord, {
          onConflict: 'user_id,tmdb_id,media_type,season_number,episode_number',
        });

      if (continueError) {
        return NextResponse.json(
          { error: continueError.message || 'Failed to save continue watching' },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      ok: true,
      progressPercent: finalProgressPercent,
      status,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unexpected server error' },
      { status: 500 }
    );
  }
}