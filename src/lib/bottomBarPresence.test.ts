import { describe, it, expect } from "vitest";
import { setBottomBarPresent, isAnyBottomBarPresent } from "./bottomBarPresence";

describe("bottom bar presence", () => {
  it("floating WhatsApp is hidden only while a bottom bar is present", () => {
    expect(isAnyBottomBarPresent()).toBe(false);
    setBottomBarPresent("mobile-cta", true);
    setBottomBarPresent("sticky-property", true);
    setBottomBarPresent("mobile-cta", false);
    expect(isAnyBottomBarPresent()).toBe(true);
    setBottomBarPresent("sticky-property", false);
    expect(isAnyBottomBarPresent()).toBe(false);
  });
});
