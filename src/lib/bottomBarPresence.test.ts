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

import { setAndreiChatOpen, isAndreiChatOpen } from "./bottomBarPresence";
describe("andrei chat open", () => {
  it("hides WhatsApp duplicates only while the chat is open", () => {
    setAndreiChatOpen(true);
    expect(isAndreiChatOpen()).toBe(true);
    setAndreiChatOpen(false);
    expect(isAndreiChatOpen()).toBe(false);
  });
});
