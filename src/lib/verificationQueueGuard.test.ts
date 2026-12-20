import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  AUTO_VERIFY_PLATFORM_PATTERNS,
  AUTO_VERIFY_WINDOW_DAYS,
  CLASSIFY_WINDOW_DAYS,
  PHONE_RECOVERY_WINDOW_DAYS,
  isIndividualListingUrl,
  isKnownAgency,
  matchesAutoVerifyPlatform,
  mergeClassifyCandidates,
  mergeClassifyCandidatesWithReserve,
  needsAiScore,
  needsOwnerRescore,
  phoneRecoveryDecision,
  phoneRecoveryPortalKey,
  rankAutoVerifyCandidates,
  rankPhoneRecoveryCandidates,
  shouldCreateBlacklistApproval,
} from "../../supabase/functions/_shared/verificationQueuePolicy";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("verification queue policy (diagnostic 19 dec 2026)", () => {
  it("platform patterns match the stored source_platform values", () => {
    // Valorile reale din coadă la diagnostic; „publi24.ro”/„olx.ro”
    // nu se potriveau niciodată cu ele.
    for (const stored of ["Publi24", "OLX", "Storia.ro", "Homezz.ro", "Anuntul.ro", "imobiliare.ro"]) {
      expect(matchesAutoVerifyPlatform(stored)).toBe(true);
    }
    expect(matchesAutoVerifyPlatform("listapp.eu")).toBe(false);
    expect(matchesAutoVerifyPlatform(null)).toBe(false);
    for (const pattern of AUTO_VERIFY_PLATFORM_PATTERNS) {
      expect(pattern.endsWith(".ro")).toBe(false);
    }
  });

  it("windows align with the 30-day first-contact age limit", () => {
    expect(CLASSIFY_WINDOW_DAYS).toBe(30);
    expect(AUTO_VERIFY_WINDOW_DAYS).toBe(30);
    expect(PHONE_RECOVERY_WINDOW_DAYS).toBe(30);
  });

  it("classify batch puts contactable listings first, then fills with no-phone", () => {
    const merged = mergeClassifyCandidates(
      [{ id: "a" }, { id: "b" }],
      [{ id: "b" }, { id: "c" }, { id: "d" }],
      3,
    );
    expect(merged.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("blacklist approval only with a phone, at threshold, never on suspicious output", () => {
    const base = { threshold: 85, suspicious: false, hasPhone: true };
    expect(shouldCreateBlacklistApproval({ ...base, score: 85 })).toBe(true);
    expect(shouldCreateBlacklistApproval({ ...base, score: 84 })).toBe(false);
    expect(
      shouldCreateBlacklistApproval({ ...base, score: 100, hasPhone: false }),
    ).toBe(false);
    expect(
      shouldCreateBlacklistApproval({ ...base, score: 100, suspicious: true }),
    ).toBe(false);
  });

  it("phone recovery retries transient errors and caps attempts", () => {
    const now = Date.parse("2026-12-19T18:00:00Z");
    expect(phoneRecoveryDecision(null, now)).toEqual({
      eligible: true,
      attempts: 0,
      reason: "never_tried",
    });
    const firecrawlPause =
      "[recover-phone 2026-12-14T16:15] eroare: Firecrawl este pe pauză";
    expect(phoneRecoveryDecision(firecrawlPause, now).eligible).toBe(true);
    const recentError = "[recover-phone 2026-12-19T16:15] eroare: timeout";
    expect(phoneRecoveryDecision(recentError, now)).toEqual({
      eligible: false,
      attempts: 1,
      reason: "too_soon",
    });
    const notFound =
      "[recover-phone 2026-12-18T10:01] niciun telefon găsit după click";
    expect(phoneRecoveryDecision(notFound, now).eligible).toBe(false);
    expect(
      phoneRecoveryDecision(notFound, now + 24 * 3_600_000).eligible,
    ).toBe(true);
    const exhausted = [
      "[recover-phone 2026-12-10T10:01] niciun telefon găsit",
      "[recover-phone 2026-12-12T10:01] niciun telefon găsit",
      "[recover-phone 2026-12-14T10:01] eroare: timeout",
    ].join("\n");
    expect(phoneRecoveryDecision(exhausted, now)).toEqual({
      eligible: false,
      attempts: 3,
      reason: "attempts_exhausted",
    });
  });

  it("the three paths use the shared policy, not local copies", () => {
    const classify = read("supabase/functions/lead-auto-classify-agency/index.ts");
    expect(classify).toContain("mergeClassifyCandidatesWithReserve");
    expect(classify).toContain("CLASSIFY_WINDOW_DAYS");
    expect(classify).not.toContain("14 * 86400_000");

    const verify = read("supabase/functions/prospect-auto-verify/index.ts");
    expect(verify).toContain("AUTO_VERIFY_PLATFORM_PATTERNS");
    expect(verify).toContain("rankAutoVerifyCandidates");
    expect(verify).toContain("selected_by_need");
    // Rescorarea proprietarilor cu scor vechi ≤60 trece prin politica
    // unică; filtrul pe încercări din interogare i-ar bloca pe cei cu
    // încercările epuizate (8 din 23, 20 dec 2026).
    expect(verify).toContain("needsAiScore");
    expect(verify).toContain("needsOwnerRescore");
    expect(verify).toContain("rescore");
    expect(verify).not.toContain('.lt("auto_verify_attempts"');
    // Scorerul sare peste anunțurile deja scorate fără `force`
    // („already scored”, 200): fără el rescorarea selecta
    // candidații, dar scorul proaspăt nu se scria (20 dec 2026,
    // 6 selectați la 12:25 EET, ai_scored_at neschimbat), iar un
    // răspuns „skipped” nu are voie să fie raportat „rescored”.
    expect(verify).toContain("force: rescore");
    expect(verify).toContain("r.data?.skipped");
    const scorer = read("supabase/functions/prospect-ai-scorer/index.ts");
    expect(scorer).toContain('skipped: "already scored"');
    expect(scorer).toContain("body.force === true");
    // Scorul Ember înaintea căutării scumpe a telefonului.
    expect(verify.indexOf('callFn("prospect-ai-scorer"')).toBeLessThan(
      verify.indexOf('callFn("prospect-listings-fetch-phone"'),
    );
    expect(verify).not.toContain('"publi24.ro"');
    expect(verify).not.toContain('"olx.ro"');

    const recovery = read("supabase/functions/prospect-phone-recovery-batch/index.ts");
    expect(recovery).toContain("rankPhoneRecoveryCandidates");
    expect(recovery).toContain("AbortSignal.timeout");
    expect(recovery).not.toContain("!/recover-phone/");
    // Lotul folosește calea puternică cu reluări, nu încercarea unică.
    expect(recovery).toContain("prospect-listings-fetch-phone");
    expect(recovery).not.toContain("functions/v1/prospect-recover-phone");
    expect(recovery).toContain("isIndividualListingUrl");
    // Clasificare înaintea recuperării + rezervă pe portal, raportate.
    expect(recovery).toContain("source_platform");
    expect(recovery).toContain("phoneRecoveryPortalKey");
    expect(recovery).toContain("deferred_unclassified");
    expect(recovery).toContain("selected_by_portal");

    const enrichment = read("supabase/functions/enrichment-backlog-worker/index.ts");
    expect(enrichment).toContain("requireInternalOrAdmin");
    expect(enrichment).not.toContain("requireAdmin(");
  });

  it("classify reserve keeps no-phone listings from starving", () => {
    const withPhone = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}` }));
    const withoutPhone = Array.from({ length: 40 }, (_, i) => ({ id: `n${i}` }));
    const merged = mergeClassifyCandidatesWithReserve(withPhone, withoutPhone, 40);
    expect(merged).toHaveLength(40);
    // Cel puțin o treime din lot revine anunțurilor fără telefon.
    expect(merged.filter((r) => r.id.startsWith("n")).length).toBeGreaterThanOrEqual(14);
    // Fără anunțuri cu telefon, lotul se umple din cele fără.
    expect(
      mergeClassifyCandidatesWithReserve([], withoutPhone, 5).map((r) => r.id),
    ).toEqual(["n0", "n1", "n2", "n3", "n4"]);
    // Duplicatele nu consumă locuri.
    const dup = mergeClassifyCandidatesWithReserve(
      [{ id: "a" }],
      [{ id: "a" }, { id: "b" }],
      2,
    );
    expect(dup.map((r) => r.id).sort()).toEqual(["a", "b"]);
  });

  it("individual listing URLs cover every collected portal", () => {
    // 19 dec 2026 seara: imobiliare.ro lipsea din regexul lotului,
    // 11 anunțuri fără telefon nu erau încercate niciodată.
    // 20 dec 2026: forma testată atunci („…/apartament-2-camere/1234567”)
    // era inventată; URL-urile reale sunt „/oferta/<slug>-<id>”, deci
    // cele 11 ieșeau din filtru înainte de rezerva pe portal. Formele
    // de mai jos sunt cele reale din bază.
    for (const url of [
      "https://olx.ro/d/oferta/apartament-IDabc.html",
      "https://www.storia.ro/ro/oferta/apartament-IDabc",
      "https://publi24.ro/anunturi/imobiliare/de-vanzare/apartamente/anunt/x/123",
      "https://anuntul.ro/anunt-apartament-123",
      "https://imobiliare.ro/oferta/apartament-de-inchiriat-timisoara-lipovei-mobilat-2-camere-276297609",
      "https://www.imobiliare.ro/oferta/garsoniera-de-inchiriat-timisoara-bucovina-mobilata-30mp-276295497",
      "https://homezz.ro/anunt/apartament-12345",
    ]) {
      expect(isIndividualListingUrl(url)).toBe(true);
    }
    expect(isIndividualListingUrl("https://publi24.ro/anunturi/imobiliare")).toBe(false);
    // Paginile de categorie imobiliare.ro nu sunt anunțuri individuale.
    expect(
      isIndividualListingUrl(
        "https://www.imobiliare.ro/vanzare-apartamente/judetul-timis/timisoara/central/locuinte-noi",
      ),
    ).toBe(false);
    expect(
      isIndividualListingUrl(
        "https://www.imobiliare.ro/ansamblu-rezidential/fabrik-complex-studentesc",
      ),
    ).toBe(false);
    expect(isIndividualListingUrl(null)).toBe(false);
  });

  it("fetch-phone marks count as recovery attempts", () => {
    const now = Date.parse("2026-12-19T18:00:00Z");
    const strongNotFound =
      "[fetch-phone 2026-12-19T10:01] 3 încercări (proxy stealth + UA rotation) — nimic găsit";
    expect(phoneRecoveryDecision(strongNotFound, now)).toEqual({
      eligible: false,
      attempts: 1,
      reason: "too_soon",
    });
    // Marcajul identic scris de două ori e o singură încercare
    // (cele 11 imobiliare.ro, notă duplicată din 13 dec 2026).
    const duplicated = [
      "[fetch-phone 2026-12-13T20:56] 1 încercări (proxy stealth + UA rotation) — nimic găsit · ultima eroare: Firecrawl este pe pauză",
      "[fetch-phone 2026-12-13T20:56] 1 încercări (proxy stealth + UA rotation) — nimic găsit · ultima eroare: Firecrawl este pe pauză",
    ].join("\n");
    expect(phoneRecoveryDecision(duplicated, now).attempts).toBe(1);
    const mixed = [
      "[recover-phone 2026-12-10T10:01] niciun telefon găsit",
      "[fetch-phone 2026-12-12T10:01] 3 încercări — nimic găsit",
      "[fetch-phone 2026-12-14T10:01] 3 încercări — nimic găsit · ultima eroare: timeout",
    ].join("\n");
    expect(phoneRecoveryDecision(mixed, now).reason).toBe("attempts_exhausted");
  });

  it("phone recovery skips known agencies and ranks likely owners first", () => {
    const now = Date.parse("2026-12-19T18:00:00Z");
    expect(isKnownAgency({ seller_type: "agentie" })).toBe(true);
    expect(isKnownAgency({ agency_suspicion_score: 85 })).toBe(true);
    expect(isKnownAgency({ agency_suspicion_score: 84 })).toBe(false);
    expect(isKnownAgency({})).toBe(false);
    const rows = [
      { id: "agency", seller_type: "agentie", price: 1, size: 1, rooms: 2 },
      { id: "suspect", agency_suspicion_score: 90, price: 1, size: 1, rooms: 2 },
      { id: "incomplete", agency_suspicion_score: 10, lead_score: 99 },
      {
        id: "complete-unclassified",
        price: 90000,
        size: 54,
        rooms: 2,
        lead_score: 99,
        created_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "complete-classified",
        agency_suspicion_score: 10,
        price: 90000,
        size: 54,
        rooms: 2,
        lead_score: 50,
        created_at: "2026-12-10T00:00:00Z",
      },
    ];
    // Clasificare înaintea recuperării: clasificatul incomplet trece
    // înaintea neclasificatului complet, care doar umple lotul.
    expect(rankPhoneRecoveryCandidates(rows, 6, now).map((r) => r.id)).toEqual([
      "complete-classified",
      "incomplete",
      "complete-unclassified",
    ]);
  });

  it("classification runs before phone recovery, unclassified only fill", () => {
    const now = Date.parse("2026-12-19T18:00:00Z");
    // 19 dec 2026 seara: 8 din 8 telefoane recuperate, 6 agenții — lotul
    // fusese umplut de complete neclasificate Publi24.
    const classified = Array.from({ length: 8 }, (_, i) => ({
      id: `c${i}`,
      agency_suspicion_score: 10,
      source_platform: "Publi24",
      created_at: "2026-12-10T00:00:00Z",
    }));
    const unclassified = Array.from({ length: 8 }, (_, i) => ({
      id: `u${i}`,
      price: 90000,
      size: 54,
      rooms: 2,
      lead_score: 99,
      source_platform: "Publi24",
      created_at: "2026-12-18T00:00:00Z",
    }));
    const batch = rankPhoneRecoveryCandidates(
      [...unclassified, ...classified],
      8,
      now,
    );
    expect(batch.map((r) => r.id).sort()).toEqual(
      classified.map((r) => r.id).sort(),
    );
    // Fără suficienți clasificați, neclasificații umplu lotul (fără blocaj).
    const filled = rankPhoneRecoveryCandidates(
      [...classified.slice(0, 2), ...unclassified],
      4,
      now,
    );
    expect(filled).toHaveLength(4);
    expect(filled.slice(0, 2).map((r) => r.id)).toEqual(["c0", "c1"]);
    // Neclasificatul aproape de fereastra de 30 de zile nu mai așteaptă:
    // trece înaintea neclasificaților proaspeți, după clasificați.
    const urgent = rankPhoneRecoveryCandidates(
      [
        { id: "fresh", price: 1, size: 1, rooms: 2, lead_score: 99, created_at: "2026-12-18T00:00:00Z" },
        { id: "urgent", price: 1, size: 1, rooms: 2, lead_score: 1, created_at: "2026-11-22T00:00:00Z" },
        { id: "classified", agency_suspicion_score: 10, created_at: "2026-12-18T00:00:00Z" },
      ],
      3,
      now,
    );
    expect(urgent.map((r) => r.id)).toEqual(["classified", "urgent", "fresh"]);
  });

  it("portal reserve keeps a dominant portal from starving the rest", () => {
    const now = Date.parse("2026-12-19T18:00:00Z");
    expect(phoneRecoveryPortalKey({ source_platform: "Publi24" })).toBe("publi24");
    expect(phoneRecoveryPortalKey({ source_platform: "imobiliare.ro" })).toBe("imobiliare");
    expect(
      phoneRecoveryPortalKey({ source_url: "https://www.olx.ro/d/oferta/x" }),
    ).toBe("olx");
    const publi = Array.from({ length: 8 }, (_, i) => ({
      id: `p${i}`,
      agency_suspicion_score: 10,
      price: 90000,
      size: 54,
      rooms: 2,
      lead_score: 90 - i,
      source_platform: "Publi24",
      created_at: "2026-12-10T00:00:00Z",
    }));
    // Cele 11 imobiliare.ro fără telefon nu intrau niciodată în lot.
    const imobiliare = {
      id: "imob",
      agency_suspicion_score: 10,
      price: 90000,
      size: 54,
      rooms: 2,
      lead_score: 1,
      source_platform: "imobiliare.ro",
      created_at: "2026-12-18T00:00:00Z",
    };
    const olx = { ...imobiliare, id: "olx", source_platform: "OLX" };
    const batch = rankPhoneRecoveryCandidates([...publi, imobiliare, olx], 8, now);
    expect(batch).toHaveLength(8);
    expect(batch.map((r) => r.id)).toContain("imob");
    expect(batch.map((r) => r.id)).toContain("olx");
    // Chiar și neclasificat, cel mai bun candidat al unui portal fără
    // reprezentare primește locul de rezervă (unul singur, mărginit).
    const unclassifiedImob = { ...imobiliare, agency_suspicion_score: null };
    const batch2 = rankPhoneRecoveryCandidates(
      [...publi, unclassifiedImob],
      8,
      now,
    );
    expect(batch2.map((r) => r.id)).toContain("imob");
    expect(batch2.filter((r) => r.id.startsWith("p"))).toHaveLength(7);
    // 20 dec 2026: 6 portaluri, lot de 8, plafon de rezervă 4 — dacă
    // cel mai bun candidat al unui portal e clasificat dar incomplet
    // (imobiliare.ro fără preț/suprafață), portalurile complete îi
    // umpleau rezerva și ieșea sistematic. Fiecare portal clasificat
    // își păstrează locul; restul lotului merge pe rang.
    const otherPortals = [
      "OLX",
      "Storia.ro",
      "Homezz.ro",
      "Anuntul.ro",
      "imobiliare.ro",
    ].map((platform, i) => ({
      id: `portal-${platform}`,
      agency_suspicion_score: 10,
      lead_score: 50 - i,
      source_platform: platform,
      created_at: "2026-12-12T00:00:00Z",
    }));
    const sixPortals = rankPhoneRecoveryCandidates(
      [...publi, ...otherPortals],
      8,
      now,
    );
    expect(sixPortals).toHaveLength(8);
    for (const row of otherPortals) {
      expect(sixPortals.map((r) => r.id)).toContain(row.id);
    }
    // Un singur portal: rezerva nu schimbă rangul.
    expect(
      rankPhoneRecoveryCandidates(publi, 8, now).map((r) => r.id),
    ).toEqual(publi.map((r) => r.id));
  });

  it("auto-verify ranks unscored first, known agencies out", () => {
    // 19 dec 2026 seara: 33 nescorate, citirea veche (cele mai vechi 60)
    // lăsa 19 dincolo de fereastră, iar telefonul consuma bugetul
    // rulării înaintea scorului.
    const rows = [
      { id: "agency", seller_type: "agentie", ai_scored_at: null },
      { id: "suspect", agency_suspicion_score: 90, ai_scored_at: null },
      { id: "photos", ai_scored_at: "2026-12-01", contact_phone: "07", quality_score: null },
      { id: "phone", ai_scored_at: "2026-12-01", quality_score: 50 },
      { id: "unscored-unclassified", ai_scored_at: null, created_at: "2026-12-01" },
      { id: "unscored-classified", ai_scored_at: null, agency_suspicion_score: 10, created_at: "2026-12-10" },
      { id: "unscored-owner", ai_scored_at: null, seller_type: "privat", contact_phone: "07", created_at: "2026-12-18" },
      { id: "done", ai_scored_at: "2026-12-01", contact_phone: "07", quality_score: 50 },
    ];
    expect(rankAutoVerifyCandidates(rows, 6).map((r) => r.id)).toEqual([
      "unscored-owner",
      "unscored-classified",
      "unscored-unclassified",
      "phone",
      "photos",
    ]);
    expect(rankAutoVerifyCandidates(rows, 0)).toEqual([]);
  });

  it("auto-verify rescores owners stuck at old-criteria scores, once", () => {
    // 20 dec 2026: 23 de proprietari `privat` cu telefon la scor ≤60
    // pe criteriile vechi (plafon 75), 8 cu încercările epuizate.
    // Criteriile rebalansate sunt live, dar scorurile vechi nu se
    // rescorează singure.
    const old = "2026-12-19T10:00:00Z";
    const fresh = "2026-12-20T09:00:00Z"; // după criteriile noi
    const base = {
      seller_type: "privat",
      contact_phone: "07",
      quality_score: 50,
      created_at: "2026-12-10",
    };
    expect(needsOwnerRescore({ id: "a", ...base, ai_scored_at: old, lead_score: 60 })).toBe(true);
    expect(needsOwnerRescore({ id: "b", ...base, ai_scored_at: old, lead_score: 15 })).toBe(true);
    // Scorul proaspăt ≤60 nu se rescorează din nou: fără buclă.
    expect(needsOwnerRescore({ id: "c", ...base, ai_scored_at: fresh, lead_score: 40 })).toBe(false);
    // Peste prag, fără telefon, neverificat sau nescorat: nu e rescorare.
    expect(needsOwnerRescore({ id: "d", ...base, ai_scored_at: old, lead_score: 61 })).toBe(false);
    expect(needsOwnerRescore({ id: "e", ...base, contact_phone: null, ai_scored_at: old, lead_score: 40 })).toBe(false);
    expect(needsOwnerRescore({ id: "f", ...base, seller_type: "de_verificat", ai_scored_at: old, lead_score: 40 })).toBe(false);
    expect(needsOwnerRescore({ id: "g", ...base, ai_scored_at: null, lead_score: 40 })).toBe(false);
    expect(needsAiScore({ id: "g", ...base, ai_scored_at: null })).toBe(true);
    expect(needsAiScore({ id: "c", ...base, ai_scored_at: fresh, lead_score: 40 })).toBe(false);

    const rows = [
      { id: "photos", ai_scored_at: old, contact_phone: "07", quality_score: null },
      { id: "rescore-exhausted", ...base, ai_scored_at: old, lead_score: 60, auto_verify_attempts: 4 },
      { id: "rescore", ...base, ai_scored_at: old, lead_score: 35, created_at: "2026-12-12" },
      { id: "unscored-owner", ai_scored_at: null, seller_type: "privat", contact_phone: "07", created_at: "2026-12-18" },
      { id: "unscored-classified", ai_scored_at: null, agency_suspicion_score: 10, created_at: "2026-12-10" },
      // Epuizat fără nevoie de rescorare: rămâne afară, plafonul ține.
      { id: "phone-exhausted", ai_scored_at: old, quality_score: 50, auto_verify_attempts: 4 },
      // Agenție cunoscută cu scor vechi: excluderea nu se slăbește.
      { id: "agency", ...base, seller_type: "agentie", ai_scored_at: old, lead_score: 40 },
    ];
    expect(rankAutoVerifyCandidates(rows, 6).map((r) => r.id)).toEqual([
      "unscored-owner",
      "rescore-exhausted",
      "rescore",
      "unscored-classified",
      "photos",
    ]);
  });

  it("scorer prompt carries only a contact boolean, never the number", () => {
    const policy = read("supabase/functions/_shared/emberScorerPolicy.ts");
    expect(policy).toContain("has_contact");
    expect(policy).toContain("telefon:");
    const scorer = read("supabase/functions/prospect-ai-scorer/index.ts");
    expect(scorer).toContain("has_contact: !!");
  });
});
