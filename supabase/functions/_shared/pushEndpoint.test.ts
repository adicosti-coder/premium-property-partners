import { describe, expect, it } from "vitest";
import { isAllowedPushEndpoint } from "./pushEndpoint";

describe("isAllowedPushEndpoint", () => {
  it("accepts the browser vendors' push services", () => {
    for (const url of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://wns2-db5p.notify.windows.com/w/?token=abc",
      "https://web.push.apple.com/abc",
    ]) expect(isAllowedPushEndpoint(url)).toBe(true);
  });

  it("refuses destinations chosen by the subscriber", () => {
    for (const url of [
      "https://attacker.example/collect",
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.attacker.example/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user:pass@fcm.googleapis.com/x",
      "https://169.254.169.254/latest/meta-data",
      "https://notify.windows.com.evil.io/x",
      "",
      null,
    ]) expect(isAllowedPushEndpoint(url)).toBe(false);
  });
});
