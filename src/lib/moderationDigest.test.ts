import { describe, expect, it } from "vitest";
import { isDigestHour, isListingComplete, moderationDigestEmail } from "../../supabase/functions/_shared/moderationDigest";

const full = { source_platform: "OLX", price: 500, size: 40, zone: "Centru", phone_normalized: "+40700000000" };
const window = { since: "2026-12-13T09:00:00.000Z", until: "2026-12-13T12:00:00.000Z" };

describe("digestul de moderare", () => {
  it("nu produce niciun e-mail când nu a intrat nimic nou în coadă", () => {
    expect(moderationDigestEmail({ ...window, rows: [], queueTotal: 106 })).toBeNull();
  });

  it("numără anunțurile noi pe surse și pe complete/incomplete, cu link spre Admin", () => {
    const mail = moderationDigestEmail({ ...window, queueTotal: 106, rows: [
      full, { ...full, zone: null }, { ...full, source_platform: "Storia.ro", phone_normalized: null }, { ...full, source_platform: "Storia.ro" },
    ] })!;
    expect(mail.subject).toBe("🔎 4 anunțuri noi de verificat");
    expect([mail.total, mail.complete, mail.incomplete]).toEqual([4, 2, 2]);
    expect(mail.sources).toEqual({ OLX: 2, "Storia.ro": 2 });
    expect(mail.html).toContain('href="https://realtrust.ro/admin"');
    expect(mail.idempotencyKey).toBe("moderation-digest-2026-12-13T09:00:00.000Z");
  });

  it("consideră complet doar anunțul cu preț, suprafață, zonă și telefon", () => {
    expect(isListingComplete(full)).toBe(true);
    for (const k of ["price", "size", "zone", "phone_normalized"]) expect(isListingComplete({ ...full, [k]: null })).toBe(false);
    expect(isListingComplete({ ...full, phone_normalized: null, contact_phone: "0700 000 000" })).toBe(true);
  });

  it("trimite doar la 08, 11, 14, 17 și 20, ora României, iarna și vara", () => {
    const sent = (iso: string) => isDigestHour(new Date(iso));
    expect(["06", "09", "12", "15", "18"].every((h) => sent(`2026-12-14T${h}:09:00Z`))).toBe(true);
    expect(["05", "08", "11", "14", "17"].every((h) => sent(`2026-12-14T${h}:09:00Z`))).toBe(false);
    expect(["05", "08", "11", "14", "17"].every((h) => sent(`2026-07-14T${h}:09:00Z`))).toBe(true);
    expect(sent("2026-12-14T19:09:00Z")).toBe(false);
  });
});
