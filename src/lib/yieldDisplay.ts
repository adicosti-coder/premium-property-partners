import { calculateHotelNetIncome, MANAGEMENT_POLICY } from "./managementPolicy";

/**
 * Single display/parsing policy for public yield figures.
 *
 * Cap scope (Adrian's decision, 18 Dec 2026, extending the 13 Dec 2026
 * decision): the 9.4% display cap applies on EVERY public yield surface —
 * calculators, /investitii recommendations, cards, property page,
 * comparison, PDFs and Andrei's prompt. The formatter therefore caps by
 * default; { cap: false } is only for internal exact values that are
 * stored, never displayed (e.g. the roi_percentage written from Admin).
 * Monthly net income stays calculated and uncapped everywhere.
 *
 * Deliberate exception, preserved consciously: one investment-catalogue
 * listing stays at 11.0% in the full catalogue after subscription
 * (Adrian's decision, 9 Dec 2026); preview cards show only the range.
 * Callers on that surface pass { catalogueException: true } and exactly
 * 11.0% — nothing else — shows exact.
 */
export const YIELD_DISPLAY_CAP_PCT = MANAGEMENT_POLICY.yieldMax * 100; // 9.4
export const YIELD_CATALOGUE_EXCEPTION_PCT = 11.0;

/**
 * Explanatory note for the 9.4% cap (Adrian's wording, 18 Dec 2026), so the
 * cap reads as a prudence threshold, not an arbitrary cut. Standard variant
 * under the calculators and on /investitii; short variant on cards.
 */
export type YieldCapNoteVariant = "standard" | "short";

export const YIELD_CAP_NOTE: Record<YieldCapNoteVariant, Record<YieldLanguage, string>> = {
  standard: {
    ro: "Notă metodologică privind plafonul de 9,4%: Toate estimările afișate în calculatoarele RealTrust sunt plafonate conservator la un randament net anualizat de 9,4%, astfel încât să oferim o promisiune unitară și realistă la nivelul întregului portofoliu. Anumite proprietăți sau simulări pot genera în scenarii specifice randamente brute mai mari (sau un ROI superior atunci când se includ aprecierea valorii imobilului ori efectul de levier bancar), însă pentru proiecțiile standard folosim acest prag de prudență.",
    en: "Methodological note on the 9.4% cap: All estimates shown in the RealTrust calculators are conservatively capped at a 9.4% annualised net yield, so that we offer a single, realistic promise across the whole portfolio. Certain properties or simulations may generate higher gross yields in specific scenarios (or a higher ROI when property appreciation or bank leverage is included), but for standard projections we use this prudence threshold.",
  },
  short: {
    ro: "Randament net anualizat plafonat conservator la 9,4% pentru comparabilitate uniformă; scenariile brute sau cele care includ aprecierea capitalului / efectul de levier pot depăși acest prag.",
    en: "Annualised net yield conservatively capped at 9.4% for uniform comparability; gross scenarios or those including capital appreciation / leverage may exceed this threshold.",
  },
};

export function yieldCapNote(
  variant: YieldCapNoteVariant = "standard",
  language: YieldLanguage = "ro",
): string {
  return YIELD_CAP_NOTE[variant][language];
}

export type YieldLanguage = "ro" | "en";

function pctNumber(value: number, language: YieldLanguage, decimals: number): string {
  const fixed = value.toFixed(decimals);
  return language === "ro" ? fixed.replace(".", ",") : fixed;
}

export interface YieldDisplayOptions {
  /** Default true on every public surface; false only for internal stored values. */
  cap?: boolean;
  decimals?: number;
  /** Full investment catalogue only: exactly 11.0% shows exact (see header). */
  catalogueException?: boolean;
}

/**
 * Format a yield percentage for public display.
 * - invalid / non-finite → null (caller hides the figure, never shows absurd values)
 * - capped by default: above 9.4% shows „până la 9,4%” / “up to 9.4%”,
 *   except the named 11.0% catalogue exception when opted in
 * - at or below 9.4% the exact figure, Romanian comma decimal in ro
 */
export function formatYieldPct(
  value: number | null | undefined,
  language: YieldLanguage = "ro",
  options: YieldDisplayOptions = {},
): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  const decimals = options.decimals ?? 1;
  const isCatalogueException =
    options.catalogueException === true &&
    Math.abs(value - YIELD_CATALOGUE_EXCEPTION_PCT) < 0.05;
  if (options.cap !== false && !isCatalogueException && value > YIELD_DISPLAY_CAP_PCT) {
    return language === "ro"
      ? `până la ${pctNumber(YIELD_DISPLAY_CAP_PCT, "ro", 1)}%`
      : `up to ${pctNumber(YIELD_DISPLAY_CAP_PCT, "en", 1)}%`;
  }
  return `${pctNumber(value, language, decimals)}%`;
}

/**
 * Parse a stored percent text such as "19.7%", "19,7%", "11%" or "8.5".
 * Returns null for anything that is not a single sane percentage, so a
 * malformed value is hidden instead of displayed.
 */
export function parsePercentValue(text: string | number | null | undefined): number | null {
  if (text == null) return null;
  if (typeof text === "number") return Number.isFinite(text) ? text : null;
  const cleaned = text.trim().replace(/%$/, "").trim();
  if (!/^-?\d{1,3}([.,]\d{1,3})?$/.test(cleaned)) return null;
  const value = Number(cleaned.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

/** Format a stored roi_percentage text for display; never doubles the %. */
export function formatStoredRoi(
  text: string | number | null | undefined,
  language: YieldLanguage = "ro",
  options: YieldDisplayOptions = {},
): string | null {
  return formatYieldPct(parsePercentValue(text), language, options);
}

export interface RevenueRange {
  low: number;
  high: number;
  mid: number;
}

const NUMBER_RE = /\d{1,3}(?:[.\s]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?/g;

function parseAmount(token: string): number | null {
  // Romanian amounts: "." or space groups thousands, "," is the decimal mark.
  const normalized = token.replace(/[\s.]/g, "").replace(",", ".");
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Parse an estimated_revenue text as a range, never by concatenating digits.
 * "821–1125 €/lună" → { low: 821, high: 1125, mid: 973 }
 * "950 €/lună" → { low: 950, high: 950, mid: 950 }
 * Invalid, empty or absurd values → null (caller hides the figure).
 */
export function parseEstimatedRevenue(
  text: string | number | null | undefined,
): RevenueRange | null {
  if (text == null) return null;
  if (typeof text === "number") {
    return Number.isFinite(text) && text > 0 && text <= 100_000
      ? { low: text, high: text, mid: text }
      : null;
  }
  const tokens = text.match(NUMBER_RE) ?? [];
  // A monthly revenue text carries at most a low–high pair; more numbers
  // means the text is not a plain revenue figure.
  if (tokens.length === 0 || tokens.length > 2) return null;
  const amounts = tokens.map(parseAmount);
  if (amounts.some((a) => a == null || a > 100_000)) return null;
  const [first, second] = amounts as number[];
  const low = Math.min(first, second ?? first);
  const high = Math.max(first, second ?? first);
  return { low, high, mid: (low + high) / 2 };
}

/** Annualised display text for a monthly revenue range, or null to hide. */
export function annualRevenueText(
  text: string | number | null | undefined,
  language: YieldLanguage = "ro",
): string | null {
  const range = parseEstimatedRevenue(text);
  if (!range) return null;
  const fmt = (n: number) => Math.round(n).toLocaleString(language === "ro" ? "ro-RO" : "en-GB");
  return range.low === range.high
    ? `€${fmt(range.low * 12)}`
    : `€${fmt(range.low * 12)}–${fmt(range.high * 12)}`;
}

/**
 * Admin investment ROI, aligned with the shared policy used by the public
 * calculators: 70% occupancy, channel fees 15% of gross, owner utilities
 * €120/month, Standard commission 20% + VAT on net receipts (gross minus
 * channel fees; utilities never reduce the base), illustrative tax 7% —
 * the same assumptions the acquisition calculator discloses. Figures
 * exclude VAT on the commission, as disclosed on the public pages.
 */
export function calculateInvestmentRoi(input: {
  nightlyRate: number | null | undefined;
  capital: number | null | undefined;
}): { roiPct: number; roiText: string; monthlyNet: number; monthlyGross: number; revenueText: string } | null {
  const rate = input.nightlyRate;
  const capital = input.capital;
  if (!rate || !capital || !Number.isFinite(rate) || !Number.isFinite(capital) || rate <= 0 || capital <= 0) {
    return null;
  }
  const monthlyGross = rate * 30 * MANAGEMENT_POLICY.occupancyDefault;
  const managed = calculateHotelNetIncome({
    gross: monthlyGross,
    channelFees: monthlyGross * 0.15,
    utilities: 120,
    commissionRate: MANAGEMENT_POLICY.commissionDefault,
  });
  const monthlyNet = managed.netIncome; // definiția unică a lui „net”, cu impozit ilustrativ 7%
  const roiPct = (monthlyNet * 12 / capital) * 100;
  return {
    roiPct,
    // Internal stored value (roi_percentage written from Admin), never
    // displayed as-is: public surfaces cap it through formatStoredRoi.
    roiText: formatYieldPct(roiPct, "ro", { cap: false }) ?? "",
    monthlyNet,
    monthlyGross,
    revenueText: `${Math.round(monthlyNet)}–${Math.round(monthlyGross)} €/lună`,
  };
}
