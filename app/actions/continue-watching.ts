'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

export async function removeContinueWatching({
  tmdbId,
  mediaType,
  revalidate = ['/'],
}: {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  revalidate?: string[];
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  const { error } = await supabase
    .from('continue_watching')
    .delete()
    .eq('user_id', user.id)
    .eq('tmdb_id', tmdbId)
    .eq('media_type', mediaType);

  if (error) {
    throw new Error(error.message);
  }

  for (const path of revalidate) {
    revalidatePath(path);
  }

  return { removed: true };
}