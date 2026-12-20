// Pure policy: authentication errors cannot recover by retry. Apify (the
// already-configured residential proxy) serves the two known
// Cloudflare-blocked hosts, OLX and imobiliare.ro; Firecrawl stealth stays
// the fallback when Apify fails, is unusable, or its per-run cap is spent.
// Diagnostic 20 Dec 2026: imobiliare.ro had Firecrawl stealth (5 credits)
// as its ONLY route, so when the internal Firecrawl daily cap was reached
// (156/160, monthly balance 3,580/5,000) the 18:00 collection read 0 cards
// on a synthetic 402 although Apify was configured and working for OLX.
export const isApifyAuthFailure = (status: number) => status === 401 || status === 403;

export function apifyHostKind(url: string): "olx" | "imobiliare" | null {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; }
  if (host === "olx.ro") return "olx";
  if (host === "imobiliare.ro") return "imobiliare";
  return null;
}

/** `olxPaused` is the OLX source switch; it must not block imobiliare.ro. */
export function shouldAttemptApify(
  url: string,
  state: { attempts: number; maxCalls: number; stopped: boolean },
  olxPaused: boolean,
): boolean {
  const kind = apifyHostKind(url);
  if (!kind || state.stopped || state.attempts >= state.maxCalls) return false;
  return kind !== "olx" || !olxPaused;
}

/**
 * Actor timeout: OLX keeps its proven 90 s; imobiliare.ro gets 25 s so a
 * hung Apify call cannot eat the whole run budget before the Firecrawl
 * fallback (the direct search itself is bounded at 30 s).
 */
export function apifyActorTimeoutSeconds(url: string): number {
  return apifyHostKind(url) === "imobiliare" ? 25 : 90;
}

/**
 * An Apify 200 is not proof of content: a Cloudflare challenge page is also
 * HTML. For imobiliare.ro a search page must carry offer links and no
 * challenge markers, otherwise the caller falls through to Firecrawl
 * instead of parsing a challenge as a true zero. OLX keeps its previous
 * behaviour (any non-empty body, JSON feed included).
 */
export function isUsableApifyHtml(url: string, html: string): boolean {
  if (!html) return false;
  if (apifyHostKind(url) !== "imobiliare") return true;
  const head = html.slice(0, 12000);
  if (/cf-challenge|just a moment|attention required|access denied/i.test(head)) return false;
  let pathname = "";
  try { pathname = new URL(url).pathname; } catch { return false; }
  if (pathname.includes("/oferta/")) return html.length > 2000;
  return /\/oferta\//.test(html);
}
