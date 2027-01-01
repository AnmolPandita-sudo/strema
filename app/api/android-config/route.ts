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
  // Existing ad/tracker baseline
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
  // Observed during Edge reproduction
  "dafapromo.com",
  "tealmongoose.top",
  "gohappyin.com",
  "jsk1.co",
];

function normalizeHosts(hosts: string[]): string[] {
  return Array.from(
    new Set(
      hosts
        .map((host) => host.trim().toLowerCase().replace(/\.+$/, ""))
        .filter(Boolean)
    )
  );
}

export async function GET() {
  const allowedHosts = normalizeHosts(ALLOWED_HOSTS);
  const blockedSet = new Set(normalizeHosts(BLOCKED_HOSTS));

  // Prevent accidental overlap between allow and block lists
  for (const host of allowedHosts) {
    blockedSet.delete(host);
  }

  return NextResponse.json(
    {
      version: 1,
      updatedAt: new Date().toISOString(),
      allowedHosts,
      blockedHosts: Array.from(blockedSet),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    }
  );
}