import { describe, expect, it } from "vitest";
import {
  capProposal, classifyOwnerReply, computeOutreachRate, outreachKindForTemplate,
  outreachRateReportText, ownerRateLessonSignals,
} from "../../supabase/functions/_shared/ownerOutreachRate";
import { andreiLessonGuard } from "../../supabase/functions/_shared/andreiLessons";
import { OWNER_RATE_LESSONS } from "../../supabase/functions/_shared/ownerOutreachRate";

const sent = (i: number, template = "outreach_preluare_vanzare_v1") => ({
  phone_normalized: `+40724${String(100000 + i)}`,
  template_name: template,
  sent_at: "2026-12-10T08:00:00Z",
});
const reply = (i: number, content: string, at = "2026-12-10T09:00:00Z") => ({
  phone_normalized: `0724${String(100000 + i)}`, content, created_at: at,
});

describe("ownerOutreachRate", () => {
  it("tipul anunțului vine din șablon, necunoscutul rămâne vizibil", () => {
    expect(outreachKindForTemplate("outreach_preluare_vanzare_v1")).toBe("vanzare");
    expect(outreachKindForTemplate("outreach_preluare_inchiriere_v1")).toBe("inchiriere");
    expect(outreachKindForTemplate("outreach_proprietar_butoane_v1")).toBe("altul");
    // Pasul 1 (salut fix): tipul e primul parametru; forma veche cu 3 rămâne citibilă.
    expect(outreachKindForTemplate("outreach_disponibilitate_v1", ["vânzare", "complexul Iris"])).toBe("vanzare");
    expect(outreachKindForTemplate("outreach_disponibilitate_v1", ["Bună ziua", "închiriere", "zona Lipovei"])).toBe("inchiriere");
  });

  it("butoanele și răspunsul scris se clasifică exact", () => {
    expect(classifyOwnerReply("DA, publicați gratuit")).toBe("acord");
    expect(classifyOwnerReply("DA, activează gratuit")).toBe("acord");
    expect(classifyOwnerReply("Am o întrebare")).toBe("intrebare");
    expect(classifyOwnerReply("Nu doresc")).toBe("refuz");
    expect(classifyOwnerReply("RETRAG")).toBe("refuz");
    expect(classifyOwnerReply("Cât costă?")).toBe("scris");
  });

  it("cohorta numără fiecare proprietar o dată și doar primul răspuns după trimitere", () => {
    const stats = computeOutreachRate(
      [sent(1), sent(1), sent(2, "outreach_preluare_inchiriere_v1"), sent(3)],
      [
        reply(1, "Am o întrebare"),
        reply(1, "DA, publicați gratuit", "2026-12-10T10:00:00Z"),
        reply(2, "Nu doresc"),
        reply(3, "DA, publicați gratuit", "2026-12-10T07:00:00Z"), // înainte de trimitere
        reply(99, "DA, publicați gratuit"), // fără trimitere în cohortă
      ],
    );
    expect(stats.sent).toBe(3);
    expect(stats.replies).toBe(2);
    expect(stats.consents).toBe(0);
    expect(stats.declines).toBe(1);
    expect(stats.questions).toBe(1);
    expect(stats.byKind.vanzare.sent).toBe(2);
    expect(stats.byKind.inchiriere.declines).toBe(1);
    expect(stats.byButton).toEqual({ acord: 0, intrebare: 1, refuz: 1, scris: 0 });
    expect(stats.replyRate).toBeCloseTo(2 / 3);
  });

  it("pragurile de cap propun 20, apoi 30, niciodată automat", () => {
    const cohort = (n: number, replies: number, consents: number, declines: number) => {
      const rows = Array.from({ length: n }, (_, i) => sent(i));
      const reps = [
        ...Array.from({ length: consents }, (_, i) => reply(i, "DA, publicați gratuit")),
        ...Array.from({ length: declines }, (_, i) => reply(consents + i, "Nu doresc")),
        ...Array.from({ length: replies - consents - declines }, (_, i) =>
          reply(consents + declines + i, "Am o întrebare")),
      ];
      return computeOutreachRate(rows, reps);
    };
    expect(capProposal(cohort(69, 30, 10, 0)).proposedCap).toBeNull();
    expect(capProposal(cohort(70, 14, 3, 7)).proposedCap).toBe(20);
    expect(capProposal(cohort(70, 14, 3, 11)).proposedCap).toBeNull(); // refuzuri >15%
    expect(capProposal(cohort(200, 40, 10, 20)).proposedCap).toBe(30);
    const text = outreachRateReportText(cohort(70, 14, 3, 7), 10);
    expect(text).toContain("Rată de răspuns (14 zile): 14/70 = 20,0%");
    expect(text).toContain("propunere de ridicare la 20/zi");
    expect(text).toContain("capul rămâne 10/zi până la decizia lui Adrian");
  });

  it("lecțiile din rată cer eșantion minim și trec garda lecțiilor aprobate", () => {
    const cohort = (n: number, replies: number, consents: number, declines: number, questions: number) => {
      const rows = Array.from({ length: n }, (_, i) => sent(i));
      const reps = [
        ...Array.from({ length: consents }, (_, i) => reply(i, "DA, publicați gratuit")),
        ...Array.from({ length: declines }, (_, i) => reply(consents + i, "Nu doresc")),
        ...Array.from({ length: questions }, (_, i) => reply(consents + declines + i, "Am o întrebare")),
        ...Array.from({ length: replies - consents - declines - questions }, (_, i) =>
          reply(consents + declines + questions + i, "Bună ziua")),
      ];
      return computeOutreachRate(rows, reps);
    };
    expect(ownerRateLessonSignals(cohort(29, 10, 0, 10, 0))).toEqual([]);
    expect(ownerRateLessonSignals(cohort(30, 10, 0, 6, 0))).toContain("decline_rate_high");
    expect(ownerRateLessonSignals(cohort(50, 10, 0, 0, 4))).toContain("question_share_high");
    expect(ownerRateLessonSignals(cohort(50, 10, 1, 0, 0))).toContain("consent_low_reply_ok");
    for (const rule of Object.values(OWNER_RATE_LESSONS)) {
      expect(andreiLessonGuard(rule.lesson)).toBe(true);
    }
  });
});
