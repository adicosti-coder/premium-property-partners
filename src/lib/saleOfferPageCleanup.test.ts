import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
describe("pagina ofertă vânzare curată", () => {
  it("fără AI Score și ROI în antet la vânzare, cu vizionare și secțiune investitori", () => {
    const s = read("src/pages/PropertyDetail.tsx");
    expect(s).toContain("normalizedListingType !== 'vanzare'");
    expect(s).toContain("Programează o vizionare");
    expect(s).toContain("până la 9,4%");
  });
  it("fără ocupare 65% și fără preț ascuns în FAQ", () => {
    expect(read("src/components/TheAdvisor.tsx")).not.toContain("65%");
    expect(read("src/components/PropertyFAQ.tsx")).not.toContain("a afla prețul actual");
  });
});
