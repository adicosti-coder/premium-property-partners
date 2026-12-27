import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");
const sql = read("supabase/migrations/20261227175500_email-nelivrate-trigger.sql");
const health = read("supabase/functions/email-domain-health/index.ts");
const alert = read("supabase/functions/prospect-new-listings-alert/index.ts");
const teamEmail = read("supabase/functions/_shared/teamEmail.ts");
const panel = read("src/components/admin/EmailFailuresPanel.tsx");
const contracts = read("src/components/admin/ContractManager.tsx");

describe("garda emailuri nelivrate: fără rafale, fără false nelivrate", () => {
  it("migrarea scoate triggerul per-anunț și funcția lui din live", () => {
    expect(sql).toContain(
      "DROP TRIGGER IF EXISTS trg_prospect_new_listing_alert ON public.prospect_listings",
    );
    expect(sql).toContain("notify_new_prospect_listing_immediate");
    expect(sql).toContain("DROP FUNCTION IF EXISTS");
    // Nu recreează triggerul și nu deschide nimic spre anon/authenticated.
    expect(sql).not.toContain("CREATE TRIGGER");
    expect(sql).not.toContain("CREATE POLICY");
    expect(sql).not.toContain("GRANT");
  });

  it("migrarea confirmă rândurile deja retrimise, fără ștergeri", () => {
    expect(sql).toContain("SET acknowledged_at = resent_at");
    expect(sql).toContain("WHERE acknowledged_at IS NULL");
    expect(sql).toContain("AND resent_at IS NOT NULL");
    expect(sql).not.toMatch(/DELETE\s+FROM\s+public\.admin_email_failures/i);
  });

  it("retrimiterea automată reușită confirmă rândul, cu cheie de idempotență", () => {
    expect(health).toContain("acknowledged_at: now");
    expect(health).toContain("idempotencyKey: `email-failure-retry-${row.id as string}`");
  });

  it("alerta de anunțuri noi revendică atomic fereastra înainte de trimitere", () => {
    // Compare-and-set pe watermark: o singură rulare trimite, restul ies tăcut.
    expect(alert).toContain('.update({ last_alerted_at: windowEnd, last_count: rows.length })');
    expect(alert).toContain('claimQuery.eq("last_alerted_at", state.last_alerted_at)');
    expect(alert).toContain("duplicate: true");
    // Revendicarea e înainte de trimiterea emailului.
    expect(alert.indexOf("duplicate: true")).toBeLessThan(alert.indexOf("sendTeamEmail("));
    // Cheie de idempotență per fereastră, nu la retrimiterea manuală (force).
    expect(alert).toContain("prospect-new-listings-${since}-${windowEnd}-${rows.length}");
  });

  it("reîncercarea 429 așteaptă peste o secundă, nu în aceeași fereastră", () => {
    expect(teamEmail).toContain("maxAttempts: 3, baseDelayMs: 1200");
  });

  it("panourile nu mai arată rândurile deja retrimise ca nelivrate", () => {
    expect(panel).toContain('.is("resent_at", null)');
    expect(contracts).toContain('.is("resent_at", null)');
    // Textul nu mai cere contactare manuală pentru alerte deja retrimise.
    expect(contracts).not.toContain("Contactează manual și marchează rezolvat");
  });
});
