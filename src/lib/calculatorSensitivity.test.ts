import { describe, expect, it } from "vitest";
import { applyScenario, computeUnified } from "./unifiedCalculator";
import { annualNetYieldPct } from "./calculatorValuation";
import { buildSensitivityScenarios, SENSITIVITY_LABEL } from "./calculatorSensitivity";

const base = computeUnified({ type: "2-camere", zone: "central", surface: 55, parking: false, finish: "standard" } as never);
const main = applyScenario(base);
const SALE = 99_000;
const sens = buildSensitivityScenarios(base, main, SALE);
const at = (o: number) => sens.occupancy.find((r) => Math.abs(r.occupancy - o) < 0.001)!;

describe("scenarii de sensibilitate în calculatorul de randament", () => {
  it("scenariul de 70% ocupare coincide cu rezultatul principal și e cel evidențiat", () => {
    expect(main.occupancy).toBe(0.7);
    expect(at(0.7).netMonthly).toBe(main.netMid);
    expect(at(0.7).yieldPct).toBe(annualNetYieldPct(main.netMid, SALE));
    expect(sens.occupancy.filter((r) => r.current).map((r) => r.occupancy)).toEqual([0.7]);
    expect(sens.occupancy.map((r) => r.occupancy)).toEqual([0.55, 0.7, 0.85]);
  });

  it("venitul și randamentul cresc monoton cu ocuparea", () => {
    expect(at(0.55).netMonthly).toBeLessThan(at(0.7).netMonthly);
    expect(at(0.7).netMonthly).toBeLessThan(at(0.85).netMonthly);
    expect(at(0.55).yieldPct!).toBeLessThan(at(0.85).yieldPct!);
  });

  it("comision mai mare înseamnă venit net mai mic; capetele sunt intervalul afișat", () => {
    const nets = sens.packages.map((p) => p.netMonthly);
    expect(sens.packages.map((p) => p.rate)).toEqual([0.15, 0.18, 0.2, 0.25]);
    for (let i = 1; i < nets.length; i++) expect(nets[i]).toBeLessThan(nets[i - 1]);
    expect(nets[0]).toBe(main.netMax);
    expect(nets[3]).toBe(main.netMin);
  });

  it("o ocupare aleasă de vizitator în afara celor trei apare ca rând propriu, evidențiat", () => {
    const custom = applyScenario(base, { occupancy: 0.73 });
    const s = buildSensitivityScenarios(base, custom, SALE);
    expect(s.occupancy.map((r) => r.occupancy)).toEqual([0.55, 0.7, 0.73, 0.85]);
    expect(s.occupancy.find((r) => r.current)!.netMonthly).toBe(custom.netMid);
    // rândul de 70% rămâne estimarea de bază
    expect(s.occupancy[1].netMonthly).toBe(main.netMid);
  });

  it("fără valoare de vânzare nu se afișează randament; eticheta nu promite venit", () => {
    expect(buildSensitivityScenarios(base, main, null).occupancy.every((r) => r.yieldPct === null)).toBe(true);
    expect(SENSITIVITY_LABEL.ro).toBe("Scenarii estimative, fără garanție de venit");
    expect(SENSITIVITY_LABEL.en).toMatch(/no income guarantee/i);
  });

  it("rezultatul principal rămâne neschimbat", () => {
    expect(applyScenario(base)).toEqual(main);
    expect(main.netMin).toBe(base.netMin);
    expect(main.netMax).toBe(base.netMax);
  });
});
