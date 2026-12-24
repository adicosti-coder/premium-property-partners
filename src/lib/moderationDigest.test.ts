import { describe, expect, it } from "vitest";
import { isDailyReportDue, isDigestHour, isListingComplete, moderationDigestEmail } from "../../supabase/functions/_shared/moderationDigest";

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

  it("raportul zilnic pleacă la 08:00 chiar fără anunțuri noi și cu coada goală (pâlnia proprietarilor)", () => {
    const mail = moderationDigestEmail({ ...window, rows: [], queueTotal: 238, dailyReportText: "Coadă de moderare: 238 anunțuri\nDe contactat acum: 3" })!;
    expect(mail.subject).toContain("Raport zilnic");
    expect(mail.html).toContain("De contactat acum: 3");
    expect(mail.total).toBe(0);
    const emptyQueue = moderationDigestEmail({ ...window, rows: [], queueTotal: 0, dailyReportText: "Pâlnia proprietari:" })!;
    expect(emptyQueue.subject).toContain("Raport zilnic proprietari");
    expect(emptyQueue.html).toContain("Pâlnia proprietari:");
    const withNew = moderationDigestEmail({ ...window, rows: [full], queueTotal: 238, dailyReportText: "Raport <b>zilnic</b>" })!;
    expect(withNew.html).toContain("Raport &lt;b&gt;zilnic&lt;/b&gt;");
  });

  it("raportul zilnic e dator o singură dată, la 08:00 ora României", () => {
    // 06:05 UTC = 08:05 EET (iarna); watermark-ul de aseară 20:00 EET.
    expect(isDailyReportDue(new Date("2026-12-17T06:05:00Z"), "2026-12-16T18:00:00.000Z")).toBe(true);
    // Rulare repetată în aceeași oră: watermark-ul e deja de azi 08:05 EET.
    expect(isDailyReportDue(new Date("2026-12-17T06:40:00Z"), "2026-12-17T06:05:00.000Z")).toBe(false);
    // La 11:00 nu mai e raport zilnic.
    expect(isDailyReportDue(new Date("2026-12-17T09:05:00Z"), "2026-12-16T18:00:00.000Z")).toBe(false);
  });

  it("trimite doar la 08, 11, 14, 17 și 20, ora României, iarna și vara", () => {
    const sent = (iso: string) => isDigestHour(new Date(iso));
    expect(["06", "09", "12", "15", "18"].every((h) => sent(`2026-12-14T${h}:09:00Z`))).toBe(true);
    expect(["05", "08", "11", "14", "17"].every((h) => sent(`2026-12-14T${h}:09:00Z`))).toBe(false);
    expect(["05", "08", "11", "14", "17"].every((h) => sent(`2026-07-14T${h}:09:00Z`))).toBe(true);
    expect(sent("2026-12-14T19:09:00Z")).toBe(false);
  });
});
