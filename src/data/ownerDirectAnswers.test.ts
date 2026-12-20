import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { OWNER_DIRECT_ANSWERS } from "./ownerDirectAnswers";

describe("owner direct answers hub", () => {
  it("has 7 answers in both languages with matching ids", () => {
    expect(OWNER_DIRECT_ANSWERS.ro).toHaveLength(7);
    expect(OWNER_DIRECT_ANSWERS.en).toHaveLength(7);
    expect(OWNER_DIRECT_ANSWERS.en.map((a) => a.id)).toEqual(
      OWNER_DIRECT_ANSWERS.ro.map((a) => a.id),
    );
  });

  it("keeps approved terms and the published yield range", () => {
    const ro = OWNER_DIRECT_ANSWERS.ro.map((a) => a.a).join(" ");
    for (const term of ["Starter 15%", "Esențial 18%", "Standard 20%", "Premium 25%", "50% de proprietar și 50% de RealTrust", "250 € + TVA", "6,5–9,4%", "65–75% (70% în calculatoare)", "17 proprietăți", "574 de recenzii", "Superhost"]) {
      expect(ro).toContain(term);
    }
    expect(ro).not.toContain("până la 9,4%");
  });

  it("feeds llms.txt and the llms generator from the same source", () => {
    const llms = readFileSync(resolve("public/llms.txt"), "utf8");
    for (const item of OWNER_DIRECT_ANSWERS.ro) {
      expect(llms).toContain(item.q);
      expect(llms).toContain(item.a);
    }
    const generator = readFileSync(resolve("scripts/generate-llms.ts"), "utf8");
    expect(generator).toContain("OWNER_DIRECT_ANSWERS");
  });

  it("leaves no corrected contradictions behind", () => {
    const files = [
      "src/pages/IntrebariFrecvente.tsx",
      "src/components/owners/OwnerCompetitorComparison.tsx",
      "src/pages/Preturi.tsx",
    ].map((f) => readFileSync(resolve(f), "utf8")).join("\n");
    for (const bad of ["monthly hotel-tax filings", "Incluse, fără cost inițial", "Included, no upfront cost", "Garantăm performanța", "We guarantee performance", "ocupare de aproximativ 75%", "roughly 75% occupancy"]) {
      expect(files).not.toContain(bad);
    }
  });
});
