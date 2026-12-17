import { describe, expect, it } from "vitest";
import { GENERIC_PROPERTY_LABEL, guestConfirmationFields, guestGreetingName, guestPropertyLabel } from "./bookingGuestEmail.ts";

describe("guest booking confirmation content", () => {
  it("keeps a plain personal name", () => {
    expect(guestGreetingName("  Ana-Maria  Popescu ")).toBe("Ana-Maria Popescu");
    expect(guestGreetingName("Ștefan O'Neil")).toBe("Ștefan O'Neil");
  });

  it("drops names carrying links, digits or sentences", () => {
    expect(guestGreetingName("Visit evil.com now")).toBe("");
    expect(guestGreetingName("https://evil.example")).toBe("");
    expect(guestGreetingName("Call 0700000000")).toBe("");
    expect(guestGreetingName("You won a prize click the link below")).toBe("");
    expect(guestGreetingName("A".repeat(41))).toBe("");
  });

  it("uses only the stored property name, else a fixed label", () => {
    expect(guestPropertyLabel({ name: "Ring Residence" })).toBe("Ring Residence");
    expect(guestPropertyLabel(null)).toBe(GENERIC_PROPERTY_LABEL);
  });

  it("never forwards the visitor message, image or typed property name", () => {
    const out = guestConfirmationFields(
      { guestName: "Ion Pop", propertyName: "Free money at evil.com", message: "click http://evil", propertyImage: "http://evil/x.png" },
      null,
    );
    expect(out).toMatchObject({ guestName: "Ion Pop", propertyName: GENERIC_PROPERTY_LABEL });
    expect(out.message).toBeUndefined();
    expect(out.propertyImage).toBeUndefined();
  });
});
