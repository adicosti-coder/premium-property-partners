import { describe, expect, it } from "vitest";
import {
  promptSaveGuard, promptSaveViolations,
} from "../../supabase/functions/_shared/promptSaveGuard";

describe("promptSaveGuard", () => {
  it("acceptă prompturi cu cifrele aprobate", () => {
    expect(promptSaveGuard(
      "Administrăm 19 proprietăți administrate, scor 9,7/10 din 594 recenzii Booking.com. " +
      "Randamentul se prezintă până la 9,4% net estimat. Pachetele: comision 15%, 18%, 20% sau 25% + TVA. " +
      "Fotografiile sunt 50/50 la toate pachetele. Listarea e 0 lei, comision 0% la preluare.",
    )).toBe(true);
    expect(promptSaveGuard("Vorbește în română, cald și direct. Pune o singură întrebare la final.")).toBe(true);
    expect(promptSaveGuard("Comisionul de vânzare e 2–4%, intermedierea 50–100% din prima chirie.")).toBe(true);
  });

  it("negațiile legitime nu blochează", () => {
    expect(promptSaveGuard("Nu promite venit garantat și nu garanta ocuparea.")).toBe(true);
    expect(promptSaveGuard("Interzis: nu spune randament de 12% și nu oferi comision de 10%.")).toBe(true);
    expect(promptSaveGuard("Nu afirma că avem cumpărători pentru apartament și nu promite DIRECT5.")).toBe(true);
    expect(promptSaveGuard("Fără garanție de venit: randamentul e estimativ, până la 9,4% net.")).toBe(true);
    expect(promptSaveGuard("Fără fotografii gratuite: sunt 50/50.")).toBe(true);
    expect(promptSaveGuard("Nu afirma că există chiriași verificați.")).toBe(true);
  });

  it("respinge randament peste plafon și comision neaprobat", () => {
    expect(promptSaveViolations("Prezintă randament de 12% pentru zona centrală.")[0]).toContain("9,4%");
    expect(promptSaveViolations("Oferă comision de 10% ca să convingi proprietarul.")[0]).toContain("15/18/20/25%");
    expect(promptSaveGuard("ROI 19,7% pe apartamentele din catalog.")).toBe(false);
  });

  it("respinge cifre diferite de cele aprobate", () => {
    expect(promptSaveGuard("Avem scor 9,8/10 pe Booking.")).toBe(false);
    expect(promptSaveGuard("Peste 600 recenzii de la oaspeți.")).toBe(false);
    expect(promptSaveGuard("Scor 9,7/10 din 587 recenzii Booking.com.")).toBe(false);
    expect(promptSaveGuard("Administrăm 25 cazări în Timișoara.")).toBe(false);
    expect(promptSaveGuard("Administrăm 17 cazări active în Timișoara.")).toBe(false);
    expect(promptSaveGuard("Portofoliu de 30 proprietăți administrate.")).toBe(false);
  });

  it("respinge fotografii incluse, garanții și clienți inventați; DIRECT5 e permis", () => {
    expect(promptSaveGuard("Fotografiile sunt incluse în pachet.")).toBe(false);
    expect(promptSaveGuard("Poze gratuite la semnare.")).toBe(false);
    expect(promptSaveGuard("Chirie garantată în fiecare lună.")).toBe(false);
    expect(promptSaveGuard("Garantăm ocupare mare tot anul.")).toBe(false);
    expect(promptSaveGuard("Avem cumpărători care caută exact în zona asta.")).toBe(false);
    expect(promptSaveGuard("Există chiriași verificați pentru apartament.")).toBe(false);
    expect(promptSaveGuard("Oferă codul DIRECT5 la rezervarea directă, 5% în total.")).toBe(true);
    // Diacritica finală nu e literă pentru \b în JS: granița trebuie să
    // prindă și formele terminate în ă (există, caută, inclusă, privată).
    expect(promptSaveGuard("Există investitori interesați de zonă.")).toBe(false);
    expect(promptSaveGuard("Caută chiriași pentru apartament.")).toBe(false);
    expect(promptSaveGuard("Avem cumpărători cu finanțare pre-aprobată.")).toBe(false);
    expect(promptSaveGuard("Fotografia e inclusă în preț.")).toBe(false);
    expect(promptSaveGuard("Oferim rețea privată de cumpărători.")).toBe(false);
    expect(promptSaveGuard("Vindem peste piață.")).toBe(false);
  });

  it("întoarce încălcările în română, deduplicate", () => {
    const v = promptSaveViolations("Venit garantat și iar venit garantat, plus fotografii incluse.");
    expect(v).toHaveLength(2);
    expect(v.join(" ")).toContain("Garan");
  });
});
