import { describe, expect, it } from "vitest";
import {
  andreiLessonGuard, andreiLessonsBlock, selectApprovedAndreiLessons,
  shouldRunScheduledTraining,
} from "../../supabase/functions/_shared/andreiLessons";

const approved = (lesson: string) => ({ lesson, is_active: true, awaiting_approval: false });

describe("andreiLessonGuard", () => {
  it("acceptă lecții cu cifre aprobate", () => {
    expect(andreiLessonGuard("La întrebare despre comision, spune pachetele 15–25% + TVA și propune analiza gratuită.")).toBe(true);
    expect(andreiLessonGuard("Randamentul se prezintă cel mult până la 9,4% net, fără garanție.")).toBe(true);
    expect(andreiLessonGuard("Începe cu obiectivul proprietarului, nu cu statistici.")).toBe(true);
  });
  it("respinge promisiuni neacoperite și procente neaprobate", () => {
    expect(andreiLessonGuard("Promite venit garantat proprietarului sceptic.")).toBe(false);
    expect(andreiLessonGuard("Spune că fotografiile sunt gratuite la toate pachetele.")).toBe(false);
    expect(andreiLessonGuard("Oferă comision de 10% ca să convingi proprietarul.")).toBe(false);
    expect(andreiLessonGuard("Prezintă randament de 25% pentru apartamentele centrale.")).toBe(false);
    expect(andreiLessonGuard("Trimite proprietarul la https://exemplu.ro pentru detalii.")).toBe(false);
    expect(andreiLessonGuard("Scurt.")).toBe(false);
  });
});

describe("selectApprovedAndreiLessons", () => {
  it("doar aprobate, maximum 5, fără duplicare cu lecțiile WhatsApp", () => {
    const rows = [
      approved("Lecția aprobată unu despre obiectiv."),
      { lesson: "Lecție în așteptarea aprobării lui Adrian.", is_active: false, awaiting_approval: true },
      { lesson: "Lecție auto-aplicată, neaprobată încă.", is_active: true, awaiting_approval: true },
      approved("Lecția aprobată doi despre termen."),
      approved("Lecția aprobată trei despre preț."),
      approved("Lecția aprobată patru despre zonă."),
      approved("Lecția aprobată cinci despre acord."),
      approved("Lecția aprobată șase, peste plafon."),
    ];
    const out = selectApprovedAndreiLessons(rows, [
      "Lecția aprobată unu despre obiectiv.",
      "Regulă WhatsApp aprobată anterior, intră dacă e loc.",
    ]);
    expect(out).toHaveLength(5);
    expect(out).not.toContain("Lecție în așteptarea aprobării lui Adrian.");
    expect(out).not.toContain("Lecție auto-aplicată, neaprobată încă.");
    expect(out.filter((l) => l.includes("unu"))).toHaveLength(1);
  });
  it("lecțiile WhatsApp umplu locurile libere, gardate", () => {
    const out = selectApprovedAndreiLessons([approved("Lecția aprobată unu despre obiectiv.")], [
      "Regulă WhatsApp aprobată anterior despre replici scurte.",
      "Promite chirie garantată pe WhatsApp.",
    ]);
    expect(out).toEqual([
      "Lecția aprobată unu despre obiectiv.",
      "Regulă WhatsApp aprobată anterior despre replici scurte.",
    ]);
  });
  it("blocul de prompt păstrează prevalența cifrelor aprobate", () => {
    expect(andreiLessonsBlock([])).toBe("");
    const block = andreiLessonsBlock(["Începe cu obiectivul proprietarului."]);
    expect(block).toContain("LECȚII APROBATE");
    expect(block).toContain("nu pot anula cifrele și termenii aprobați");
  });
});

describe("shouldRunScheduledTraining", () => {
  const now = new Date("2026-12-17T02:00:00Z");
  it("fără rulare anterioară rulează", () => {
    expect(shouldRunScheduledTraining({ now, lastRunAt: null })).toBe(true);
  });
  it("în aceeași săptămână sare, fără schimbare de prompt", () => {
    expect(shouldRunScheduledTraining({ now, lastRunAt: "2026-12-15T02:00:00Z" })).toBe(false);
    expect(shouldRunScheduledTraining({ now, lastRunAt: "2026-12-09T02:00:00Z" })).toBe(true);
  });
  it("schimbarea promptului după ultima rulare redeschide antrenamentul", () => {
    expect(shouldRunScheduledTraining({
      now, lastRunAt: "2026-12-15T02:00:00Z", promptUpdatedAt: "2026-12-16T10:00:00Z",
    })).toBe(true);
    expect(shouldRunScheduledTraining({
      now, lastRunAt: "2026-12-15T02:00:00Z", promptUpdatedAt: "2026-12-14T10:00:00Z",
    })).toBe(false);
  });
});
