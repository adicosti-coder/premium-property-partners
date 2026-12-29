/**
 * Owner-ads landing measurement (/proprietari-timisoara).
 *
 * Meta's click→page figure only counts visitors who accepted all cookies
 * (the pixel fires after "Accept toate"), so the separate ad test is judged
 * on real arrivals recorded here instead: one anonymous row per session in
 * cta_analytics, UTM parameters plus a has_fbclid boolean — never the
 * fbclid/gclid value itself, never personal data. The boolean separates
 * real Meta ad clicks (fbclid present) from manual/preview openings of a
 * UTM link, so arrival reporting can exclude previews and pre-launch
 * bursts instead of counting every UTM opening. Organic visits without
 * UTM are not recorded.
 */

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
const SESSION_FLAG = "owner_ads_landing_recorded";

/** UTM parameters from a query string, trimmed and capped; {} when none. */
export function ownerAdsUtm(search: string): Record<string, string> {
  const params = new URLSearchParams(search);
  const utm: Record<string, string> = {};
  for (const key of UTM_KEYS) {
    const value = params.get(key)?.trim().slice(0, 120);
    if (value) utm[key] = value;
  }
  return utm;
}

/**
 * Metadata recorded for one UTM arrival: the UTM parameters and whether
 * the URL carried a Meta click id. The fbclid value is never stored.
 */
export function ownerAdsLandingMetadata(
  search: string,
): Record<string, string | boolean> {
  const hasFbclid = Boolean(new URLSearchParams(search).get("fbclid")?.trim());
  return { ...ownerAdsUtm(search), has_fbclid: hasFbclid };
}

/** Record this session's UTM arrival once. Fire-and-forget, never throws. */
export async function trackOwnerAdsLanding(): Promise<void> {
  try {
    if (typeof window === "undefined") return;
    const utm = ownerAdsUtm(window.location.search);
    if (!Object.keys(utm).length) return;
    if (sessionStorage.getItem(SESSION_FLAG)) return;
    sessionStorage.setItem(SESSION_FLAG, "1");
    let sid = sessionStorage.getItem("rt_sid");
    if (!sid) {
      sid = crypto.randomUUID();
      sessionStorage.setItem("rt_sid", sid);
    }
    const { supabase } = await import("@/lib/supabaseClient");
    await supabase.from("cta_analytics").insert({
      cta_type: "owner_ads_landing",
      page_path: window.location.pathname,
      session_id: sid,
      metadata: ownerAdsLandingMetadata(window.location.search),
    });
  } catch {
    /* measurement must never interrupt the page */
  }
}
