import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildInboxRow, canSendApprovedStep2, filterInboxRows, inboxAudience,
  inboxStateLabel, sortInboxRows, type InboxConversation, type InboxListing,
} from "./waCanonicalInbox";

const NOW = Date.parse("2026-12-24T20:00:00.000Z");
const conv = (patch: Partial<InboxConversation> = {}): InboxConversation => ({
  id: "c1",
  phone_normalized: "+40700000000",
  wa_profile_name: "Proprietar",
  status: "active",
  prospect_id: "p1",
  last_inbound_at: "2026-12-24T19:00:00.000Z",
  last_outbound_at: "2026-12-24T18:00:00.000Z",
  window_expires_at: null,
  ...patch,
});
const listing: InboxListing = {
  id: "p1", title: "Apartament 2 camere", zone: "Centru", price: 400,
  currency: "€", short_code: "abc", category: "inchiriere",
};
const row = (patch: Partial<Parameters<typeof buildInboxRow>[0]> & { conversation: InboxConversation }) =>
  buildInboxRow({ listing, flow: null, lastDecision: null, lastMessage: null, now: NOW, ...patch });

describe("inbox canonic — proprietari vs clienți", () => {
  it("proprietar doar cu anunț legat sau stare de flux, fără ghicire din text", () => {
    expect(inboxAudience({ conversation: conv(), listing: null, flow: null })).toBe("proprietar");
    expect(inboxAudience({
      conversation: conv({ prospect_id: null }), listing: null,
      flow: { phone_normalized: "+40700000000", state: "confirmat", owner_corrected_zone: null },
    })).toBe("proprietar");
    expect(inboxAudience({
      conversation: conv({ prospect_id: null }), listing: null, flow: null,
    })).toBe("client");
  });

  it("filtrul numără aceeași listă pe care o arată", () => {
    const owner = row({ conversation: conv() });
    const client = row({
      conversation: conv({ id: "c2", prospect_id: null }), listing: null,
    });
    expect(filterInboxRows([owner, client], "proprietari")).toEqual([owner]);
    expect(filterInboxRows([owner, client], "clienti")).toEqual([client]);
    expect(filterInboxRows([owner, client], "toate")).toHaveLength(2);
  });
});

describe("inbox canonic — ordine și fereastră de 24 de ore", () => {
  it("cine așteaptă răspuns expiră primul; fereastra închisă la urmă", () => {
    const expiringSoon = row({
      conversation: conv({ id: "soon", last_inbound_at: "2026-12-23T21:00:00.000Z", last_outbound_at: "2026-12-23T20:00:00.000Z" }),
    });
    const answered = row({
      conversation: conv({ id: "answered", last_inbound_at: "2026-12-24T10:00:00.000Z", last_outbound_at: "2026-12-24T11:00:00.000Z" }),
    });
    const closed = row({
      conversation: conv({ id: "closed", last_inbound_at: "2026-12-20T10:00:00.000Z", last_outbound_at: "2026-12-20T09:00:00.000Z" }),
    });
    expect(sortInboxRows([closed, answered, expiringSoon]).map((r) => r.conversation.id))
      .toEqual(["soon", "answered", "closed"]);
    expect(expiringSoon.windowOpen).toBe(true);
    expect(expiringSoon.remainingMs).toBe(60 * 60 * 1000);
    expect(closed.windowOpen).toBe(false);
  });

  it("starea fluxului se arată în română, din mașina de stări", () => {
    const r = row({
      conversation: conv(),
      flow: { phone_normalized: "+40700000000", state: "confirmat", owner_corrected_zone: "spitalului județean" },
    });
    expect(inboxStateLabel(r)).toBe("Disponibilitate confirmată");
  });
});

describe("inbox canonic — butonul pasului 2 aprobat", () => {
  const confirmed = () => row({
    conversation: conv(),
    flow: { phone_normalized: "+40700000000", state: "confirmat", owner_corrected_zone: null },
  });

  it("există doar la proprietar confirmat, fereastră deschisă, cu anunț", () => {
    expect(canSendApprovedStep2(confirmed())).toBe(true);
    expect(canSendApprovedStep2(row({
      conversation: conv({ prospect_id: null }), listing: null,
    }))).toBe(false);
    expect(canSendApprovedStep2(row({
      conversation: conv({ last_inbound_at: "2026-12-20T10:00:00.000Z" }),
      flow: { phone_normalized: "+40700000000", state: "confirmat", owner_corrected_zone: null },
    }))).toBe(false);
  });

  it("nu se repetă după pasul 2, acord, refuz sau închidere", () => {
    for (const state of ["pas2_trimis", "acord", "publicat", "refuz", "inchis"]) {
      expect(canSendApprovedStep2(row({
        conversation: conv(),
        flow: { phone_normalized: "+40700000000", state, owner_corrected_zone: null },
      })), state).toBe(false);
    }
    expect(canSendApprovedStep2(row({
      conversation: conv(),
      lastDecision: {
        conversation_id: "c1", decision: "sent", reason_ro: "",
        auto_kind: "owner_two_step2",
        buttons_sent: [{ title: "DA, publicați" }, { title: "Am o întrebare" }, { title: "Nu doresc" }],
        created_at: "2026-12-24T19:30:00.000Z",
      },
    }))).toBe(false);
  });
});

describe("inbox canonic — gardă pe surse", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

  it("Centru WhatsApp se deschide pe inbox, nu pe coadă", () => {
    const hub = read("../components/admin/WhatsappHub.tsx");
    expect(hub).toContain('{ id: "inbox", label: "Inbox"');
    expect(hub).toContain('? raw : "inbox"');
    expect(hub).toContain("<CanonicalWaInbox />");
  });

  it("pasul 2 pleacă doar prin poarta comună, text și butoane din modulul aprobat", () => {
    const inbox = read("../components/admin/CanonicalWaInbox.tsx");
    expect(inbox).toContain("twoStepSecondMessage(step2PreviewUrl)");
    expect(inbox).toContain("TWO_STEP_BUTTONS.map");
    expect(inbox).toContain('auto_kind: "owner_two_step2"');
    expect(inbox).toContain('supabase.functions.invoke("wa-andrei-send"');
    // Niciun text de pas 2 rescris local și nicio trimitere directă la Meta.
    expect(inbox).not.toContain("preluăm gratuit");
    expect(inbox).not.toContain("graph.facebook.com");
  });

  it("firul se deschide preselectat din inbox și din Răspunsuri", () => {
    const threads = read("../components/admin/WhatsappThreads.tsx");
    expect(threads).toContain('searchParams.get("conversation")');
    const replies = read("../components/admin/OwnerRepliesPanel.tsx");
    expect(replies).toContain("view=whatsapp-threads&conversation=${r.id}");
    expect(replies).not.toContain("hub-wa-conversations?view=whatsapp-threads");
  });
});
