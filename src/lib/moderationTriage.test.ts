import { describe, expect, it } from "vitest";
import {
  completenessScore, dailyQueueReport, dailyQueueReportText, isComplete,
  missingFields, queueReason, queueTier, sortQueueRows,
} from "../../supabase/functions/_shared/moderationTriage";

const now = new Date("2026-12-17T10:00:00.000Z");
const complete = {
  title: "Apartament 2 camere Centru", zone: "Centru", rooms: 2, size: 55, price: 120000,
  phone_normalized: "+40722123456", images: ["a.jpg"], is_active: true,
  seller_type: "de_verificat", lead_score: 40, created_at: "2026-12-17T08:00:00.000Z",
};
const ready = { ...complete, title: "De contactat", seller_type: "privat", lead_score: 82 };
const incomplete = { title: "Fără telefon", zone: "Lipovei", price: 90000, created_at: "2026-12-01T08:00:00.000Z" };
const agency = { ...complete, title: "Agenție", agency_suspicion_score: 92 };
const duplicate = { ...complete, title: "Duplicat", duplicate_of: "x" };

describe("trierea automată a cozii", () => {
  it("completele întâi, agențiile și duplicatele jos", () => {
    const sorted = sortQueueRows([agency, incomplete, complete, duplicate, ready]);
    expect(sorted.map((r) => r.title)).toEqual([
      "De contactat", "Apartament 2 camere Centru", "Fără telefon", "Agenție", "Duplicat",
    ]);
    expect(queueTier(ready)).toBe(0);
    expect(queueTier(agency)).toBe(4);
    expect(queueTier(duplicate)).toBe(4);
  });

  it("sub pragul de 85 anunțul nu e împins jos ca agenție", () => {
    expect(queueTier({ ...complete, agency_suspicion_score: 80 })).toBe(1);
  });

  it("completitudinea și câmpurile lipsă sunt explicate în română", () => {
    expect(isComplete(complete)).toBe(true);
    expect(completenessScore(complete)).toBe(100);
    expect(missingFields(incomplete)).toContain("telefonul");
    expect(queueReason(incomplete)).toContain("lipsesc");
    expect(queueReason(ready)).toContain("de contactat");
    expect(queueReason(agency)).toContain("92 ≥ 85");
    // Scor peste prag, dar deja în fluxul de contactare: motivul nu minte
    // că scorul ar fi problema.
    expect(queueReason({ ...ready, outreach_status: "contacted" })).toContain("stare contactare: contacted");
    expect(queueReason({ ...ready, lead_score: 50 })).toContain("trebuie peste 60");
  });

  it("în aceeași treaptă câștigă calitatea, apoi prospețimea", () => {
    const older = { ...complete, title: "Vechi", created_at: "2026-12-10T08:00:00.000Z" };
    const newer = { ...complete, title: "Nou", created_at: "2026-12-17T09:00:00.000Z" };
    expect(sortQueueRows([older, newer]).map((r) => r.title)).toEqual(["Nou", "Vechi"]);
  });

  it("raportul zilnic numără completele noi, de contactat și incompletele vechi", () => {
    const rep = dailyQueueReport([ready, complete, incomplete, agency, duplicate], now);
    expect(rep.queueTotal).toBe(5);
    expect(rep.completeNew24h).toBe(2);
    expect(rep.toContact).toBe(1);
    expect(rep.oldIncomplete).toBe(1);
    expect(rep.withoutPhone).toBe(1);
    expect(rep.bottomAgencyOrDuplicate).toBe(2);
    expect(dailyQueueReportText(rep)).toContain("fără aprobarea ta");
  });
});
