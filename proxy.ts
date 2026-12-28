import { type NextRequest } from 'next/server';
import { updateSession } from './lib/supabase/middleware';

export async function proxy(request: NextRequest) {
  const response = await updateSession(request);

  response.headers.set(
    'Content-Security-Policy',
    `
      default-src 'self' blob: data:;
      script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:;
      style-src 'self' 'unsafe-inline';
      img-src 'self' blob: data: https:;
      media-src * blob: data:;
      connect-src *;
      frame-src 'self' https://vidsrc-embed.ru https://vsembed.ru https://player.vidfast.vc https://vidfast.vc https://www.youtube.com https://www.youtube-nocookie.com;
      child-src 'self' https://vidsrc-embed.ru https://vsembed.ru https://player.vidfast.vc https://vidfast.vc https://www.youtube.com https://www.youtube-nocookie.com;
    `
      .replace(/\n/g, ' ')
      .trim()
  );
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};