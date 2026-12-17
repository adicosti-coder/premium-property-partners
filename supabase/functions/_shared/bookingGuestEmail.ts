// What a guest booking confirmation may contain. The recipient is typed by a visitor,
// so nothing the visitor wrote may reach that inbox beyond a plain first/last name.
export const GENERIC_PROPERTY_LABEL = "RealTrust ApArt Hotel";

/** A plain personal name (letters, spaces, hyphen, apostrophe; max 4 words, 40 chars) or "". */
export function guestGreetingName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const name = raw.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 40) return "";
  if (!/^\p{L}[\p{L} '’-]*$/u.test(name)) return "";
  if (name.split(" ").length > 4) return "";
  return name;
}

/** Property name shown to the guest: only the stored name of a published property. */
export function guestPropertyLabel(stored: { name?: string | null } | null | undefined): string {
  const name = typeof stored?.name === "string" ? stored.name.trim() : "";
  return name || GENERIC_PROPERTY_LABEL;
}

/** Fields of the guest confirmation: visitor text (message, image, typed property name) is dropped. */
export function guestConfirmationFields<T extends { guestName: string; propertyName: string }>(
  data: T,
  storedProperty: { name?: string | null } | null | undefined,
): T & { message: undefined; propertyImage: undefined } {
  return {
    ...data,
    guestName: guestGreetingName(data.guestName),
    propertyName: guestPropertyLabel(storedProperty),
    message: undefined,
    propertyImage: undefined,
  };
}
