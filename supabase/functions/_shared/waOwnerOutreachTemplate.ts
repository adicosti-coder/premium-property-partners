// Primul mesaj de outreach către proprietari (trimis de Make cu acest șablon Meta).
// Conține 3 butoane de răspuns rapid; răspunsurile sunt procesate în wa-andrei-webhook.
import { estimateShortUrl } from "./estimateShortLink.ts";

export const WA_OWNER_OUTREACH_TEMPLATE = "outreach_proprietar_butoane_v1";
export const WA_OWNER_OUTREACH_LANGUAGE = "ro";

/** Textele butoanelor (Meta permite maximum 25 de caractere pe buton). */
export const OWNER_OUTREACH_BUTTONS = {
  consent: "DA, activează gratuit",
  hotelCalc: "Calcul Regim Hotelier",
  decline: "Nu doresc",
} as const;

export const WA_OWNER_OUTREACH_BODY =
  "Bună ziua! Sunt Andrei de la RealTrust Timișoara. Am văzut apartamentul dumneavoastră din {{1}}.\n\n" +
  "Pentru că avem clienți calificați și investitori care caută exact în această zonă, am dori acordul dumneavoastră să preluăm anunțul exact așa cum este publicat, pentru a-l prezenta direct cumpărătorilor și chiriașilor noștri interesați.\n\n" +
  "Puteți vedea analiza de prezentare aici: {{2}}\n\n" +
  "Promovarea este 100% gratuită (0 lei costuri, 0% comision proprietar, fără exclusivitate). Dacă doriți să corectăm sau să adăugăm ceva la detalii sau preț, ne puteți scrie direct aici.";

/** Subsol: cererea de acord rămâne explicită și retragerea e anunțată de la început. */
export const WA_OWNER_OUTREACH_FOOTER = "Răspundeți DA pentru publicare sau NU. Retragere: RETRAG";

/**
 * Șabloanele noi de preluare (forma finală aprobată de Adrian, 17 dec 2026) —
 * NU se trimit încă. Ordinea aprobată: întâi acordul de preluare a anunțului
 * pe realtrust.ro, alternativa de regim hotelier vine separat, după o
 * zi-două; de aceea butonul de calcul hotelier dispare din primul mesaj.
 * Dovada e vechimea agenției, nu cazările administrate (decizie Adrian).
 * Activarea cere, în ordine: crearea și aprobarea ambelor șabloane la Meta
 * (`wa-create-owner-outreach-template` cu { templates: "preluare" }), abia
 * apoi comutarea trimiterii în `outreach-dispatch` pe
 * `ownerOutreachTemplateForCategory`, cu decizia lui Adrian. Recunoașterea
 * acordului acceptă deja noile șabloane, alături de v1, ca răspunsurile la
 * mesajele vechi să rămână valide după comutare.
 */
export const WA_OWNER_TAKEOVER_TEMPLATE_SALE = "outreach_preluare_vanzare_v1";
export const WA_OWNER_TAKEOVER_TEMPLATE_RENT = "outreach_preluare_inchiriere_v1";

/** Butoanele șabloanelor de preluare (Meta: maximum 25 de caractere pe buton). */
export const OWNER_TAKEOVER_BUTTONS = {
  consent: "DA, publicați gratuit",
  question: "Am o întrebare",
  decline: "Nu doresc",
} as const;

/** Forma finală aprobată de Adrian pentru vânzare, cuvintele lui exacte. */
export const WA_OWNER_TAKEOVER_BODY_SALE =
  "Bună ziua! Sunt Andrei de la RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara. " +
  "Am văzut apartamentul din {{1}} la vânzare și vrem să îl preluăm pentru a-l prezenta clienților noștri, " +
  "exact cu prețul și detaliile din anunțul dumneavoastră. Cu retragerea oricând printr-un mesaj aici, " +
  "0 lei la listare, iar noi filtrăm toate cererile, ca să primiți doar clienții relevanți. " +
  "Vedeți aici previzualizarea: {{2}}. Îl putem publica în forma asta?";

/** Aceeași formă pentru închiriere: „la închiriere”, chiria în loc de preț. */
export const WA_OWNER_TAKEOVER_BODY_RENT =
  "Bună ziua! Sunt Andrei de la RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara. " +
  "Am văzut apartamentul din {{1}} la închiriere și vrem să îl preluăm pentru a-l prezenta clienților noștri, " +
  "exact cu chiria și detaliile din anunțul dumneavoastră. Cu retragerea oricând printr-un mesaj aici, " +
  "0 lei la listare, iar noi filtrăm toate cererile, ca să primiți doar clienții relevanți. " +
  "Vedeți aici previzualizarea: {{2}}. Îl putem publica în forma asta?";

/** Subsol: retragerea anunțată de la început (Meta: maximum 60 de caractere). */
export const WA_OWNER_TAKEOVER_FOOTER = "Retragere oricând: RETRAG";

const takeoverComponents = (body: string) => [
  {
    type: "BODY",
    text: body,
    example: { body_text: [["Iosefin (2 camere, 55 mp; living luminos cu balcon)", "https://realtrust.ro/e/k7m2qx9a"]] },
  },
  { type: "FOOTER", text: WA_OWNER_TAKEOVER_FOOTER },
  {
    type: "BUTTONS",
    buttons: [
      { type: "QUICK_REPLY", text: OWNER_TAKEOVER_BUTTONS.consent },
      { type: "QUICK_REPLY", text: OWNER_TAKEOVER_BUTTONS.question },
      { type: "QUICK_REPLY", text: OWNER_TAKEOVER_BUTTONS.decline },
    ],
  },
];

export const WA_OWNER_TAKEOVER_COMPONENTS_SALE = takeoverComponents(WA_OWNER_TAKEOVER_BODY_SALE);
export const WA_OWNER_TAKEOVER_COMPONENTS_RENT = takeoverComponents(WA_OWNER_TAKEOVER_BODY_RENT);

/** Șabloanele de preluare, gata de creat la Meta (categorie MARKETING, limba ro). */
export const WA_OWNER_TAKEOVER_TEMPLATES = [
  { name: WA_OWNER_TAKEOVER_TEMPLATE_SALE, body: WA_OWNER_TAKEOVER_BODY_SALE, components: WA_OWNER_TAKEOVER_COMPONENTS_SALE },
  { name: WA_OWNER_TAKEOVER_TEMPLATE_RENT, body: WA_OWNER_TAKEOVER_BODY_RENT, components: WA_OWNER_TAKEOVER_COMPONENTS_RENT },
] as const;

/** Șablonul de preluare potrivit tipului de anunț (pentru comutarea trimiterii). */
export function ownerOutreachTemplateForCategory(category?: string | null): string {
  return /vanzare|sale/i.test(String(category ?? ""))
    ? WA_OWNER_TAKEOVER_TEMPLATE_SALE
    : WA_OWNER_TAKEOVER_TEMPLATE_RENT;
}

/** Toate șabloanele primului mesaj cu butoane recunoscute la răspuns: v1 + preluare. */
export const OWNER_OUTREACH_TEMPLATE_NAMES: readonly string[] = [
  WA_OWNER_OUTREACH_TEMPLATE,
  WA_OWNER_TAKEOVER_TEMPLATE_SALE,
  WA_OWNER_TAKEOVER_TEMPLATE_RENT,
];

export function isOwnerOutreachTemplate(name?: string | null): boolean {
  return !!name && OWNER_OUTREACH_TEMPLATE_NAMES.includes(name);
}

export function ownerOutreachZone(p?: { zone?: string | null; location?: string | null } | null): string {
  const z = String(p?.zone || p?.location || "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  return (z || "Timișoara").slice(0, 60);
}

/**
 * Linkul spre analiza gratuită: scurt și curat (`https://realtrust.ro/e/<cod>`) când anunțul are cod;
 * varianta lungă rămâne doar ca rezervă pentru rânduri fără cod.
 */
export function ownerOutreachPreviewUrl(p?: {
  zone?: string | null; location?: string | null; category?: string | null; source_url?: string | null;
  short_code?: string | null;
} | null): string {
  const short = estimateShortUrl(p);
  if (short) return short;
  const params = new URLSearchParams();
  params.set("zona", ownerOutreachZone(p));
  const tip = /vanzare|sale/i.test(String(p?.category ?? "")) ? "vanzare" : "inchiriere";
  params.set("tip", tip);
  // `listing_type=inchiriere` afișează pe /analiza-anunt eticheta pentru închiriere clasică & regim hotelier.
  params.set("listing_type", tip);
  const src = String(p?.source_url ?? "").trim();
  if (/^https:\/\//i.test(src)) params.set("url", src.slice(0, 500));
  return `https://realtrust.ro/analiza-anunt?${params.toString()}`;
}

export const WA_OWNER_OUTREACH_COMPONENTS = [
  {
    type: "BODY",
    text: WA_OWNER_OUTREACH_BODY,
    example: { body_text: [["Iosefin", "https://realtrust.ro/e/k7m2qx9a"]] },
  },
  { type: "FOOTER", text: WA_OWNER_OUTREACH_FOOTER },
  {
    type: "BUTTONS",
    buttons: [
      { type: "QUICK_REPLY", text: OWNER_OUTREACH_BUTTONS.consent },
      { type: "QUICK_REPLY", text: OWNER_OUTREACH_BUTTONS.hotelCalc },
      { type: "QUICK_REPLY", text: OWNER_OUTREACH_BUTTONS.decline },
    ],
  },
];

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** true pentru butonul „Calcul Regim Hotelier” (și varianta scrisă „Vreau calcul regim hotelier”). */
export function isHotelCalcRequest(raw: string): boolean {
  return /^(?:vreau\s+)?(?:un\s+)?calcul(?:ul)?\s+(?:pentru\s+)?(?:in\s+)?regim(?:ul)?\s+hotelier[\s!.]*$/.test(norm(raw));
}

/** Întrebare sau cerere în limbaj natural de la proprietar care merită preluată de un om. */
export function looksLikeOwnerQuestion(raw: string): boolean {
  const t = norm(raw);
  if (t.length < 6) return false;
  if (t.includes("?")) return true;
  return /^(?:cat|cate|cand|cum|unde|care|ce|de ce|cine|se poate|puteti|aveti|exista|ma intereseaza|as vrea sa stiu|vreau sa stiu)\b/.test(t);
}

/** Răspunsurile afirmative acceptate pentru primul mesaj cu butoane. */
const OUTREACH_AFFIRMATIVE_RE =
  /^(?:da+|da,?\s+(?:puteti|se\s+poate)(?:\s+(?:sa\s+)?(?:il\s+)?publica(?:ti)?)?|pute?ti(?:\s+sa)?\s+(?:il\s+)?publica(?:ti)?|(?:e|este)\s+in\s+regula|in\s+regula)(?:[\s!.,]+(?:multumesc|mersi|va\s+multumesc))?[\s!.,]*$/;

/** „button” = butonul DA (v1 sau preluare); „text” = DA / Puteți publica / E în regulă scris. */
export function ownerOutreachConsentReply(raw: string): "button" | "text" | null {
  const t = norm(raw);
  if (!t) return null;
  if (t === norm(OWNER_OUTREACH_BUTTONS.consent) || t === norm(OWNER_TAKEOVER_BUTTONS.consent)) return "button";
  return OUTREACH_AFFIRMATIVE_RE.test(t) ? "text" : null;
}

export type OwnerOutreachConsentCheck =
  | { status: "valid"; trigger: "outreach_button" | "outreach_text" }
  | { status: "missing_template" }
  | { status: "not_applicable" };

/**
 * Acordul din fluxul cu butoane este valid DOAR dacă trimiterea unui șablon
 * recunoscut (v1 sau preluare vânzare/închiriere) e confirmată în
 * `request_template` și proprietarul a apăsat butonul DA sau a scris
 * DA / Puteți publica / E în regulă.
 * Butonul fără confirmarea șablonului nu este acord; textul fără șablon rămâne pe regulile vechi.
 */
export function ownerOutreachConsentCheck(raw: string, requestTemplate?: string | null): OwnerOutreachConsentCheck {
  const reply = ownerOutreachConsentReply(raw);
  if (!reply) return { status: "not_applicable" };
  if (isOwnerOutreachTemplate(requestTemplate)) {
    return { status: "valid", trigger: reply === "button" ? "outreach_button" : "outreach_text" };
  }
  return reply === "button" ? { status: "missing_template" } : { status: "not_applicable" };
}

/** Răspuns către proprietar când butonul DA vine fără confirmarea șablonului: preia un om. */
export const OWNER_CONSENT_UNVERIFIED_ACK =
  "Mulțumim! Un coleg RealTrust vă confirmă activarea în scurt timp, aici pe WhatsApp.";

// ─────────────────────────────────────────────────────────────────────────────
// Răspunsurile proprietarului după mesajul cu butoane (outreach_proprietar_butoane_v1).
// ─────────────────────────────────────────────────────────────────────────────

// Răspunsuri fixe la obiecțiile reale ale proprietarilor, reglate pe
// psihologia preluării (Adrian, 17 dec 2026): fiecare validează scurt,
// dă faptul care reduce riscul perceput și revine la pasul mic — acordul
// de publicare în forma din previzualizare. Fără regim hotelier aici.
/** Cost: zero risc financiar. */
export const OWNER_OUTREACH_FEE_REPLY =
  "Pentru preluarea anunțului nu plătiți nimic: 0 lei la listare și 0% comision, fără exclusivitate. Dacă nu vă aduce clienți relevanți, vă retrageți oricând cu un mesaj aici. Îl publicăm în forma din previzualizare?";
/** Exclusivitate: libertatea rămâne întreagă. */
export const OWNER_OUTREACH_EXCLUSIVITY_REPLY =
  "Nu vă cerem exclusivitate: anunțul dumneavoastră rămâne activ oriunde doriți, iar la noi îl scoatem oricând, cu un mesaj aici. Preluarea e doar un canal în plus, gratuit. Îl publicăm în forma din previzualizare?";
/** Control: proprietarul aprobă varianta publicată. */
export const OWNER_OUTREACH_CONTROL_REPLY =
  "Controlul rămâne la dumneavoastră: publicăm doar varianta aprobată de dumneavoastră, cu prețul/chiria și detaliile din anunțul dumneavoastră, iar orice corectură o facem imediat, la un mesaj distanță. Publicăm varianta din previzualizare sau doriți o corectură înainte?";
/** Încredere: dovada e vechimea agenției, nu cazările administrate. */
export const OWNER_OUTREACH_TRUST_REPLY =
  "Întrebare corectă. Suntem RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara, iar anunțul dumneavoastră public l-am văzut pe portal. Nu vă cerem bani, exclusivitate sau acte: doar acordul de publicare, revocabil oricând. Îl publicăm în forma din previzualizare?";
/** Timp: filtrăm noi cererile. */
export const OWNER_OUTREACH_TIME_REPLY =
  "Tocmai de aceea filtrăm noi toate cererile: dumneavoastră primiți doar clienții relevanți, fără apeluri de curiozitate, și decideți cu cine discutați. Preluarea nu vă cere timp în plus. Îl publicăm în forma din previzualizare?";
/** Butonul „Am o întrebare”: invităm întrebarea, fără presiune. */
export const OWNER_OUTREACH_QUESTION_REPLY =
  "Desigur, întrebați-mă orice despre preluare: costuri, exclusivitate, cum filtrăm cererile sau cum vă retrageți. Răspund aici, pe scurt.";
/** Siguranță/chiriași: proprietarul decide, noi filtrăm. */
export const OWNER_OUTREACH_SAFETY_REPLY =
  "Preocuparea e legitimă. Noi filtrăm cererile și vă transmitem doar solicitările serioase; dumneavoastră decideți cu cine discutați și pe cine acceptați, fără nicio obligație față de noi. Îl publicăm în forma din previzualizare?";

/** Confirmare când proprietarul trimite corecturi și nu există alt răspuns pregătit. */
export const OWNER_CUSTOM_NOTES_ACK =
  "Mulțumim! Am notat ce ne-ați transmis, iar un coleg RealTrust verifică detaliile și vă confirmă aici.";

/** Confirmare când anunțul nu mai este valabil (vândut / închiriat). */
export const OWNER_LISTING_CLOSED_ACK =
  "Mulțumim că ne-ați anunțat! Am notat că anunțul nu mai este valabil și nu vă mai deranjăm. Mult succes!";

/** Prefixul alertelor către administrator (bold pe WhatsApp cu *…*). */
export const OWNER_REQUEST_ALERT_PREFIX = "[MODIFICARE/SOLICITARE PROPRIETAR DETECTATĂ]: ";

export function ownerRequestAlertLine(message: string): string {
  return `*${OWNER_REQUEST_ALERT_PREFIX.trim()}* ${message}`;
}

export type OwnerOutreachOptOut = "retrag" | "nu" | "sold" | "unavailable";
export type OwnerOutreachReplySignals = {
  optOut: OwnerOutreachOptOut | null;
  fee: boolean;
  exclusivity: boolean;
  control: boolean;
  trust: boolean;
  time: boolean;
  question: boolean;
  safety: boolean;
  customNotes: boolean;
};

const FEE_RE = /\b(?:cost\w*|comision\w*|pret(?:ul)?\s+servici\w*|pretul\s+serviciilor)\b/;
// Întrebările despre administrare (15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb)) nu primesc răspunsul „0 lei”.
const MANAGEMENT_RE = /administr|regim\w*\s+hotelier|\bhotelier|apart\s*hotel/;
const SAFETY_RE = /\b(?:student\w*|stricaci\w*|garanti\w*|sigurant\w*)\b/;
const EXCLUSIVITY_RE = /exclusiv|doar la voi|legat de voi|contract de exclusivitate/;
const CONTROL_RE = /fara acordul meu|schimbati (pretul|detaliile)|modificati|corectur|aprob eu|decid eu|control/;
const TRUST_RE = /cine sunteti|de unde (aveti|stiti)|teapa|firma reala|incredere|cum ati gasit/;
const TIME_RE = /nu am timp|sunt ocupat|nu ma deranjati|prea multe apeluri|vizite multe/;
const CUSTOM_RE = /\b(?:pret\w*|parcar\w*|negociabil\w*|liber\w*|poz[ae]\w*)\b/;
const SOLD_RE = /\bs-?a\s+(?:vandut|inchiriat)\b|\b(?:e|este|a\s+fost)\s+(?:deja\s+)?(?:vandut|inchiriat)\w*\b|\bam\s+(?:vandut|inchiriat)\b/;
const UNAVAILABLE_RE = /\bnu\s+mai\s+(?:e|este)\s+(?:valabil|disponibil)\w*/;

/**
 * Semnalele din răspunsul proprietarului: retragere / refuz / vândut, întrebare de cost,
 * obiecție de siguranță și corecturi (cifre, preț, parcare, negociabil, liber, poze, calcul hotelier).
 */
export function ownerOutreachReplySignals(raw: string): OwnerOutreachReplySignals {
  const t = norm(raw);
  const none: OwnerOutreachReplySignals = { optOut: null, fee: false, exclusivity: false, control: false, trust: false, time: false, question: false, safety: false, customNotes: false };
  if (!t) return none;
  let optOut: OwnerOutreachOptOut | null = null;
  if (/^retrag\b/.test(t)) optOut = "retrag";
  else if (/^nu+(?:\s+doresc)?[\s!.,]*$/.test(t)) optOut = "nu";
  else if (SOLD_RE.test(t)) optOut = "sold";
  else if (UNAVAILABLE_RE.test(t)) optOut = "unavailable";
  if (optOut) return { ...none, optOut };
  const fee = FEE_RE.test(t) && !MANAGEMENT_RE.test(t);
  const safety = SAFETY_RE.test(t);
  const exclusivity = EXCLUSIVITY_RE.test(t);
  const control = CONTROL_RE.test(t);
  const trust = TRUST_RE.test(t);
  const time = TIME_RE.test(t);
  // Butonul „Am o întrebare” al șabloanelor de preluare.
  const question = t === norm(OWNER_TAKEOVER_BUTTONS.question);
  const hasDigits = /\d/.test(t);
  // „Cât e prețul serviciilor?” este o întrebare de cost, nu o corectură de preț.
  const customWords = CUSTOM_RE.test(fee ? t.replace(FEE_RE, " ") : t);
  const customNotes = hasDigits || customWords || isHotelCalcRequest(raw);
  return { optOut: null, fee, exclusivity, control, trust, time, question, safety, customNotes };
}

/** Textul răspunsului automat pentru cost și/sau obiecții (null dacă nu e cazul). */
export function ownerOutreachObjectionReply(s: OwnerOutreachReplySignals): string | null {
  const parts = [
    s.question ? OWNER_OUTREACH_QUESTION_REPLY : null,
    s.fee ? OWNER_OUTREACH_FEE_REPLY : null,
    s.exclusivity ? OWNER_OUTREACH_EXCLUSIVITY_REPLY : null,
    s.control ? OWNER_OUTREACH_CONTROL_REPLY : null,
    s.trust ? OWNER_OUTREACH_TRUST_REPLY : null,
    s.time ? OWNER_OUTREACH_TIME_REPLY : null,
    s.safety ? OWNER_OUTREACH_SAFETY_REPLY : null,
  ].filter(Boolean);
  return parts.length ? parts.join("\n\n") : null;
}
