// Destinations a tracked e-mail link may send the reader to. Only the site's
// own hosts: no localhost and no "anything.localhost" (a caller needs no valid
// signature to reach the redirect, so the list must hold real site hosts only).
const ALLOWED_HOSTS = ["realtrust.ro", "realtrustaparthotel.lovable.app", "realtrust-aparthotel.lovable.app"];

export function isAllowedRedirect(redirectUrl: string): boolean {
  try {
    const target = new URL(redirectUrl);
    if (target.protocol !== "https:") return false;
    if (target.username || target.password) return false;
    const host = target.hostname.toLowerCase();
    return ALLOWED_HOSTS.some((d) => host === d || host === `www.${d}`);
  } catch {
    return false;
  }
}
