import { beforeEach, describe, expect, it } from "vitest";
import { getAnalysisLookup, rememberAnalysisLookup } from "./analysisLookupCache";

describe("analysisLookupCache", () => {
  beforeEach(() => localStorage.clear());

  it("returns the ticket only for the link this browser analysed", () => {
    rememberAnalysisLookup("https://www.olx.ro/d/oferta/a-1.html?utm_source=x", "id-1", "t-1", 1000);
    expect(getAnalysisLookup("https://www.olx.ro/d/oferta/a-1.html", 2000)).toEqual({ id: "id-1", ticket: "t-1", savedAt: 1000 });
    expect(getAnalysisLookup("https://www.olx.ro/d/oferta/b-2.html", 2000)).toBeNull();
  });

  it("forgets entries after 48 hours and ignores incomplete tickets", () => {
    rememberAnalysisLookup("https://www.storia.ro/ro/oferta/x", "id-1", "t-1", 0);
    expect(getAnalysisLookup("https://www.storia.ro/ro/oferta/x", 48 * 3600_000 + 1)).toBeNull();
    rememberAnalysisLookup("https://www.storia.ro/ro/oferta/y", "id-2", null, 0);
    expect(getAnalysisLookup("https://www.storia.ro/ro/oferta/y", 1)).toBeNull();
  });
});
