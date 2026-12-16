import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Regresie 16 decembrie 2026: la reactivare, automation-anomaly-notifier a
 * primit HTTP 500 și nu a trimis niciun email. Cauza: apela
 * send-transactional-email prin supabase.functions.invoke doar cu cheia de
 * serviciu în Authorization, dar funcția de email recunoaște apelul intern
 * numai prin antetele x-webhook-secret (= cheia de serviciu) sau
 * x-cron-secret (_shared/cronAuth.ts:isInternalCall), deci apelul cădea pe
 * verificarea de administrator și era respins. Același tipar îl folosesc
 * ceilalți apelanți interni (chat-conversation-summary, seo-weekly-report,
 * submit-lead etc.).
 */
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

describe("automation-anomaly-notifier internal email auth", () => {
  it("sends x-webhook-secret with the service key to send-transactional-email", () => {
    const text = read("supabase/functions/automation-anomaly-notifier/index.ts");
    const invoke = text.slice(text.indexOf('functions.invoke("send-transactional-email"'));
    expect(invoke).toContain(
      'headers: { "x-webhook-secret": Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "" }',
    );
  });

  it("send-transactional-email still gates internal callers via isInternalCall", () => {
    const email = read("supabase/functions/send-transactional-email/index.ts");
    expect(email).toContain("isInternalCall(req)");
    const cronAuth = read("supabase/functions/_shared/cronAuth.ts");
    expect(cronAuth).toContain('req.headers.get("x-webhook-secret")');
    expect(cronAuth).toContain('req.headers.get("x-cron-secret")');
  });
});
