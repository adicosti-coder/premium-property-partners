import { describe, it, expect } from "vitest";
import { andreiIneligibleReason } from "./andreiBulkQueue";

const base = { phone_normalized: "0722123456", contact_phone: null, lifecycle_status: "new", seller_type: "privat", andrei_queued_at: null, tags: [], lead_score: 75 };

describe("andreiIneligibleReason", () => {
  it("accepts a private owner with a Romanian mobile and unprocessed status", () => {
    expect(andreiIneligibleReason(base)).toBeNull();
  });
  it("blocks landlines", () => {
    expect(andreiIneligibleReason({ ...base, phone_normalized: "0256123456" })).toBe("Telefon invalid");
  });
  it("blocks listings without an extracted phone (manual reveal needed)", () => {
    expect(andreiIneligibleReason({ ...base, phone_normalized: null, contact_phone: null })).toBe("Necesită dezvăluire manuală");
    expect(andreiIneligibleReason({ ...base, phone_normalized: "", contact_phone: "Arată numărul" })).toBe("Necesită dezvăluire manuală");
  });
  it("blocks listings already sent to Andrei", () => {
    expect(andreiIneligibleReason({ ...base, andrei_queued_at: "2026-10-28T08:00:00Z" })).toBe("Trimis la Andrei");
  });
  it("blocks unconfirmed sellers (Needs Review)", () => {
    expect(andreiIneligibleReason({ ...base, seller_type: "de_verificat" })).toBe("Neconfirmat");
  });
  it("blocks already processed listings", () => {
    expect(andreiIneligibleReason({ ...base, lifecycle_status: "calling" })).toBe("Procesat");
  });
  it("blocks owners already contacted on WhatsApp", () => {
    expect(andreiIneligibleReason({ ...base, outreach_status: "whatsapp_sent" })).toBe("Trimis pe WhatsApp");
  });
});

describe("regula agenții / scor > 60 la trimiterea către Andrei", () => {
  it("blochează agențiile și scorul de 60 sau mai mic", () => {
    expect(andreiIneligibleReason({ ...base, contact_name: "Agenție Imobiliară Vest" })).toBe("Agenție blocată");
    expect(andreiIneligibleReason({ ...base, outreach_status: "blocked_agency" })).toBe("Agenție blocată");
    expect(andreiIneligibleReason({ ...base, lead_score: 60 })).toBe("Scor ≤ 60");
    expect(andreiIneligibleReason({ ...base, lead_score: 61 })).toBeNull();
  });
});

import {
  andreiCanSelectMore, andreiCapRemaining, andreiListingKind, bucharestDayStartIso,
  decodeHtmlEntities, groupAndreiDuplicates, partitionAndreiRows, sortAndreiRows,
} from "./andreiBulkQueue";

describe("redesign mobil Andrei WhatsApp — definiție unică și contori adevărați", () => {
  const row = (id: string, extra: Record<string, unknown> = {}) => ({
    ...base, id, title: `Anunț ${id}`, zone: "Iosefin", rooms: 2, price: 98000,
    surface: 54, category: "vanzare", created_at: "2026-12-26T08:00:00Z", ...extra,
  });

  it("împarte rândurile în eligibili/blocați/trimiși fără suprapuneri, contorul = lista", () => {
    const rows = [
      row("a"), row("b", { lead_score: 50 }), row("c", { andrei_queued_at: "2026-12-25T10:00:00Z" }),
      row("d", { outreach_status: "whatsapp_sent" }), row("e", { phone_normalized: "0256123456" }),
    ];
    const p = partitionAndreiRows(rows);
    expect(p.eligible.map((r) => r.id)).toEqual(["a"]);
    expect(p.blocked.map((r) => r.id)).toEqual(["b", "e"]);
    expect(p.sent.map((r) => r.id)).toEqual(["c", "d"]);
    expect(p.eligible.length + p.blocked.length + p.sent.length).toBe(rows.length);
  });

  it("sortează după scor, apoi completitudine", () => {
    const rows = [row("a", { lead_score: 70 }), row("b", { lead_score: 90, zone: null, surface: null }), row("c", { lead_score: 90 })];
    expect(sortAndreiRows(rows).map((r) => r.id)).toEqual(["c", "b", "a"]);
  });

  it("grupează duplicatele același telefon/preț/camere, dar nu rândurile fără telefon", () => {
    const rows = [
      row("a"), row("b", { title: "IOSEFIN - 2 CAMERE" }),
      row("c", { phone_normalized: null, price: 98000 }), row("d", { phone_normalized: null, price: 98000 }),
      row("e", { price: 99000 }),
    ];
    const groups = groupAndreiDuplicates(rows);
    expect(groups).toHaveLength(4);
    expect(groups[0].primary.id).toBe("a");
    expect(groups[0].duplicates.map((r) => r.id)).toEqual(["b"]);
  });

  it("capul rămas scade trimisele azi și coada, selecția se oprește la cap", () => {
    expect(andreiCapRemaining(3, 2)).toBe(5);
    expect(andreiCapRemaining(9, 4)).toBe(0);
    expect(andreiCanSelectMore(4, 5)).toBe(true);
    expect(andreiCanSelectMore(5, 5)).toBe(false);
    expect(andreiCanSelectMore(9, null)).toBe(true);
  });

  it("decodifică entitățile HTML din titlurile vechi și distinge închirierea", () => {
    expect(decodeHtmlEntities("Zona Calea Şagului de &#238;nchiriat &amp; mobilat")).toBe("Zona Calea Şagului de închiriat & mobilat");
    expect(andreiListingKind("inchiriere")).toBe("închiriere");
    expect(andreiListingKind("vanzare")).toBe("vânzare");
  });

  it("ziua de contor începe la miezul nopții Europe/Bucharest", () => {
    // 26 dec 2026, 10:00 EET = 08:00 UTC; începutul zilei = 25 dec 22:00 UTC.
    expect(bucharestDayStartIso(new Date("2026-12-26T08:00:00Z"))).toBe("2026-12-25T22:00:00.000Z");
    // Vară (EEST, UTC+3): 1 iul 2026, 10:00 local = 07:00 UTC; început = 30 iun 21:00 UTC.
    expect(bucharestDayStartIso(new Date("2026-07-01T07:00:00Z"))).toBe("2026-06-30T21:00:00.000Z");
  });
});

import {
  ANDREI_UNKNOWN_ZONE, andreiFilterActive, andreiFilterOptions, filterAndreiRows, normalizeAndreiSearch,
} from "./andreiBulkQueue";

describe("căutare și filtrare Andrei WhatsApp — tip, zonă, sursă, text liber", () => {
  const row = (id: string, extra: Record<string, unknown> = {}) => ({
    ...base, id, title: `Apartament ${id}`, zone: "Iosefin", rooms: 2, price: 98000,
    surface: 54, category: "vanzare", created_at: "2026-12-26T08:00:00Z",
    source_platform: "imobiliare.ro", contact_name: null, ...extra,
  });
  const rows = [
    row("a", { title: "Apartament 2 camere Ultracentral", zone: "Centru", source_platform: "Storia.ro" }),
    row("b", { title: "De închiriat apartament cu 3 camere", zone: "Dâmbovița", source_platform: "Publi24", category: "inchiriere", price: 350 }),
    row("c", { title: "Zona Calea Şagului de &#238;nchiriat", zone: "Calea Şagului", source_platform: "Publi24", category: "inchiriere", price: 280 }),
    row("d", { title: "Apartament mobilat", zone: null, source_platform: "imobiliare.ro", phone_normalized: "0733111222" }),
  ];

  it("normalizează diacriticele, inclusiv ş/ţ cu sedilă", () => {
    expect(normalizeAndreiSearch("Calea Şagului Dâmbovița")).toBe("calea sagului dambovita");
  });

  it("fără filtru întoarce toate rândurile, în aceeași ordine", () => {
    expect(filterAndreiRows(rows, {})).toEqual(rows);
    expect(andreiFilterActive({})).toBe(false);
    expect(andreiFilterActive({ query: "  " })).toBe(false);
  });

  it("caută fără diacritice în titlu și zonă, pe toate cuvintele", () => {
    expect(filterAndreiRows(rows, { query: "sagului inchiriat" }).map((r) => r.id)).toEqual(["c"]);
    expect(filterAndreiRows(rows, { query: "dambovita" }).map((r) => r.id)).toEqual(["b"]);
    expect(filterAndreiRows(rows, { query: "ultracentral storia" }).map((r) => r.id)).toEqual(["a"]);
    expect(filterAndreiRows(rows, { query: "necunoscută" }).map((r) => r.id)).toEqual(["d"]);
  });

  it("caută telefonul pe cifre, cu prefix local sau de țară", () => {
    expect(filterAndreiRows(rows, { query: "0733 111" }).map((r) => r.id)).toEqual(["d"]);
    expect(filterAndreiRows(rows, { query: "40733111222" }).map((r) => r.id)).toEqual(["d"]);
  });

  it("filtrează pe zonă și sursă exacte, combinate cu textul", () => {
    expect(filterAndreiRows(rows, { zone: "Dâmbovița" }).map((r) => r.id)).toEqual(["b"]);
    expect(filterAndreiRows(rows, { zone: ANDREI_UNKNOWN_ZONE }).map((r) => r.id)).toEqual(["d"]);
    expect(filterAndreiRows(rows, { source: "Publi24" }).map((r) => r.id)).toEqual(["b", "c"]);
    expect(filterAndreiRows(rows, { source: "Publi24", query: "sagului" }).map((r) => r.id)).toEqual(["c"]);
    expect(filterAndreiRows(rows, { source: "Publi24", zone: "Centru" })).toEqual([]);
  });

  it("filtrează pe tip Vânzare/Închiriere, combinat cu sursa și textul", () => {
    expect(filterAndreiRows(rows, { kind: "vânzare" }).map((r) => r.id)).toEqual(["a", "d"]);
    expect(filterAndreiRows(rows, { kind: "închiriere" }).map((r) => r.id)).toEqual(["b", "c"]);
    expect(filterAndreiRows(rows, { kind: "" })).toEqual(rows);
    expect(filterAndreiRows(rows, { kind: "închiriere", source: "Publi24" }).map((r) => r.id)).toEqual(["b", "c"]);
    expect(filterAndreiRows(rows, { kind: "vânzare", source: "Publi24" })).toEqual([]);
    expect(filterAndreiRows(rows, { kind: "închiriere", query: "sagului" }).map((r) => r.id)).toEqual(["c"]);
    expect(filterAndreiRows(rows, { kind: "vânzare", zone: "Dâmbovița" })).toEqual([]);
    expect(andreiFilterActive({ kind: "vânzare" })).toBe(true);
    expect(andreiFilterActive({ kind: "" })).toBe(false);
  });

  it("tipul folosește aceeași definiție ca insigna: rent = închiriere, fără categorie = vânzare", () => {
    const mixed = [
      row("x", { category: "rent" }),
      row("y", { category: null }),
      row("z", { category: "hotel" }),
    ];
    expect(filterAndreiRows(mixed, { kind: "închiriere" }).map((r) => r.id)).toEqual(["x"]);
    expect(filterAndreiRows(mixed, { kind: "vânzare" }).map((r) => r.id)).toEqual(["y", "z"]);
  });

  it("opțiunile poartă contorul real, zona necunoscută la final", () => {
    const opts = andreiFilterOptions(rows);
    expect(opts.kinds).toEqual([
      { value: "vânzare", label: "Vânzare", count: 2 },
      { value: "închiriere", label: "Închiriere", count: 2 },
    ]);
    expect(opts.kinds.reduce((n, k) => n + k.count, 0)).toBe(rows.length);
    // Ambele tipuri apar chiar când unul lipsește, cu 0 spus plain.
    expect(andreiFilterOptions([rows[0]]).kinds).toEqual([
      { value: "vânzare", label: "Vânzare", count: 1 },
      { value: "închiriere", label: "Închiriere", count: 0 },
    ]);
    expect(opts.sources).toEqual([
      { value: "imobiliare.ro", label: "imobiliare.ro", count: 1 },
      { value: "Publi24", label: "Publi24", count: 2 },
      { value: "Storia.ro", label: "Storia.ro", count: 1 },
    ]);
    expect(opts.zones[opts.zones.length - 1]).toEqual({ value: ANDREI_UNKNOWN_ZONE, label: "zonă necunoscută", count: 1 });
    expect(opts.zones.reduce((n, z) => n + z.count, 0)).toBe(rows.length);
    expect(opts.sources.reduce((n, s) => n + s.count, 0)).toBe(rows.length);
  });

  it("contorul tabului rămâne lungimea listei filtrate", () => {
    const filtered = filterAndreiRows(rows, { source: "Publi24" });
    const p = partitionAndreiRows(filtered);
    expect(p.eligible.length + p.blocked.length + p.sent.length).toBe(filtered.length);
    const byKind = filterAndreiRows(rows, { kind: "închiriere" });
    const pk = partitionAndreiRows(byKind);
    expect(pk.eligible.length + pk.blocked.length + pk.sent.length).toBe(byKind.length);
  });
});

import { andreiGroupKey, andreiTopSelectionKeys, resolveAndreiChosen } from "./andreiBulkQueue";

describe("selecție pe cheia grupului — bifat sub filtru, numărat și trimis (alerta 27 dec 2026)", () => {
  const row = (id: string, extra: Record<string, unknown> = {}) => ({
    ...base, id, title: `Apartament ${id}`, zone: "Iosefin", rooms: 2, price: 98000,
    surface: 54, category: "vanzare", created_at: "2026-12-26T08:00:00Z",
    source_platform: "imobiliare.ro", contact_name: null, ...extra,
  });
  // Același proprietar pe două portaluri: primarul nefiltrat e „a” (scor mai mare),
  // dar filtrul pe sursă arată doar duplicatul „b”.
  const rows = [
    row("a", { lead_score: 90, source_platform: "imobiliare.ro" }),
    row("b", { lead_score: 70, source_platform: "Publi24" }),
    row("c", { lead_score: 80, phone_normalized: "0733111222", price: 120000 }),
  ];

  it("cheia grupului e aceeași pentru duplicate, indiferent de portal", () => {
    expect(andreiGroupKey(rows[0])).toBe(andreiGroupKey(rows[1]));
    expect(andreiGroupKey(rows[0])).not.toBe(andreiGroupKey(rows[2]));
  });

  it("bifa pe duplicatul vizibil sub filtru selectează grupul, o singură dată", () => {
    const visible = filterAndreiRows(rows, { source: "Publi24" });
    const visibleGroups = groupAndreiDuplicates(sortAndreiRows(partitionAndreiRows(visible).eligible));
    expect(visibleGroups).toHaveLength(1);
    expect(visibleGroups[0].primary.id).toBe("b");
    // Selecția veche pe id-ul „b” ar fi dat zero în lista nefiltrată.
    const chosen = resolveAndreiChosen(rows, new Set([visibleGroups[0].key]));
    expect(chosen.map((r) => r.id)).toEqual(["a"]);
  });

  it("„Selectează primii N” sub filtru rezolvă aceleași grupuri în lot", () => {
    const visible = filterAndreiRows(rows, { source: "Publi24" });
    const visibleGroups = groupAndreiDuplicates(sortAndreiRows(partitionAndreiRows(visible).eligible));
    const keys = andreiTopSelectionKeys(visibleGroups, 1);
    expect(resolveAndreiChosen(rows, keys).map((r) => r.id)).toEqual(["a"]);
    expect(andreiTopSelectionKeys(visibleGroups, 0).size).toBe(0);
  });

  it("rândurile negrupate își păstrează cheia proprie și selecția", () => {
    const lone = row("d", { price: null });
    expect(andreiGroupKey(lone)).toBe("row:d");
    expect(resolveAndreiChosen([lone], new Set(["row:d"])).map((r) => r.id)).toEqual(["d"]);
    expect(resolveAndreiChosen(rows, new Set(["row:b"]))).toEqual([]);
  });
});
