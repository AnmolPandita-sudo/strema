"use client";

import { useEffect, useState } from "react";

export interface VersionManifest {
  versionCode: number;
  versionName: string;
  apkUrl: string;
}

export function AndroidDownloadButton({ className = "" }: { className?: string }) {
  const [manifest, setManifest] = useState<VersionManifest | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: VersionManifest | null) => {
        if (active && data?.apkUrl?.startsWith("https://")) setManifest(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!manifest) return null;

  return (
    <a
      href={manifest.apkUrl}
      download
      target="_blank"
      rel="noopener noreferrer"
      className={`group hidden items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-neutral-200 backdrop-blur-md transition hover:border-white/25 hover:bg-white/10 hover:text-white md:inline-flex ${className}`}
    >
      <svg
        className="h-3.5 w-3.5 text-emerald-400 transition group-hover:translate-y-0.5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
      <span>Android App</span>
      <span className="text-neutral-500">v{manifest.versionName}</span>
    </a>
  );
}