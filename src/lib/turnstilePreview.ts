// Turnstile on the Lovable preview host (Adrian, 19 Dec 2026: "Repara").
// The Cloudflare widget cannot connect on the id-preview host (the hostname
// is not authorised for the site key), so the sandbox booking test was
// blocked fail-closed. On that exact host only, the widget is replaced by a
// signed-in admin session, which submit-booking-request verifies server-side
// (JWT + admin role). Production hosts keep Turnstile mandatory — this module
// never relaxes realtrust.ro. Edge mirror: supabase/functions/_shared/turnstilePreview.ts.
export const TURNSTILE_PREVIEW_HOST =
  "id-preview--b9975a45-416b-429b-b6fa-9e3d771a5693.lovable.app";

export function isTurnstilePreviewHost(hostname: string | null | undefined): boolean {
  return typeof hostname === "string" && hostname.toLowerCase() === TURNSTILE_PREVIEW_HOST;
}

/** True only in the browser on the exact preview host. */
export function onTurnstilePreviewHost(): boolean {
  return typeof window !== "undefined" && isTurnstilePreviewHost(window.location.hostname);
}
