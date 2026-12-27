import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isClosedCycle, reviewBlockReason, sortReviewRows } from "./reviewBlockReason";

const phone = "+40722123456";
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

describe("garda listei de verificat", () => {
  it("numărul deja agenție blochează confirmarea", () => {
    expect(reviewBlockReason({ phone, agencyPhone: true })?.code).toBe("agency_phone");
  });

  it("do-not-call blochează confirmarea", () => {
    expect(reviewBlockReason({ phone, doNotCall: true })?.code).toBe("do_not_call");
  });

  it("proprietarul deja contactat blochează confirmarea", () => {
    expect(reviewBlockReason({ phone, alreadyContacted: true })?.code).toBe("already_contacted");
  });

  it("ciclul închis blochează confirmarea", () => {
    expect(reviewBlockReason({ phone, closedCycle: true })?.code).toBe("closed_cycle");
    expect(isClosedCycle({ lifecycle_status: "posted" })).toBe(true);
    expect(isClosedCycle({ lifecycle_status: "converted" })).toBe(true);
    expect(isClosedCycle({ lifecycle_status: "expired" })).toBe(true);
    expect(isClosedCycle({ lifecycle_status: "rejected" })).toBe(true);
    expect(isClosedCycle({ lifecycle_status: "to_review" })).toBe(false);
    expect(isClosedCycle({})).toBe(false);
  });

  it("data postării pe portal nu închide ciclul — rămâne decizie reală", () => {
    // `published_at` e data anunțului pe portal (extrasă la colectare), nu
    // publicarea noastră: confirmarea nu se dezactivează din cauza ei.
    expect(isClosedCycle({ published_at: "2026-12-20T00:00:00Z" })).toBe(false);
    expect(isClosedCycle({ lifecycle_status: "to_review", published_at: "2026-12-20T00:00:00Z" })).toBe(false);
    expect(reviewBlockReason({ phone, closedCycle: isClosedCycle({ published_at: "2026-12-20T00:00:00Z" }) })).toBeNull();
  });

  it("prioritatea blocărilor: agenție > do-not-call > deja contactat > ciclu închis", () => {
    expect(reviewBlockReason({ phone, agencyPhone: true, doNotCall: true, alreadyContacted: true, closedCycle: true })?.code).toBe("agency_phone");
    expect(reviewBlockReason({ phone, doNotCall: true, alreadyContacted: true, closedCycle: true })?.code).toBe("do_not_call");
    expect(reviewBlockReason({ phone, alreadyContacted: true, closedCycle: true })?.code).toBe("already_contacted");
  });

  it("fără număr nu există blocare pe număr — rămâne decizie reală", () => {
    expect(reviewBlockReason({ phone: null, agencyPhone: true, doNotCall: true, alreadyContacted: true })).toBeNull();
    expect(reviewBlockReason({ phone })).toBeNull();
  });

  it("deciziile reale primele, blocatele la urmă, ordinea din grup păstrată", () => {
    const rows = [
      { id: "blocat-1", review_block_code: "agency_phone" as const },
      { id: "real-1", review_block_code: null },
      { id: "blocat-2", review_block_code: "do_not_call" as const },
      { id: "real-2", review_block_code: null },
    ];
    expect(sortReviewRows(rows).map((r) => r.id)).toEqual(["real-1", "real-2", "blocat-1", "blocat-2"]);
  });

  it("fetchOwnerReview atașează motivul din dovezile pe număr", () => {
    const data = read("src/lib/ownerFlowData.ts");
    expect(data).toContain('from("agency_blocklist")');
    expect(data).toContain("review_block_code: block?.code ?? null");
    expect(data).toContain("review_block_label: block?.label ?? null");
    expect(data).toContain("sortReviewRows(rows.map(");
  });

  it("interfața arată motivul și dezactivează confirmarea la blocate", () => {
    const queue = read("src/components/admin/ProspectTriageQueue.tsx");
    expect(queue).toContain("{row.review_block_label}");
    expect(queue).toContain("Blocat — nu se confirmă");
    expect(queue).toContain("disabled={actingId !== null || !!row.review_block_code}");
    expect(queue).toContain("decizii reale ·");
    expect(queue).toContain("!row.review_block_code && !isWhatsappCapable");
  });
});
