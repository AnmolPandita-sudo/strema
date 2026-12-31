"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    StremaBridge?: {
      onAppReady?: () => void;
    };
  }
}

export function StremaBridgeReady({ isReady = true }: { isReady?: boolean }) {
  useEffect(() => {
    if (!isReady || typeof window === "undefined") return;

    let fired = false;
    const notify = () => {
      if (fired) return;
      fired = true;
      try {
        window.StremaBridge?.onAppReady?.();
      } catch {
        // Safe no-op outside the Android WebView wrapper
      }
    };

    // Wait one animation frame so first paint / auth redirect has committed
    const raf = requestAnimationFrame(() => notify());
    return () => cancelAnimationFrame(raf);
  }, [isReady]);

  return null;
}