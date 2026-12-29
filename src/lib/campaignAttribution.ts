/**
 * Campaign & Outreach Attribution (first-touch)
 * ---------------------------------------------
 * Captures where an owner lead came from so every form submission can be
 * attributed back to a campaign, a WhatsApp outreach link sent by Andrei,
 * or an organic visit.
 *
 * Captured once per session and stored in sessionStorage. First touch wins
 * between campaign touches, with one exception: a campaign touch (UTM /
 * click id / outreach tag) overwrites an earlier organic-referrer-only
 * capture, so a visitor who first arrived organically and later clicks an
 * ad in the same session is still attributed to the campaign.
 * No personal data is stored here — only marketing parameters that were
 * already present in the URL the visitor opened.
 */

const STORAGE_KEY = "campaign_attribution_v1";

export interface CampaignAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  /** Google Ads / Meta Ads click identifiers */
  gclid?: string;
  fbclid?: string;
  /** Short outreach tag we use in WhatsApp/SMS links: ?src=andrei_wa */
  src?: string;
  /** Prospect id when the link was generated from the scraper pipeline */
  prospect_id?: string;
  /** First page the visitor landed on + external referrer */
  landing_path?: string;
  referrer?: string;
  captured_at?: string;
  /** Active A/B variant of the owners-page hero CTA ("A" | "B"). */
  cta_variant?: string;
}


const PARAM_KEYS: Array<keyof CampaignAttribution> = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "gclid",
  "fbclid",
  "src",
  "prospect_id",
];

const clean = (value: string | null): string | undefined => {
  if (!value) return undefined;
  const trimmed = value.trim().slice(0, 120);
  return trimmed.length ? trimmed : undefined;
};

const read = (): CampaignAttribution | null => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CampaignAttribution) : null;
  } catch {
    return null;
  }
};

const hasCampaignParams = (a: CampaignAttribution): boolean =>
  PARAM_KEYS.some((key) => Boolean(a[key]));

/**
 * Capture attribution from the current URL. Safe to call on every route
 * change — a campaign capture is never overwritten, but it replaces an
 * earlier organic-referrer-only capture in the same session.
 */
export function captureCampaignAttribution(): CampaignAttribution | null {
  if (typeof window === "undefined") return null;

  const existing = read();
  if (existing && hasCampaignParams(existing)) return existing;

  try {
    const params = new URLSearchParams(window.location.search);
    const attribution: CampaignAttribution = {};

    for (const key of PARAM_KEYS) {
      const value = clean(params.get(key));
      if (value) attribution[key] = value;
    }

    // Organic first touch already stored and this page brings no campaign
    // parameters either: keep the original capture untouched.
    if (existing && !hasCampaignParams(attribution)) return existing;
    // Campaign touch replacing an organic capture keeps the A/B variant
    // already shown in this session.
    if (existing?.cta_variant) attribution.cta_variant = existing.cta_variant;

    const referrer = clean(document.referrer);
    const isExternalReferrer =
      referrer && !referrer.includes(window.location.hostname);

    // Nothing worth storing (organic direct visit with no referrer)
    if (!Object.keys(attribution).length && !isExternalReferrer) return null;

    attribution.landing_path = window.location.pathname.slice(0, 200);
    // A campaign touch is attributed to the campaign, not the referrer.
    if (isExternalReferrer && !hasCampaignParams(attribution)) attribution.referrer = referrer;
    attribution.captured_at = new Date().toISOString();

    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(attribution));
    return attribution;
  } catch {
    return null;
  }
}

/** Current session attribution, if any. */
export function getCampaignAttribution(): CampaignAttribution | null {
  return read();
}

/**
 * Record the active CTA A/B variant so every lead submitted in this session
 * can be attributed to the variant that was actually shown.
 */
export function setCtaVariant(variant: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = read() ?? {};
    if (current.cta_variant === variant) return;
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...current, cta_variant: variant }),
    );
  } catch {
    /* ignore */
  }
}

/** Active CTA variant for this session, if one was recorded. */
export function getCtaVariant(): string | undefined {
  return read()?.cta_variant;
}


/**
 * Merge attribution into a lead's `simulation_data` payload.
 * No-op when the visitor has no campaign/outreach context.
 */
export function withCampaignTracking<
  T extends Record<string, unknown> | null | undefined,
>(simulationData: T): Record<string, unknown> | T {
  const attribution = read() ?? captureCampaignAttribution();
  if (!attribution) return simulationData;
  return {
    ...(simulationData ?? {}),
    attribution,
  };
}

/**
 * Human-readable suffix appended to the lead `source` column so the admin
 * inbox shows the channel at a glance (e.g. `quick_form:google_cpc`).
 */
export function campaignSourceSuffix(): string {
  const a = read();
  if (!a) return "";
  const label = a.src || [a.utm_source, a.utm_medium].filter(Boolean).join("_");
  if (!label) return a.gclid ? "google_ads" : a.fbclid ? "meta_ads" : "";
  return label.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
}

/**
 * Campaign label of a saved lead for Admin lists and exports. Reads the legacy
 * top-level keys first, then the `attribution` object forms actually save.
 */
export function leadCampaignLabel(simulationData: unknown): string {
  const sim = (simulationData && typeof simulationData === "object" ? simulationData : {}) as Record<string, unknown>;
  const attr = (sim.attribution && typeof sim.attribution === "object" ? sim.attribution : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : "");
  const top = str(sim.campaign) || str(sim.utm_campaign);
  if (top) return top;
  const channel = [str(attr.utm_source), str(attr.utm_medium)].filter(Boolean).join("/");
  const campaign = str(attr.utm_campaign);
  if (campaign) return channel ? `${channel} · ${campaign}` : campaign;
  return channel || str(attr.src) || (str(attr.fbclid) ? "meta_ads" : str(attr.gclid) ? "google_ads" : "");
}
