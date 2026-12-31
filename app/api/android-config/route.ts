import { NextResponse } from "next/server";

const ALLOWED_HOSTS = [
  "anystream.vercel.app",
  "player.vidfast.vc",
  "vidfast.vc",
  "vsembed.ru",
  "youtube-nocookie.com",
  "youtube.com",
  "googlevideo.com",
];

const BLOCKED_HOSTS = [
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "adnxs.com",
  "adsrvr.org",
  "popads.net",
  "popcash.net",
  "propellerads.com",
  "exoclick.com",
  "juicyads.com",
  "trafficjunky.net",
  "hilltopads.com",
  "adsterra.com",
  "highperformanceformat.com",
  "effectivegatecpm.com",
  "profitablegatecpm.com",
  "monetag.com",
  "alwingulla.com",
  "onclickalgo.com",
  "acscdn.com",
  "histats.com",
  "yandex.ru",
];

export async function GET() {
  return NextResponse.json(
    {
      allowedHosts: ALLOWED_HOSTS,
      blockedHosts: BLOCKED_HOSTS,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    }
  );
}