import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gardă marcarea plății (Adrian, 19 dec 2026): plata sandbox RT-8UH9HU a
 * fost confirmată de Stripe, evenimentul procesat, dar rezervarea a rămas
 * pending — handler-ul ignora orice plată sandbox când cheia live exista.
 * Regula: sandbox marchează plata (dovada lanțului) fără a confirma
 * rezervarea; doar live confirmă; o plată live ulterioară confirmă și o
 * rezervare plătită înainte în sandbox.
 */
const webhook = readFileSync(
  resolve(process.cwd(), "supabase/functions/payments-webhook/index.ts"),
  "utf8",
);
const checkout = readFileSync(
  resolve(process.cwd(), "supabase/functions/create-booking-checkout/index.ts"),
  "utf8",
);

describe("booking payment marking per Stripe environment", () => {
  it("sandbox booking payments are not blanket-ignored", () => {
    expect(webhook).not.toContain("sandbox booking payment ignored");
    expect(webhook).toContain('payment_status: "paid"');
    expect(webhook).toContain("paid_at: new Date().toISOString()");
  });

  it("only a live payment confirms the stay", () => {
    expect(webhook).toContain(
      'status: env === "live" ? "confirmed" : (booking as any).status',
    );
    expect(webhook).toContain("TEST sandbox");
    expect(webhook).toContain("fără încasare reală, rezervare neconfirmată");
  });

  it("a sandbox session only settles its own stored checkout session", () => {
    expect(webhook).toContain(
      '(booking as any).stripe_session_id !== session.id',
    );
  });

  it("a later live payment still confirms after a sandbox payment", () => {
    expect(webhook).toContain(
      'env === "sandbox" || (booking as any).status === "confirmed"',
    );
    expect(checkout).toContain(
      'booking.paid_at && booking.status === "confirmed"',
    );
    expect(checkout).toContain(
      'environment === "live" ? { paid_at: null } : {}',
    );
  });

  it("sandbox contracts still never settle a real contract", () => {
    expect(webhook).toContain(
      "sandbox payment ignored because live payments are configured",
    );
  });
});
