import { describe, expect, it } from "vitest";
import { ownerAdsUtm } from "./ownerAdsLanding";

describe("ownerAdsUtm", () => {
  it("keeps only utm_* parameters, never click identifiers", () => {
    expect(
      ownerAdsUtm("?utm_source=meta&utm_medium=cpc&utm_campaign=proprietari-test&utm_content=feed-randament&fbclid=abc&gclid=def"),
    ).toEqual({
      utm_source: "meta",
      utm_medium: "cpc",
      utm_campaign: "proprietari-test",
      utm_content: "feed-randament",
    });
  });

  it("returns nothing for an organic visit", () => {
    expect(ownerAdsUtm("")).toEqual({});
    expect(ownerAdsUtm("?lang=en")).toEqual({});
  });

  it("trims and caps values", () => {
    expect(ownerAdsUtm(`?utm_campaign=${"x".repeat(200)}`).utm_campaign).toHaveLength(120);
    expect(ownerAdsUtm("?utm_source=%20%20")).toEqual({});
  });
});
