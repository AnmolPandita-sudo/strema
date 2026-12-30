import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import {
  fetchMovieGenres,
  fetchTvGenres,
  fetchDiscoverMovies,
  fetchDiscoverTv,
  type TmdbMovie,
} from '@/lib/tmdb';
import { BrowseClient } from './browse-client';
import { Navbar } from '@/components/navbar';

const COUNTRY_MAP: Record<string, string> = {
  IN: 'India',
  US: 'United States',
  KR: 'South Korea',
  JP: 'Japan',
  GB: 'United Kingdom',
  FR: 'France',
  ES: 'Spain',
};

async function getSessionUser() {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: () => {},
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, avatar_url, created_at')
    .eq('id', user.id)
    .maybeSingle();

  return {
    displayName:
      profile?.display_name ??
      user.user_metadata?.display_name ??
      user.email?.split('@')[0] ??
      'User',
    avatarUrl: profile?.avatar_url ?? user.user_metadata?.avatar_url ?? null,
    createdAt: profile?.created_at ?? user.created_at ?? null,
  };
}

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function BrowsePage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getSessionUser();
  if (!user) redirect('/auth/sign-in');

  const resolvedParams = await searchParams;
  const countryCode =
    typeof resolvedParams.country === 'string'
      ? resolvedParams.country.toUpperCase()
      : undefined;
  const initialTab = resolvedParams.type === 'tv' ? 'tv' : 'movie';
  const parsedGenre =
    typeof resolvedParams.genre === 'string' ? Number(resolvedParams.genre) : undefined;
  const initialGenre =
    parsedGenre && Number.isFinite(parsedGenre) ? parsedGenre : undefined;

  const [movieGenres, tvGenres, initial] = await Promise.all([
    fetchMovieGenres(),
    fetchTvGenres(),
    initialTab === 'tv'
      ? fetchDiscoverTv(initialGenre, 1, countryCode)
      : fetchDiscoverMovies(initialGenre, 1, countryCode),
  ]);

  return (
    <main className="page-shell min-h-screen bg-black text-white">
      <Navbar
        displayName={user.displayName}
        avatarUrl={user.avatarUrl}
        createdAt={user.createdAt}
      />

      <BrowseClient
        movieGenres={movieGenres}
        tvGenres={tvGenres}
        initialItems={(initial.results ?? []) as TmdbMovie[]}
        initialTotalPages={initial.total_pages ?? 1}
        initialTab={initialTab}
        initialGenre={initialGenre}
        activeCountry={countryCode}
        countryLabel={countryCode ? COUNTRY_MAP[countryCode] ?? countryCode : undefined}
      />
    </main>
  );
}