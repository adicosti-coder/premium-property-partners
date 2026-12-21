import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  META_UNDELIVERABLE_ERROR_CODE,
  OWNER_OUTREACH_DAILY_CAP,
  isMetaUndeliverableStatus,
  shouldReleaseFirstContactClaimOnDeliveryStatus,
} from "../../supabase/functions/_shared/ownerOutreachAutomation";

/**
 * Gardă eliberarea contorului la număr fără WhatsApp (Adrian, 21 dec 2026):
 * primele două trimiteri de prim contact au eșuat asincron cu eroarea Meta
 * 131026 „Message undeliverable”, iar claim-urile au rămas consumate (2/10).
 * Eșecul definitiv eliberează claim-ul și marchează numărul DNC; orice alt
 * eșec îl păstrează. Pragurile >60/85 și plafonul de 10/zi nu se schimbă.
 */
const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const webhook = read("supabase/functions/wa-andrei-webhook/index.ts");
const policy = read("supabase/functions/_shared/ownerOutreachAutomation.ts");
const migration = read(
  "supabase/migrations/20261221120000_eliberare-contor-numar-fara-whatsapp.sql",
);
const drizzleMigration = read(
  "drizzle/migrations/0235_apply_20261221120000_eliberare_contor_numar_fara_whatsapp.sql",
);

describe("first-contact counter release on undeliverable number", () => {
  it("only the definitive 131026 failure releases the claim", () => {
    expect(META_UNDELIVERABLE_ERROR_CODE).toBe(131026);
    expect(isMetaUndeliverableStatus("failed", [{ code: 131026 }])).toBe(true);
    expect(isMetaUndeliverableStatus("failed", [{ code: "131026" }])).toBe(true);
    expect(
      shouldReleaseFirstContactClaimOnDeliveryStatus("failed", [{ code: 131026 }]),
    ).toBe(true);
    // Alt eșec de livrare: rezultatul poate fi incert, claim-ul rămâne.
    expect(
      shouldReleaseFirstContactClaimOnDeliveryStatus("failed", [{ code: 131047 }]),
    ).toBe(false);
    expect(shouldReleaseFirstContactClaimOnDeliveryStatus("failed", [])).toBe(false);
    expect(shouldReleaseFirstContactClaimOnDeliveryStatus("failed", null)).toBe(false);
    expect(
      shouldReleaseFirstContactClaimOnDeliveryStatus("delivered", [{ code: 131026 }]),
    ).toBe(false);
    expect(
      shouldReleaseFirstContactClaimOnDeliveryStatus("read", [{ code: 131026 }]),
    ).toBe(false);
  });

  it("webhook releases the claim and marks the number no-WhatsApp", () => {
    expect(webhook).toContain("shouldReleaseFirstContactClaimOnDeliveryStatus(state, st?.errors)");
    expect(webhook).toContain('"release_owner_first_contact"');
    expect(webhook).toContain("isFirstContactSource(queueRow.source)");
    // Callback timpuriu, înainte de salvarea wa_message_id: eliberare pe număr.
    expect(webhook).toContain('.from("owner_first_contact_claims")');
    expect(webhook).toContain('.eq("status", "claimed")');
    // Marcajul fără WhatsApp rămâne: DNC + anularea rândurilor în așteptare.
    expect(webhook).toContain('.from("wa_dnc_list").upsert({');
    expect(webhook).toContain('label: "fără WhatsApp / nelivrabil"');
    expect(webhook).toContain('last_error: "undeliverable_131026: număr fără WhatsApp"');
  });

  it("migration releases already-failed claims, logged and reversible", () => {
    expect(migration).toContain("owner_first_contact_release_log");
    expect(migration).toContain("eliberare-contor-131026-2026-12-21");
    expect(migration).toContain("undeliverable_131026%");
    expect(migration).toContain("DELETE FROM public.owner_first_contact_claims");
    expect(migration).toContain("INSERT INTO public.wa_dnc_list");
    expect(drizzleMigration).toBe(migration);
  });

  it("thresholds and daily cap stay Adrian's", () => {
    expect(OWNER_OUTREACH_DAILY_CAP).toBe(10);
    expect(policy).toContain("scor > 60");
    expect(policy).toContain("prag 85");
  });
});
