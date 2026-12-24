import { expect, test } from "bun:test";
import {
  autoReplyText,
  clientPreparedReply,
  clientViewingStepReply,
  detectPublishIntent,
  publishConsentRequestText,
  rememberedClientZone,
  type ConversationMessage,
} from "./waAutoReply.ts";

const outbound = (kind: string, content = "întrebare"): ConversationMessage => ({
  direction: "outbound",
  content,
  tool_call: { auto_reply: kind },
});
const inbound = (content: string): ConversationMessage => ({ direction: "inbound", content });

test("pornește vizionarea clientului cerând doar zona", () => {
  expect(autoReplyText("Când pot veni la vizionare?", null)).toEqual({
    kind: "client_viewing_ask_zone",
    text: "Sigur, vă ajut cu vizionarea. În ce zonă căutați?",
  });
});

test("continuă vizionarea în ordinea zonă, camere, zi, oră", () => {
  const messages: ConversationMessage[] = [outbound("client_viewing_ask_zone"), inbound("Iosefin")];
  expect(clientViewingStepReply(messages)?.kind).toBe("client_viewing_ask_rooms");
  messages.push(outbound("client_viewing_ask_rooms"), inbound("2 camere"));
  expect(clientViewingStepReply(messages)?.kind).toBe("client_viewing_ask_day");
  messages.push(outbound("client_viewing_ask_day"), inbound("Joi"));
  expect(clientViewingStepReply(messages)?.kind).toBe("client_viewing_ask_time");
  messages.push(outbound("client_viewing_ask_time"), inbound("17:30"));
  expect(clientViewingStepReply(messages)).toMatchObject({
    kind: "client_viewing_confirmed",
  });
  expect(clientViewingStepReply(messages)?.text).toContain("Iosefin · 2 camere · Joi · 17:30");
});

test("nu preia conversațiile care nu sunt în fluxul de vizionare client", () => {
  expect(clientViewingStepReply([outbound("owner_viewing"), inbound("Mâine")])).toBeNull();
});

test("STOP rămâne disponibil în timpul oricărui flux", () => {
  expect(autoReplyText("STOP", null)?.kind).toBe("quick_stop");
});

test("reține zona și nu o cere din nou la o nouă intenție", () => {
  const messages: ConversationMessage[] = [
    outbound("client_viewing_ask_zone"),
    inbound("Iosefin"),
    outbound("client_viewing_confirmed", "Am notat zona."),
  ];
  expect(rememberedClientZone(messages)).toBe("Iosefin");
  expect(clientPreparedReply("Cât este chiria?", messages)).toEqual({
    kind: "client_rent_ask_rooms",
    text: "Perfect, am păstrat zona Iosefin. Câte camere vi s-ar potrivi?",
  });
});

test("pregătește răspunsuri empatice pentru preț, chirie și venit hotelier", () => {
  expect(clientPreparedReply("Care este prețul?", [])?.kind).toBe("client_price_ask_zone");
  expect(clientPreparedReply("Caut chirie", [])?.kind).toBe("client_rent_ask_zone");
  expect(clientPreparedReply("Ce venit hotelier pot obține?", [])?.kind).toBe("client_hotel_income_ask_zone");
});
test("apel cerut de client: subiect, apoi interval", () => {
  expect(clientPreparedReply("Mă puteți suna?", [])?.kind).toBe("client_call_ask_topic");
  expect(clientPreparedReply("comision", [outbound("client_call_ask_topic")])?.kind).toBe("client_call_fee");
  expect(clientPreparedReply("preț", [outbound("client_call_ask_topic")])?.kind).toBe("client_call_price");
});

// ── Detectarea intervalului de apel: fără alerte false ──
import { looksLikeCallInterval } from "./waAutoReply.ts";

test.each([
  "După prânz", "dimineața", "mâine", "Joi", "azi seara", "17:00", "la 5", "între 10 și 12", "17h", "oricând", "acum",
])("recunoaște intervalul de apel: %s", (txt) => {
  expect(looksLikeCallInterval(txt)).toBe(true);
});

test.each([
  "De ce nu ajung anunțurile?", "Când mă sunați?", "Mâine?", "La ce oră?", "ok", "Mulțumesc", "2 camere",
  "comision", "Sunt în oraș", "Da", "Vreau mai multe detalii", "",
])("NU ia drept interval: %s", (txt) => {
  expect(looksLikeCallInterval(txt)).toBe(false);
});

test("o întrebare după cererea de apel nu declanșează alerta", () => {
  const msgs: ConversationMessage[] = [outbound("client_call_fee"), inbound("De ce nu ajung anunțurile?")];
  expect(clientPreparedReply("De ce nu ajung anunțurile?", msgs)?.kind).not.toBe("client_call_noted");
  const msgs2: ConversationMessage[] = [outbound("client_call_time"), inbound("ok")];
  expect(clientPreparedReply("ok", msgs2)?.kind).not.toBe("client_call_noted");
});

test("un interval real după cererea de apel este notat", () => {
  const msgs: ConversationMessage[] = [outbound("client_call_fee"), inbound("după prânz")];
  expect(clientPreparedReply("după prânz", msgs)?.kind).toBe("client_call_noted");
});

// ── Acordul de publicare: text cerere + recunoaștere răspuns pozitiv ──

test("cererea de acord v5: Andrei, estimarea de preț și randament, DA / STOP", () => {
  const text = publishConsentRequestText({ title: "Apartament 2 camere Iosefin", source_url: "https://www.olx.ro/d/oferta/apartament-2-camere-iosefin-IDabc.html?x=1&y=2" });
  expect(text).toBe(
    "Bună ziua! Sunt Andrei de la RealTrust Timișoara. Am pregătit o estimare de preț și randament pentru proprietatea dvs.: " +
    "https://realtrust.ro/analiza-anunt?url=https%3A%2F%2Fwww.olx.ro%2Fd%2Foferta%2Fapartament-2-camere-iosefin-IDabc.html%3Fx%3D1%26y%3D2\n" +
    "Avem cereri active în zonă. Dacă doriți să o prezentăm clienților noștri (fără exclusivitate), răspundeți cu „DA”. Pentru dezabonare, scrieți „STOP”.");
  expect(publishConsentRequestText({ short_code: "k7m2qx9a" })).toContain("proprietatea dvs.: https://realtrust.ro/e/k7m2qx9a\n");
});

test("răspunsul „STOP” la cererea de acord nu e citit ca acord", () => {
  expect(detectPublishIntent("STOP", { pendingConsent: true })).not.toBe("consent");
  expect(detectPublishIntent("Stop", { pendingConsent: true })).not.toBe("consent");
});

test("cererea de acord fără link de anunț folosește pagina de analiză simplă", () => {
  const text = publishConsentRequestText({ zone: "Iosefin" });
  expect(text).toContain("https://realtrust.ro/analiza-anunt\n");
  expect(text).not.toContain("url=");
});

test.each(["DA", "da", "CONFIRM", "confirm", "Confirmat", "De acord", "de acord", "ok", "OK", "publicati", "da public", "👍", "Da 👍"])(
  "recunoaște acordul: %s",
  (txt) => {
    expect(detectPublishIntent(txt, { pendingConsent: true })).toBe("consent");
  },
);

test("răspunsul pozitiv contează doar dacă i s-a cerut acordul", () => {
  expect(detectPublishIntent("da")).toBeNull();
  expect(detectPublishIntent("ok")).toBeNull();
  expect(detectPublishIntent("CONFIRM")).toBeNull();
  expect(detectPublishIntent("👍")).toBeNull();
  // „DA PUBLIC” (vechi) și „confirma publicarea” rămân acord oricând,
  // chiar fără cerere înregistrată.
  expect(detectPublishIntent("da public")).toBe("consent");
  expect(detectPublishIntent("confirma publicarea")).toBe("consent");
});

test.each(["De ce nu ajung anunțurile?", "Mâine?", "nu", "Nu, mulțumesc", "2 camere", ""])(
  "NU ia drept acord: %s",
  (txt) => {
    expect(detectPublishIntent(txt, { pendingConsent: true })).not.toBe("consent");
  },
);

test("RETRAG rămâne retragere de acord", () => {
  expect(detectPublishIntent("RETRAG")).toBe("revoke");
  expect(detectPublishIntent("nu mai public", { pendingConsent: true })).toBe("revoke");
});

test.each(["STOP", "Sterge", "ȘTERGEȚI", "dau in judecata"])("retragere: %s", (t) => {
  expect(detectPublishIntent(t)).toBe("revoke");
});
test("NU retrage doar ca răspuns la cerere", () => {
  expect(detectPublishIntent("Nu", { pendingConsent: true })).toBe("revoke");
  expect(detectPublishIntent("Nu")).toBeNull();
});

import { isClearRefusal, quickReplyText } from "./waAutoReply.ts";
test.each(["Nu sunt interesată", "Nu ma intereseaza", "Nu doresc", "Fără agenții", "Nu, mulțumesc", "nu mă mai interesează"])(
  "refuz clar → quick_no: %s",
  (t) => {
    expect(isClearRefusal(t)).toBe(true);
    expect(quickReplyText(t)?.kind).toBe("quick_no");
  },
);
test.each(["Sunt interesat", "Da, mă interesează", "Vreau să colaborăm"])("NU e refuz: %s", (t) => {
  expect(isClearRefusal(t)).toBe(false);
});

test("salut simplu → răspuns prietenos cu link scurt și telefon, fără DA/NU/RETRAG", async () => {
  const { isSimpleGreeting, ownerGreetingReply } = await import("./waAutoReply.ts");
  for (const g of ["Bună ziua", "Salut!", "Bună", "buna seara", "Bună ziua 🙂", "Salutare Andrei"]) expect(isSimpleGreeting(g)).toBe(true);
  for (const g of ["Bună ziua, cât e comisionul?", "Nu doresc", "DA", "Salut, e încă disponibil?"]) expect(isSimpleGreeting(g)).toBe(false);
  const r = ownerGreetingReply({ short_code: "k7m2qx9a" });
  expect(r).toContain("https://realtrust.ro/e/k7m2qx9a");
  expect(r).toContain("0799 069 256");
  expect(r).not.toMatch(/RETRAG|Răspundeți DA|NU dacă/);
});

test("cererea directă de acord e conversațională și cere un DA explicit", async () => {
  const { publishConsentRequestText } = await import("./waAutoReply.ts");
  const t = publishConsentRequestText({ short_code: "k7m2qx9a", safeDirect: true });
  expect(t).toContain("https://realtrust.ro/e/k7m2qx9a");
  expect(t).toContain("„DA”");
  expect(t).not.toMatch(/RETRAG|NU dacă nu doriți/);
});

test("proprietar care vinde și vrea să închirieze nu primește întrebări de client", () => {
  const raw = "Momentan îl am la vânzare dar aș putea să mobilez dormitoarele și să-l punem la închiriat";
  const messages: ConversationMessage[] = [outbound("listing_analysis_ack_1", "Mulțumim! Analizăm anunțul acum"), inbound(raw)];
  expect(clientPreparedReply(raw, messages)).toBeNull();
  expect(clientPreparedReply(raw, [inbound(raw)])).toBeNull();
});

test("clientul care caută chirie primește în continuare întrebarea despre zonă", () => {
  expect(clientPreparedReply("Caut ceva de închiriat", [inbound("Caut ceva de închiriat")])?.kind).toBe("client_rent_ask_zone");
});

test("„Da, mai este valabil” nu e acord de colaborare (Artmix, 24 dec 2026)", async () => {
  const { ownerReplyText } = await import("./waAutoReply.ts");
  const exact = "Bună ziua. Apartamentul este în zona spitalului județean. Da, mai este valabil.";
  expect(ownerReplyText(exact, { category: "inchiriere" })?.kind).not.toBe("owner_collab_yes");
  expect(ownerReplyText("Da, mai este valabil", { category: "inchiriere" })).toBeNull();
  // Acordul real rămâne acord.
  expect(ownerReplyText("Da, mă interesează", { category: "inchiriere" })?.kind).toBe("owner_collab_yes");
  expect(ownerReplyText("Sunt interesat", { category: "inchiriere" })?.kind).toBe("owner_collab_yes");
});
