// Pure helpers for the real Firecrawl balance (unit-tested). Low-credit threshold mirrors firecrawl_record_balance.
export const FIRECRAWL_LOW_CREDITS = 500;

/** Parses Firecrawl GET /v2/team/credit-usage (shape: { data: { remainingCredits, planCredits, billingPeriodEnd } }). */
export function parseCreditUsage(j: unknown): { remaining: number; plan: number | null; periodEnd: string | null } | null {
  const d = ((j as { data?: Record<string, unknown> })?.data ?? j) as Record<string, unknown> | undefined;
  const raw = d?.remainingCredits ?? d?.remaining_credits;
  if (raw == null || raw === '' || typeof raw === 'boolean') return null;
  const remaining = Number(raw);
  if (!Number.isFinite(remaining) || remaining < 0) return null;
  const plan = Number(d?.planCredits ?? d?.plan_credits);
  const end = (d?.billingPeriodEnd ?? d?.billing_period_end) as string | undefined;
  return { remaining, plan: Number.isFinite(plan) ? plan : null, periodEnd: end ?? null };
}


export const isLowBalance = (remaining: number) => remaining < FIRECRAWL_LOW_CREDITS;

export const isFirecrawlCreditFailure = (status: number, body: string) => status === 402 || (status === 403 && /Credit limit reached/i.test(body));

/** Snapshot of the firecrawl_usage row read after firecrawl_reserve_credits refused. */
export interface FirecrawlUsageSnapshot {
  paused_until?: string | null;
  credits_used?: number | null;
  credit_limit?: number | null;
  day?: string | null;
  day_used?: number | null;
  daily_limit?: number | null;
}

export type FirecrawlReserveRefusalKind = "paused_402" | "monthly_cap" | "daily_cap" | "daily_reserve" | "unknown";

/** Who is spending: phone recovery gets a reserved slice of the daily cap. */
export type FirecrawlPurpose = "phone_recovery" | "other";

/**
 * Slice of the internal daily cap reserved for phone recovery (Adrian,
 * 20 Dec 2026): collection consumed the shared 160-credit daily cap before
 * the recovery batches, which then failed all evening. 60 credits cover at
 * least 12 estimated 5-credit stealth recovery calls that collection/SEO
 * cannot touch; the slice is released to everyone at 21:00 Bucharest, after
 * the last recovery batch (20:15), so the 22:00 collection can still use
 * whatever recovery left unused. Mirrored in the reserve RPC migration.
 */
export const FIRECRAWL_PHONE_RECOVERY_DAILY_RESERVE = 60;
export const FIRECRAWL_PHONE_RECOVERY_RESERVE_RELEASE_HOUR = 21;

/** Daily credits a purpose may use in total today, given the Bucharest hour. */
export function firecrawlEffectiveDailyLimit(
  dailyLimit: number,
  purpose: FirecrawlPurpose,
  bucharestHour: number,
): number {
  if (purpose === "phone_recovery" || bucharestHour >= FIRECRAWL_PHONE_RECOVERY_RESERVE_RELEASE_HOUR) {
    return dailyLimit;
  }
  return Math.max(0, dailyLimit - FIRECRAWL_PHONE_RECOVERY_DAILY_RESERVE);
}

/**
 * Why firecrawl_reserve_credits returned false. The RPC answers only a boolean,
 * so the caller reads the usage row and this policy names the real cause:
 * a genuine provider 402 pause, the monthly plan cap, or the internal daily
 * cap (which resets at Bucharest midnight and is neither a 402 nor the
 * monthly quota). The old note conflated all three and sent diagnosis wrong.
 */
export function classifyFirecrawlReserveRefusal(
  usage: FirecrawlUsageSnapshot | null | undefined,
  estimatedCredits: number,
  now: Date,
  todayBucharest: string,
  purpose: FirecrawlPurpose = "other",
  bucharestHour: number = 0,
): { kind: FirecrawlReserveRefusalKind; message: string } {
  const suffix = " — apelul Firecrawl nu a fost făcut, se folosește doar scraperul intern.";
  if (!usage) {
    return {
      kind: "unknown",
      message: `Rezervarea Firecrawl a fost refuzată, cauza nu a putut fi citită${suffix}`,
    };
  }
  const pausedUntil = usage.paused_until ? Date.parse(usage.paused_until) : NaN;
  if (Number.isFinite(pausedUntil) && pausedUntil > now.getTime()) {
    return {
      kind: "paused_402",
      message: `Firecrawl este pe pauză după un 402 real de la furnizor, până la ${usage.paused_until}${suffix}`,
    };
  }
  const creditsUsed = Number(usage.credits_used);
  const creditLimit = Number(usage.credit_limit);
  if (Number.isFinite(creditsUsed) && Number.isFinite(creditLimit) && creditsUsed + estimatedCredits > creditLimit) {
    return {
      kind: "monthly_cap",
      message: `Cota lunară Firecrawl a fost atinsă (${creditsUsed}/${creditLimit} credite folosite)${suffix}`,
    };
  }
  const dayUsed = usage.day === todayBucharest ? Number(usage.day_used) : 0;
  const dailyLimit = Number(usage.daily_limit);
  const effectiveLimit = Number.isFinite(dailyLimit)
    ? firecrawlEffectiveDailyLimit(dailyLimit, purpose, bucharestHour)
    : NaN;
  if (Number.isFinite(dayUsed) && Number.isFinite(dailyLimit) && dayUsed + estimatedCredits > dailyLimit) {
    return {
      kind: "daily_cap",
      message: `Plafonul zilnic intern Firecrawl a fost atins (${dayUsed}/${dailyLimit} credite azi, apel estimat ${estimatedCredits}); se resetează la miezul nopții (Europe/Bucharest), nu e 402 de la furnizor și nu e cota lunară${suffix}`,
    };
  }
  if (Number.isFinite(dayUsed) && Number.isFinite(effectiveLimit) && dayUsed + estimatedCredits > effectiveLimit && effectiveLimit < dailyLimit) {
    return {
      kind: "daily_reserve",
      message: `Felia zilnică Firecrawl rezervată recuperării telefoanelor (${FIRECRAWL_PHONE_RECOVERY_DAILY_RESERVE} din ${dailyLimit} credite, folosite azi ${dayUsed}, apel estimat ${estimatedCredits}) nu poate fi folosită de colectare/alte apeluri; se eliberează la ora ${FIRECRAWL_PHONE_RECOVERY_RESERVE_RELEASE_HOUR}:00 (Europe/Bucharest), nu e 402 de la furnizor și nu e cota lunară${suffix}`,
    };
  }
  return {
    kind: "unknown",
    message: `Rezervarea Firecrawl a fost refuzată, cauza nu reiese din contor${suffix}`,
  };
}
