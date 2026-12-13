/// <reference types="vite/client" />

/** UTC build minute of the published release, e.g. "2026-11-18 09:21" (set in vite.config.ts). */
declare const __APP_RELEASE__: string;

interface Window {
  __lovableEvents?: {
    track?: (event: string, properties?: Record<string, unknown>) => string | null;
  };
}
