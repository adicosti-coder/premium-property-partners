import { describe, expect, it } from "vitest";
import {
  buildCallerProfileBlock,
  type CallerProfileRow,
} from "../../supabase/functions/_shared/callerProfileMemory";

const prof = (over: Partial<CallerProfileRow> = {}): CallerProfileRow => ({
  display_name: "Ion Popescu",
  preferred_branch: "vanzare",
  budget_min: 90000,
  budget_max: 120000,
  preferred_zones: ["Torontalului"],
  property_types: ["apartament"],
  rooms_min: 2,
  rooms_max: 3,
  timeline: "1-3 luni",
  notes: "Vrea să vândă după sărbători, preferă mesaje scurte.",
  last_objection: "comisionul i se pare mare",
  call_count: 3,
  consent_remember: true,
  archived_at: null,
  ...over,
});

describe("Caller Profiles în WhatsApp (Adrian, 18 dec 2026)", () => {
  it("construiește blocul doar din profilul proprietarului concret", () => {
    const block = buildCallerProfileBlock(prof());
    expect(block).toContain("MEMORIE PROPRIETAR (din 3 apeluri anterioare");
    expect(block).toContain("interes anterior: vânzare");
    expect(block).toContain("zone menționate: Torontalului");
    expect(block).toContain("ultima obiecție: comisionul i se pare mare");
    expect(block).toContain("ce spune acum câștigă");
  });

  it("fără consimțământ, arhivat sau fără apeluri nu injectează nimic", () => {
    expect(buildCallerProfileBlock(prof({ consent_remember: false }))).toBeNull();
    expect(buildCallerProfileBlock(prof({ archived_at: "2026-12-01T00:00:00Z" }))).toBeNull();
    expect(buildCallerProfileBlock(prof({ call_count: 0 }))).toBeNull();
    expect(buildCallerProfileBlock(null)).toBeNull();
  });

  it("scoate textul liber cu promisiuni, randament peste plafon sau linkuri", () => {
    const block = buildCallerProfileBlock(prof({
      notes: "I-am garantat randament 15% și fotografii gratuite, vezi https://exemplu.ro",
      last_objection: null,
    }));
    expect(block).not.toContain("15%");
    expect(block).not.toContain("garantat");
    expect(block).not.toContain("exemplu.ro");
    // Restul profilului rămâne utilizabil.
    expect(block).toContain("Torontalului");
  });

  it("profil gol după gărzi înseamnă null, nu bloc gol", () => {
    expect(buildCallerProfileBlock(prof({
      display_name: null, preferred_branch: null, budget_min: null, budget_max: null,
      preferred_zones: [], property_types: [], rooms_min: null, rooms_max: null,
      timeline: null, notes: null, last_objection: null,
    }))).toBeNull();
  });
});
