// Turnstile preview exception (Adrian, 19 Dec 2026: "Repara"). The Cloudflare
// widget cannot connect on the Lovable id-preview host, so the sandbox booking
// test was blocked fail-closed. The ONLY bypass: the request claims the exact
// preview host (Origin/Referer) AND carries a verified admin session
// (requireAdmin: JWT + admin role, checked by the caller). Origin alone is
// forgeable and never suffices; an admin session on a production host still
// passes Turnstile. Frontend mirror: src/lib/turnstilePreview.ts.
export const TURNSTILE_PREVIEW_HOST =
  "id-preview--b9975a45-416b-429b-b6fa-9e3d771a5693.lovable.app";

export function isTurnstilePreviewHost(hostname: string | null | undefined): boolean {
  return typeof hostname === "string" && hostname.toLowerCase() === TURNSTILE_PREVIEW_HOST;
}

function hostOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Exact preview host claimed by Origin or Referer (never trusted alone). */
export function claimsTurnstilePreviewHost(
  origin: string | null | undefined,
  referer: string | null | undefined,
): boolean {
  return isTurnstilePreviewHost(hostOf(origin)) || isTurnstilePreviewHost(hostOf(referer));
}

/** Bypass decision: preview host claimed AND admin session verified. */
export function turnstilePreviewBypassAllowed(input: {
  origin: string | null | undefined;
  referer: string | null | undefined;
  adminVerified: boolean;
}): boolean {
  return input.adminVerified && claimsTurnstilePreviewHost(input.origin, input.referer);
}
