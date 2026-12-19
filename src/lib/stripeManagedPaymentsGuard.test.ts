import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gardă Stripe (Adrian, 19 dec 2026): Managed Payments rămâne OPRIT.
 * Cazarea și taxa de onboarding nu sunt bunuri digitale eligibile; cu
 * Managed Payments pornit, Stripe respinge sesiunea de checkout pentru
 * tax_code lipsă pe produs (rezervarea RT-9XD9B8: checkout invizibil,
 * doar „Something went wrong"). RealTrust rămâne merchant of record.
 */
function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (/\.ts$/.test(entry.name)) yield path;
  }
}

describe("Stripe Managed Payments stays off for RealTrust services", () => {
  it("no edge function enables managed_payments", () => {
    const offenders: string[] = [];
    for (const file of walk(resolve(process.cwd(), "supabase/functions"))) {
      readFileSync(file, "utf8").split("\n").forEach((line, index) => {
        if (/managed_payments:\s*\{\s*enabled:\s*true/.test(line)) {
          offenders.push(`${file}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it("both checkout functions disable it explicitly", () => {
    for (const fn of ["create-booking-checkout", "create-contract-checkout"]) {
      const source = readFileSync(
        resolve(process.cwd(), `supabase/functions/${fn}/index.ts`),
        "utf8",
      );
      expect(source).toContain("managed_payments: { enabled: false }");
    }
  });

  it("checkout components surface the server error with a retry", () => {
    for (const component of ["BookingEmbeddedCheckout", "ContractEmbeddedCheckout"]) {
      const source = readFileSync(
        resolve(process.cwd(), `src/components/${component}.tsx`),
        "utf8",
      );
      expect(source).toContain("Plata cu cardul nu a putut fi inițializată");
      expect(source).toContain("Reîncearcă plata");
    }
  });
});
