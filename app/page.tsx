import { redirect } from 'next/navigation';
import { Navbar } from '@/components/navbar';
import { HeroBanner } from '@/components/hero-banner';
import { SectionRow } from '@/components/section-row';
import { CountrySectionRow, CountryItem } from '@/components/country-section-row';
import { GenreSectionRow } from '@/components/genre-section-row';
import { RatingNotice } from '@/components/rating-notice';
import { getTitle } from '@/lib/tmdb';
import { getSupabaseServer, getSessionUser, loadHomeFeed } from '@/lib/home-feed';
import { Suspense } from 'react';
import { ChillyThrillersRow } from '@/components/chilly-thrillers-row';
import { loadExtraHomeRows } from '@/lib/home-extra-rows';

export const dynamic = 'force-dynamic';

const POPULAR_COUNTRIES: CountryItem[] = [
  { iso: 'IN', name: 'India', flag: '🇮🇳' },
  { iso: 'US', name: 'United States', flag: '🇺🇸' },
  { iso: 'KR', name: 'South Korea', flag: '🇰🇷' },
  { iso: 'JP', name: 'Japan', flag: '🇯🇵' },
  { iso: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { iso: 'FR', name: 'France', flag: '🇫🇷' },
  { iso: 'ES', name: 'Spain', flag: '🇪🇸' },
];

async function ExtraHomeRows() {
  const {
    userCountry,
    topInCountry,
    mostRewatched,
    criticallyAcclaimedTv,
    usTvBlend,
    genzRewatch,
    upcomingSeasons,
    chillyMovies,
    chillyTv,
    tvBasedOnBooks,
    hindiCrimeMovies,
    suspensefulTv,
  } = await loadExtraHomeRows();

  return (
    <>
      {topInCountry.length > 0 && (
        <SectionRow
          title={`Top 10 Shows in ${userCountry.name} Today`}
          href={`/browse?country=${userCountry.iso}&type=tv`}
          items={topInCountry}
        />
      )}

      {mostRewatched.length > 0 && (
        <SectionRow
          title="Most Rewatched Shows"
          href="/browse?type=tv&sort=popular"
          items={mostRewatched}
        />
      )}

      {criticallyAcclaimedTv.length > 0 && (
        <SectionRow
          title="Critically Acclaimed TV Shows"
          href="/browse?type=tv&sort=top-rated"
          items={criticallyAcclaimedTv}
        />
      )}

      {usTvBlend.length > 0 && (
        <SectionRow
          title="US TV Shows"
          href="/browse?country=US&type=tv"
          items={usTvBlend}
        />
      )}

      {genzRewatch.length > 0 && (
        <SectionRow
          title="Gen Z Rewatch Favorites"
          href="/browse?type=tv"
          items={genzRewatch}
        />
      )}

      {upcomingSeasons.length > 0 && (
        <SectionRow
          title="Catch Up Before the New Season"
          href="/browse?type=tv"
          items={upcomingSeasons}
        />
      )}

      <ChillyThrillersRow movies={chillyMovies} tvShows={chillyTv} />

      {tvBasedOnBooks.length > 0 && (
        <SectionRow
          title="TV Dramas Based on Books"
          href="/browse?type=tv&genre=18"
          items={tvBasedOnBooks}
        />
      )}

      {hindiCrimeMovies.length > 0 && (
        <SectionRow
          title="Hindi-Language Crime Movies"
          href="/browse?type=movie&language=hi&genre=80"
          items={hindiCrimeMovies}
        />
      )}

      {suspensefulTv.length > 0 && (
        <SectionRow
          title="Suspenseful TV Shows"
          href="/browse?type=tv&genre=9648"
          items={suspensefulTv}
        />
      )}
    </>
  );
}

export default async function Page() {
  const supabase = await getSupabaseServer();
  const user = await getSessionUser(supabase);
  if (!user) redirect('/auth/sign-in');

  const {
    heroMovies,
    continueWatching,
    watchlistItems,
    watchlistKeys,
    top10Today,
    forYou,
    becauseYouWatched,
    latestWatchedDisplay,
    trendingToday,
    genres,
  } = await loadHomeFeed(supabase, user.id);

  return (
    <main className="page-shell bg-black text-[#f5f5f7]">
      <RatingNotice />
      {heroMovies.length > 0 ? (
        <HeroBanner
          movies={heroMovies}
          watchlistKeys={watchlistKeys}
          navbar={
            <Navbar
              displayName={user.displayName}
              avatarUrl={user.avatarUrl}
              createdAt={user.createdAt}
            />
          }
        />
      ) : (
        <Navbar
          displayName={user.displayName}
          avatarUrl={user.avatarUrl}
          createdAt={user.createdAt}
        />
      )}

      <div style={{ padding: '0 18px 40px' }}>
        {continueWatching.length > 0 && (
          <SectionRow
            title={
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: '8px',
                  flexWrap: 'wrap',
                }}
              >
                <span>Continue Watching</span>
              </div>
            }
            href="/profile/history"
            items={continueWatching}
            showRank={false}
            continueWatchingMode
          />
        )}

        {watchlistItems.length > 0 && (
          <SectionRow
            title="My Watchlist"
            href="/watchlist"
            items={watchlistItems}
            watchlistMode
            showRank={false}
          />
        )}

        {top10Today.length > 0 && (
          <SectionRow
            title="Top 10 Today"
            href="/browse?sort=top-rated"
            items={top10Today}
          />
        )}

        {forYou.length > 0 && (
          <SectionRow
            title="For You"
            href="/browse?filter=for-you"
            items={forYou}
          />
        )}

        {becauseYouWatched.length > 0 && latestWatchedDisplay && (
          <SectionRow
            title={
              <span>
                Because You Watched{' '}
                <span className="font-serif italic font-medium tracking-wide text-red-300 drop-shadow-[0_0_12px_rgba(252,165,165,0.35)]">
                  “{getTitle(latestWatchedDisplay)}”
                </span>
              </span>
            }
            href="/browse?filter=because-you-watched"
            items={becauseYouWatched}
          />
        )}

        {trendingToday.length > 0 && (
          <SectionRow
            title="Trending Today"
            href="/trending"
            items={trendingToday}
          />
        )}

        <Suspense fallback={null}>
          <ExtraHomeRows />
        </Suspense>

        {genres.length > 0 && (
          <GenreSectionRow
            title="Browse by Genre"
            href="/browse"
            genres={genres}
          />
        )}

        <CountrySectionRow
          title="Browse by Country"
          countries={POPULAR_COUNTRIES}
        />
      </div>
    </main>
  );
}