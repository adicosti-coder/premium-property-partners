import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import { comparePfaSrl, PFA_SRL_DEFAULT_INPUT } from "./pfaSrlCalculator";

/**
 * Calculatorul PFA versus SRL: exemplul din articolul „Peste 7 camere"
 * rămâne exact (300.000 lei încasări -> PFA/II 66.300 lei), plafoanele
 * și excepțiile funcționează, iar pagina folosește cifrele aprobate
 * din sursa unică (19 proprietăți, 9,7/10 din 594 recenzii Booking.com).
 */
describe("calculator PFA versus SRL 2026", () => {
  it("reproduces the article example exactly", () => {
    const r = comparePfaSrl(PFA_SRL_DEFAULT_INPUT);
    expect(r.pfa.impozit).toBe(21000);
    expect(r.pfa.cass).toBe(21000);
    expect(r.pfa.cas).toBe(24300);
    expect(r.pfa.total).toBe(66300);
    expect(r.micro.eligibil).toBe(true);
    expect(r.micro.total).toBeCloseTo(58191.54, 2);
    expect(r.profit.total).toBeCloseTo(76410.33, 2);
    expect(r.best).toBe("micro");
  });

  it("micro stops being eligible above the 100.000 euro ceiling", () => {
    const r = comparePfaSrl({ ...PFA_SRL_DEFAULT_INPUT, incasari: 600000, cursEur: 5 });
    expect(r.micro.eligibil).toBe(false);
    expect(r.best).not.toBe("micro");
  });

  it("warns when real expenses pass the 30% flat-rate allowance", () => {
    expect(comparePfaSrl(PFA_SRL_DEFAULT_INPUT).pfa.cheltuieliPesteForfetar).toBe(false);
    expect(
      comparePfaSrl({ ...PFA_SRL_DEFAULT_INPUT, cheltuieli: 120000 }).pfa.cheltuieliPesteForfetar,
    ).toBe(true);
  });

  it("pensioner pays no CAS and the CASS exception removes the minimum base", () => {
    expect(comparePfaSrl({ ...PFA_SRL_DEFAULT_INPUT, pensionar: true }).pfa.cas).toBe(0);
    const mic = { ...PFA_SRL_DEFAULT_INPUT, incasari: 10000, cheltuieli: 0 };
    expect(comparePfaSrl(mic).pfa.cass).toBe(2430);
    expect(comparePfaSrl({ ...mic, exceptieCass: true }).pfa.cass).toBe(700);
  });

  it("page is routed and states only the approved figures", () => {
    const page = readFileSync(resolve(process.cwd(), "src/pages/CalculatorPfaSrl.tsx"), "utf-8");
    const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf-8");
    expect(app).toContain('path="/calculator-pfa-srl"');
    expect(page).toContain("HOST_TRUST.managedProperties");
    expect(page).toContain("taxa de ședere (taxa de promovare turistică)");
    expect(page).toContain("nu înlocuiește consultanța fiscală sau juridică");
    expect(page).not.toMatch(/17 (cazări|propriet)|574|9\.7\/10/);
  });
});
