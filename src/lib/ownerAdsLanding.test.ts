import { describe, expect, it } from "vitest";
import { ownerAdsLandingMetadata, ownerAdsUtm } from "./ownerAdsLanding";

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

describe("ownerAdsLandingMetadata", () => {
  it("marks real Meta clicks with has_fbclid, never storing the value", () => {
    const meta = ownerAdsLandingMetadata(
      "?utm_source=meta&utm_content=feed_timp_eliberat&fbclid=secret-click-id",
    );
    expect(meta).toEqual({
      utm_source: "meta",
      utm_content: "feed_timp_eliberat",
      has_fbclid: true,
    });
    expect(JSON.stringify(meta)).not.toContain("secret-click-id");
  });

  it("marks manual or preview UTM openings as has_fbclid false", () => {
    expect(
      ownerAdsLandingMetadata("?utm_source=meta&utm_content=feed_dovada_booking"),
    ).toMatchObject({ has_fbclid: false });
    expect(ownerAdsLandingMetadata("?utm_source=meta&fbclid=%20")).toMatchObject({
      has_fbclid: false,
    });
  });
});
