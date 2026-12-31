import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  extractPreviewUrl,
  normalizeSentButtons,
  waDecisionAlerts,
  waDecisionAutoAckKinds,
  waDecisionReasonRo,
} from "../../supabase/functions/_shared/waDecisionLog";

// Jurnalul de decizii (Adrian, 24 dec 2026): după garda doi pași și
// închiderea ieșirilor, o blocare corectă și o tăcere defectă arătau la fel
// în Admin. Fiecare încercare prin poarta comună se salvează cu ruta,
// clasificarea, decizia și motivul în română; butoanele trimise se
// înregistrează; blocarea fără pasul 2, refuzul fără do-not-contact și
// fereastra sub 4 ore ridică alertă.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const sender = read("../../supabase/functions/wa-andrei-send/index.ts");
const notifier = read(
  "../../supabase/functions/automation-anomaly-notifier/index.ts",
);
const panel = read("../components/admin/OwnerRepliesPanel.tsx");
const migration = read(
  "../../supabase/migrations/20261224223000_wa_decision_log.sql",
);
const drizzleMigration = read(
  "../../drizzle/migrations/0246_apply_20261224223000_wa_decision_log.sql",
);

const now = Date.parse("2026-12-24T20:00:00.000Z");
const in2h = new Date(now + 2 * 3_600_000).toISOString();
const in10h = new Date(now + 10 * 3_600_000).toISOString();

describe("jurnalul de decizii WhatsApp", () => {
  it("blocarea fără pasul 2 ridică alertă; pasul 2 trimis nu", () => {
    expect(waDecisionAlerts({
      route: "wa-andrei-send", decision: "blocked",
      reasonCode: "two_step_step2_only:owner_collab_yes",
    }, now)).toContain("blocked_without_step2");
    expect(waDecisionAlerts({
      route: "wa-andrei-send", decision: "blocked",
      reasonCode: "two_step_step2_incomplete",
    }, now)).toContain("blocked_without_step2");
    expect(waDecisionAlerts({
      route: "wa-andrei-send", decision: "blocked",
      reasonCode: "two_step_step2_only:ai_reply", step2Sent: true,
    }, now)).not.toContain("blocked_without_step2");
    // O blocare de ritm nu e o tăcere fără pasul 2.
    expect(waDecisionAlerts({
      route: "wa-andrei-send", decision: "blocked",
      reasonCode: "rate_limit_24h",
    }, now)).toEqual([]);
  });

  it("refuzul fără do-not-contact ridică alertă; cu DNC scris nu", () => {
    expect(waDecisionAlerts({
      route: "wa-andrei-send", decision: "blocked",
      reasonCode: "owner_refused", hasDnc: false,
    }, now)).toContain("refusal_without_dnc");
    expect(waDecisionAlerts({
      route: "automation-anomaly-notifier", decision: "alert",
      reasonCode: "refusal_without_dnc", hasDnc: false,
    }, now)).toContain("refusal_without_dnc");
    expect(waDecisionAlerts({
      route: "wa-andrei-send", decision: "blocked",
      reasonCode: "owner_refused", hasDnc: true,
    }, now)).not.toContain("refusal_without_dnc");
  });

  it("fereastra sub 4 ore alertează doar cât proprietarul așteaptă", () => {
    expect(waDecisionAlerts({
      route: "automation-anomaly-notifier", decision: "alert",
      reasonCode: "window_under_4h", windowExpiresAt: in2h,
      awaitingReply: true,
    }, now)).toContain("window_under_4h");
    expect(waDecisionAlerts({
      route: "wa-andrei-send", decision: "sent",
      windowExpiresAt: in2h, awaitingReply: false,
    }, now)).toEqual([]);
    expect(waDecisionAlerts({
      route: "automation-anomaly-notifier", decision: "alert",
      reasonCode: "window_under_4h", windowExpiresAt: in10h,
      awaitingReply: true,
    }, now)).toEqual([]);
  });

  it("livrarea mesajului aprobat confirmă anomalia de așteptare, nu refuzul", () => {
    // Cazul Valentina (27 dec 2026): blocare de ritm + anomalie de fereastră,
    // apoi mesajul aprobat livrat în fereastră — anomalia se închide singură.
    const sent = {
      route: "wa-andrei-send", decision: "sent" as const,
      conversationId: "conv-1", autoKind: "owner_message_approved",
    };
    expect(waDecisionAutoAckKinds(sent)).toEqual([
      "window_under_4h", "blocked_without_step2",
    ]);
    expect(waDecisionAutoAckKinds({
      ...sent, autoKind: "owner_correction_approved",
    })).toContain("window_under_4h");
    // Refuzul fără do-not-contact nu se confirmă niciodată la trimitere.
    expect(waDecisionAutoAckKinds(sent)).not.toContain("refusal_without_dnc");
    // Trimitere automată obișnuită, eșec sau lipsa conversației: nimic.
    expect(waDecisionAutoAckKinds({ ...sent, autoKind: "ai_reply" })).toEqual([]);
    expect(waDecisionAutoAckKinds({ ...sent, decision: "failed" })).toEqual([]);
    expect(waDecisionAutoAckKinds({ ...sent, decision: "blocked" })).toEqual([]);
    expect(waDecisionAutoAckKinds({ ...sent, conversationId: null })).toEqual([]);
  });

  it("închiderea de refuz livrată confirmă blocked_without_step2 (George)", () => {
    // George, 30 dec 2026: „nu sunt interasat” → pasul 2 blocat, anomalie
    // critică; apoi „Nu doresc”, închiderea livrată și citită 19:37 —
    // anomalia trebuie să se confirme singură, fără Admin manual.
    for (const autoKind of ["owner_two_step_optout", "quick_no", "quick_stop"]) {
      expect(waDecisionAutoAckKinds({
        route: "wa-andrei-send", decision: "sent",
        conversationId: "conv-george", autoKind,
      })).toEqual(["blocked_without_step2"]);
    }
    // Niciodată refusal_without_dnc, niciodată la eșec/blocare.
    expect(waDecisionAutoAckKinds({
      route: "wa-andrei-send", decision: "failed",
      conversationId: "conv-george", autoKind: "owner_two_step_optout",
    })).toEqual([]);
    const webhook = read("../../supabase/functions/wa-andrei-webhook/index.ts");
    expect(webhook).toContain("autoAckBlockedWithoutStep2OnRefusalDelivery");
    expect(webhook).toContain('state === "delivered" || state === "read"');
  });

  it("motivele sunt în română, inclusiv varianta neaprobată numită", () => {
    expect(waDecisionReasonRo("two_step_step2_only:owner_collab_yes"))
      .toContain("pasul 2 aprobat cu butoane");
    expect(waDecisionReasonRo("owner_refused")).toContain("refuz");
    expect(waDecisionReasonRo("window_under_4h")).toContain("sub 4 ore");
    expect(waDecisionReasonRo(null)).toContain("Fără motiv");
  });

  it("butoanele trimise și linkul de previzualizare se înregistrează exact", () => {
    expect(normalizeSentButtons([
      { id: "da", title: "DA, publicați" },
      { id: "intrebare", title: "Am o întrebare" },
      { id: "nu", title: "Nu doresc" },
      { id: "extra", title: "Extra" },
    ])).toEqual([
      { id: "da", title: "DA, publicați" },
      { id: "intrebare", title: "Am o întrebare" },
      { id: "nu", title: "Nu doresc" },
    ]);
    expect(extractPreviewUrl(
      "Previzualizare: https://realtrust.ro/e/abc123. Răspundeți DA.",
    )).toBe("https://realtrust.ro/e/abc123");
    expect(extractPreviewUrl("fără link")).toBeNull();
  });

  it("poarta comună scrie jurnalul la blocat, eșuat și trimis", () => {
    expect(sender).toContain("logWaDecision");
    expect(sender).toContain('decision: "blocked"');
    expect(sender).toContain('decision: "failed"');
    expect(sender).toContain('decision: "sent"');
    // Butoanele trimise ajung în wa_messages, nu doar apăsările.
    expect(sender).toContain("buttons_sent: sentButtons");
    expect(sender).toContain('message_type: sentButtons.length ? "interactive"');
  });

  it("detectorii periodici acoperă fereastra și refuzul fără DNC", () => {
    expect(notifier).toContain('reasonCode: "window_under_4h"');
    expect(notifier).toContain('reasonCode: "refusal_without_dnc"');
    expect(notifier).toContain("isClearRefusal");
  });

  it("jurnalul e vizibil în Răspunsuri și migrarea e oglindită", () => {
    expect(panel).toContain("wa_decision_log");
    expect(panel).toContain("Ultima decizie");
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.wa_decision_log");
    expect(migration).toContain("buttons_sent jsonb");
    expect(migration).toContain("has_role(auth.uid(), 'admin')");
    expect(drizzleMigration).toBe(migration);
  });
});
