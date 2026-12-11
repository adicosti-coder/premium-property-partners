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
