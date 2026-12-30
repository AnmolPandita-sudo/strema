import { Navbar } from '@/components/navbar';
import { createClient } from '@/lib/supabase/server';
import { SearchClient } from './search-client';

export const dynamic = 'force-dynamic';

async function getSessionUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      displayName: 'Guest',
      avatarUrl: null,
      createdAt: null,
    };
  }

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

export default async function SearchPage() {
  const user = await getSessionUser();

  return (
    <main className="page-shell min-h-screen bg-black text-white">
      <Navbar
        displayName={user.displayName}
        avatarUrl={user.avatarUrl}
        createdAt={user.createdAt}
      />
      <SearchClient />
    </main>
  );
}