/// <reference types="vite/client" />

/** UTC build minute of the published release, e.g. "2026-11-18 09:21" (set in vite.config.ts). */
declare const __APP_RELEASE__: string;

/** Short (7 chars) commit the bundle was built from, or "" when the build
 * environment exposes no commit (set in vite.config.ts). Never invented. */
declare const __APP_COMMIT__: string;

interface Window {
  __lovableEvents?: {
    track?: (event: string, properties?: Record<string, unknown>) => string | null;
  };
}
