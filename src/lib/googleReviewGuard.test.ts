import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Guard pentru cererea automată de recenzie Google la check-out:
 * textul exact aprobat de Adrian, o singură trimitere per rezervare
 * (revendicare atomică pe coloana de marcare), fereastra check-out azi/ieri,
 * fără stimulente și fără selecție.
 */
const shared = readFileSync("supabase/functions/_shared/googleReviewRequest.ts", "utf8");
const fn = readFileSync("supabase/functions/google-review-request/index.ts", "utf8");
const migration = readFileSync(
  "supabase/migrations/20261228190000_cerere-recenzie-google-checkout.sql",
  "utf8",
);

const APPROVED_TEXT =
  "Mulțumim că ați stat la noi. Dacă aveți un minut, o recenzie pe Google ne ajută mult: https://g.page/r/CVGWEk_W3E9xEBI/review. Orice părere sinceră e binevenită.";

describe("cerere recenzie Google guard", () => {
  it("textul e cel exact aprobat, cu linkul direct", () => {
    expect(shared).toContain(APPROVED_TEXT);
    expect(shared).toContain('GOOGLE_REVIEW_LINK = "https://g.page/r/CVGWEk_W3E9xEBI/review"');
  });

  it("fără stimulente în text", () => {
    expect(APPROVED_TEXT).not.toMatch(/reducere|discount|cadou|gratuit|%|lei|€/i);
    expect(shared).not.toMatch(/reducere|discount|cadou/i);
  });

  it("o singură trimitere per rezervare: revendicare atomică înainte de trimitere", () => {
    expect(fn).toContain('.is("google_review_request_sent_at", null)');
    const claimAt = fn.indexOf("google_review_request_sent_at: claimedAt");
    const sendAt = fn.indexOf("sendTeamEmail(");
    expect(claimAt).toBeGreaterThan(-1);
    expect(sendAt).toBeGreaterThan(claimAt);
    expect(fn).toContain("idempotencyKey: `google-review-${row.id}`");
  });

  it("fără selecție: toate rezervările confirmate din fereastra azi/ieri", () => {
    expect(fn).toContain('.eq("status", "confirmed")');
    expect(fn).toContain('.gte("check_out", from)');
    expect(fn).toContain('.lte("check_out", to)');
    expect(fn).not.toMatch(/rating|score|satisfac/i);
    expect(shared).toContain('timeZone: "Europe/Bucharest"');
  });

  it("migrarea adaugă coloana de marcare și cronul de două ori pe zi", () => {
    expect(migration).toContain("ADD COLUMN IF NOT EXISTS google_review_request_sent_at timestamptz");
    expect(migration).toContain("cron.schedule(");
    expect(migration).toContain("'20 7,15 * * *'");
    expect(migration).toContain("/functions/v1/google-review-request");
  });

  it("funcția e doar internă/Admin, cu dry_run", () => {
    expect(fn).toContain("requireInternalOrAdmin");
    expect(fn).toContain("dry_run");
  });
});
