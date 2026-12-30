import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { OWNER_ADS_MIN_ROOMS, OWNER_ADS_MAX_ROOMS, OWNER_ADS_MIN_SURFACE_SQM, OWNER_ADS_MAX_SURFACE_SQM, OWNER_ADS_ZONES, validOwnerAdsProperty } from "../../supabase/functions/_shared/ownerAdsPolicy";
import { ownerAdsPropertySchema } from "./ownerAdsEstimate";

describe("estimate and offer share apartment rules", () => {
  it("every estimated apartment can request the offer", () => {
    for (const zone of OWNER_ADS_ZONES)
      for (let rooms = OWNER_ADS_MIN_ROOMS; rooms <= OWNER_ADS_MAX_ROOMS; rooms++)
        for (const surface_sqm of [OWNER_ADS_MIN_SURFACE_SQM, OWNER_ADS_MAX_SURFACE_SQM]) {
          const v = { zone_key: zone.value, rooms, surface_sqm, location_mode: "local", intent: "hotelier" };
          expect(ownerAdsPropertySchema.safeParse(v).success).toBe(true);
          expect(validOwnerAdsProperty(v)).toBe(true);
        }
  });
  it("limits are not duplicated in form or server", () => {
    const page = readFileSync("src/pages/ProprietariTimisoara.tsx", "utf8");
    const server = readFileSync("supabase/functions/submit-lead/index.ts", "utf8");
    expect(page).toContain("OWNER_ADS_ROOM_OPTIONS");
    expect(server).toContain("OWNER_ADS_MAX_SURFACE_SQM");
    expect(server).not.toMatch(/\.min\(15\)\.max\(500\)/);
  });
});
