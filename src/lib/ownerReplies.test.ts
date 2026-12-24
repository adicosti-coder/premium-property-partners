import { describe, expect, it } from "vitest";
import { openOwnerReplies, remainingLabel, type OwnerReplyConversation } from "./ownerReplies";

const now = Date.parse("2026-12-24T18:00:00Z");
const conv = (p: Partial<OwnerReplyConversation>): OwnerReplyConversation => ({
  id: "1", phone_normalized: "40700000000", wa_profile_name: null, status: "active",
  last_inbound_at: "2026-12-24T17:00:00Z", last_outbound_at: null, window_expires_at: null, ...p,
});

describe("openOwnerReplies", () => {
  it("păstrează doar ferestrele deschise, ordonate după expirare", () => {
    const rows = openOwnerReplies([
      conv({ id: "tarziu", last_inbound_at: "2026-12-24T17:30:00Z" }),
      conv({ id: "devreme", last_inbound_at: "2026-12-24T07:01:00Z" }),
      conv({ id: "inchis", last_inbound_at: "2026-12-23T17:00:00Z" }),
      conv({ id: "fara-inbound", last_inbound_at: null }),
      conv({ id: "closed", status: "closed" }),
    ], now);
    expect(rows.map((r) => r.id)).toEqual(["devreme", "tarziu"]);
  });

  it("marchează așteptarea răspunsului doar când ultimul mesaj e primit", () => {
    const [a] = openOwnerReplies([conv({ last_outbound_at: "2026-12-24T16:00:00Z" })], now);
    const [b] = openOwnerReplies([conv({ last_outbound_at: "2026-12-24T17:05:00Z" })], now);
    expect(a.awaitingReply).toBe(true);
    expect(b.awaitingReply).toBe(false);
  });

  it("eticheta timpului rămas", () => {
    expect(remainingLabel(45 * 60000)).toBe("mai sunt 45 min");
    expect(remainingLabel(13 * 3600000)).toBe("mai sunt 13h");
    expect(remainingLabel(0)).toBe("fereastră închisă");
  });
});
