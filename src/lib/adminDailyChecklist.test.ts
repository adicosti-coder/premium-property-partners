import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DAILY_CHECKLIST_STEPS,
  bucharestDateKey,
  checklistProgress,
  dailyChecklistStorageKey,
  nextChecklistStep,
  parseCheckedSteps,
  toggleCheckedStep,
} from "./adminDailyChecklist";
import { TODAY_ROUTES } from "./adminTodayRoutes";

describe("checklist zilnic Astăzi — ordinea după termen și bani", () => {
  it("păstrează ordinea aprobată: expiră, bani, cald, deblocare, închidere", () => {
    expect(DAILY_CHECKLIST_STEPS.map((s) => s.id)).toEqual([
      "exceptii-dimineata",
      "contoare-termen",
      "inbox-proprietari",
      "rezervari-sosiri",
      "leaduri",
      "flux-proprietari",
      "gmail-pranz",
      "acorduri-publicari",
      "ultima-verificare",
    ]);
  });

  it("fiecare pas cu rută deschide lista exactă din TODAY_ROUTES", () => {
    const routes = new Set<string>(Object.values(TODAY_ROUTES));
    for (const step of DAILY_CHECKLIST_STEPS) {
      if (step.route) expect(routes.has(step.route)).toBe(true);
    }
    expect(TODAY_ROUTES.whatsappInbox).toBe("/admin/hub-whatsapp?section=inbox");
  });
});

describe("bifare pe zi", () => {
  it("ziua se calculează la Europe/Bucharest, nu la UTC", () => {
    // 22:30 UTC pe 25 decembrie = 00:30 pe 26 decembrie la București.
    expect(bucharestDateKey(new Date("2026-12-25T22:30:00Z"))).toBe("2026-12-26");
    expect(bucharestDateKey(new Date("2026-12-25T10:00:00Z"))).toBe("2026-12-25");
  });

  it("altă zi, altă cheie de stocare — checklistul pornește nebifat", () => {
    expect(dailyChecklistStorageKey("2026-12-25")).not.toBe(dailyChecklistStorageKey("2026-12-26"));
  });

  it("valorile stricate sau necunoscute nu bifează nimic", () => {
    expect(parseCheckedSteps(null)).toEqual([]);
    expect(parseCheckedSteps("nu-json")).toEqual([]);
    expect(parseCheckedSteps('{"pas":true}')).toEqual([]);
    expect(parseCheckedSteps('["inbox-proprietari","necunoscut","inbox-proprietari",42]')).toEqual([
      "inbox-proprietari",
    ]);
  });

  it("bifarea și debifarea sunt reversibile, id-ul necunoscut e ignorat", () => {
    const once = toggleCheckedStep([], "inbox-proprietari");
    expect(once).toEqual(["inbox-proprietari"]);
    expect(toggleCheckedStep(once, "inbox-proprietari")).toEqual([]);
    expect(toggleCheckedStep(once, "necunoscut")).toEqual(once);
  });

  it("progresul și următorul pas urmează ordinea checklistului", () => {
    expect(checklistProgress([])).toEqual({ done: 0, total: 9 });
    expect(nextChecklistStep([])?.id).toBe("exceptii-dimineata");
    const checked = ["exceptii-dimineata", "contoare-termen"];
    expect(checklistProgress(checked)).toEqual({ done: 2, total: 9 });
    expect(nextChecklistStep(checked)?.id).toBe("inbox-proprietari");
    expect(nextChecklistStep(DAILY_CHECKLIST_STEPS.map((s) => s.id))).toBeNull();
  });
});

describe("legătura în ecranul Astăzi", () => {
  const source = readFileSync("src/components/admin/DailyCommandCenter.tsx", "utf8");

  it("checklistul e randat în Astăzi, cu bifare salvată pe zi", () => {
    expect(source).toContain("Checklist zilnic");
    expect(source).toContain("DAILY_CHECKLIST_STEPS");
    expect(source).toContain("dailyChecklistStorageKey(bucharestDateKey())");
    expect(source).toContain("localStorage");
  });

  it("checklistul stă imediat sub titlul Astăzi, înaintea contoarelor", () => {
    const title = source.indexOf("              Astăzi");
    const checklist = source.indexOf("<DailyChecklist go={go} />");
    const counters = source.indexOf("cards.map");
    expect(title).toBeGreaterThan(-1);
    expect(checklist).toBeGreaterThan(title);
    expect(counters).toBeGreaterThan(checklist);
    expect(source.split("<DailyChecklist go={go} />")).toHaveLength(2);
  });
});
