import { describe, expect, it } from "vitest";
import { boundTeamRecipients } from "./teamRecipients.ts";

describe("boundTeamRecipients", () => {
  it("keeps company addresses and admin account e-mails", () => {
    const r = boundTeamRecipients(["Info@RealTrust.ro", "adi@gmail.com"], ["adi@gmail.com"]);
    expect(r).toEqual({ recipients: ["info@realtrust.ro", "adi@gmail.com"], dropped: 0 });
  });
  it("drops outside addresses and look-alike domains", () => {
    const r = boundTeamRecipients(["x@evil.com", "a@realtrust.ro.evil.com", "b@notrealtrust.ro", "ok@realtrust.ro"], []);
    expect(r).toEqual({ recipients: ["ok@realtrust.ro"], dropped: 3 });
  });
  it("falls back to the official address when nothing is allowed", () => {
    expect(boundTeamRecipients(["x@evil.com"], []).recipients).toEqual(["info@realtrust.ro"]);
    expect(boundTeamRecipients(null, []).recipients).toEqual(["info@realtrust.ro"]);
  });
});
