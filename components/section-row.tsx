'use client';

import { ReactNode, useEffect, useState } from 'react';
import { CW_CHANGE_EVENT, MediaCard } from '@/components/media-card';
import { TmdbMovie } from '@/lib/tmdb';

type MixedMediaItem = TmdbMovie & {
  media_type?: 'movie' | 'tv';
  href?: string;
  season?: number | null;
  episode?: number | null;
  progress?: number | null;
};

export function SectionRow({
  title,
  href,
  items,
  mediaType = 'Movie',
  watchlistMode = false,
  continueWatchingMode = false,
  headerRight,
  hideHeader = false,
  sectionStyle,
  disablePreview = false,
  showRank = true,
}: {
  title: ReactNode;
  href?: string;
  items: MixedMediaItem[];
  mediaType?: 'Movie' | 'TV Show';
  watchlistMode?: boolean;
  continueWatchingMode?: boolean;
  headerRight?: ReactNode;
  hideHeader?: boolean;
  sectionStyle?: React.CSSProperties;
  disablePreview?: boolean;
  showRank?: boolean;
}) {
  void href;

  const [removedCwKeys, setRemovedCwKeys] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!continueWatchingMode) return;

    const onCwChange = (e: Event) => {
      const detail = (
        e as CustomEvent<{ tmdbId: number; mediaType: 'movie' | 'tv'; removed: boolean }>
      ).detail;
      if (!detail) return;

      const key = `${detail.mediaType}:${detail.tmdbId}`;
      setRemovedCwKeys((prev) => {
        const next = new Set(prev);
        if (detail.removed) next.add(key);
        else next.delete(key);
        return next;
      });
    };

    window.addEventListener(CW_CHANGE_EVENT, onCwChange);
    return () => window.removeEventListener(CW_CHANGE_EVENT, onCwChange);
  }, [continueWatchingMode]);

  const visibleItems = continueWatchingMode
    ? items.filter((item) => {
        const type = item.media_type === 'tv' ? 'tv' : 'movie';
        return !removedCwKeys.has(`${type}:${item.id}`);
      })
    : items;

  if (!visibleItems.length) return null;

  return (
    <section style={{ ...styles.section, ...sectionStyle }}>
      {!hideHeader ? (
        <div style={styles.head}>
          <div style={styles.leftGroup}>
            <h2 style={styles.title}>{title}</h2>
            {headerRight ? (
              <div style={styles.headerRight}>{headerRight}</div>
            ) : null}
          </div>
        </div>
      ) : null}

      <div style={styles.track}>
        {visibleItems.map((item, index) => {
          const itemMediaType =
            item.media_type === 'tv' ? 'TV Show' : 'Movie';

          const itemHref =
            item.href ??
            (item.media_type === 'tv' ? `/tv/${item.id}` : `/movie/${item.id}`);

          const epSuffix =
            item.media_type === 'tv' && (item.season != null || item.episode != null)
              ? `-s${item.season ?? 0}e${item.episode ?? 0}`
              : '';

          return (
            <div
              key={`${item.media_type ?? 'movie'}-${item.id}${epSuffix}-${index}`}
              style={styles.item}
            >
              <MediaCard
                item={item}
                href={itemHref}
                rank={showRank ? index + 1 : undefined}
                mediaType={itemMediaType}
                watchlistMode={watchlistMode}
                continueWatchingMode={continueWatchingMode}
                disablePreview={disablePreview}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  section: {
    maxWidth: '1440px',
    marginTop: 0,
    marginRight: 'auto',
    marginBottom: '34px',
    marginLeft: 'auto',
  },
  head: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    marginBottom: '14px',
  },
  leftGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    flexWrap: 'wrap',
    minWidth: 0,
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  title: {
    margin: 0,
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    fontSize: '1.35rem',
    fontWeight: 700,
    letterSpacing: '-0.015em',
    color: '#f5f5f7',
  },
  track: {
    display: 'flex',
    gap: '18px',
    overflowX: 'auto',
    padding: '2px 2px 10px',
    scrollSnapType: 'x proximity',
    WebkitOverflowScrolling: 'touch',
    scrollbarWidth: 'none',
  },
  item: {
    flex: '0 0 168px',
    flexShrink: 0,
    scrollSnapAlign: 'start',
  },
};