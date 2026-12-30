// Șabloanele primului mesaj către proprietari. Trimiterea rulează pe
// șabloanele de preluare aprobate; v1 rămâne doar pentru recunoașterea
// răspunsurilor la mesajele vechi (corpul vechi, cu clienți existenți inventați,
// nu mai există în cod și nu mai poate fi recreat).
import { estimateShortUrl } from "./estimateShortLink.ts";

export const WA_OWNER_OUTREACH_TEMPLATE = "outreach_proprietar_butoane_v1";
export const WA_OWNER_OUTREACH_LANGUAGE = "ro";

/** Textele butoanelor (Meta permite maximum 25 de caractere pe buton). */
export const OWNER_OUTREACH_BUTTONS = {
  consent: "DA, activează gratuit",
  hotelCalc: "Calcul Regim Hotelier",
  decline: "Nu doresc",
} as const;

/** Subsol: cererea de acord rămâne explicită și retragerea e anunțată de la început. */
export const WA_OWNER_OUTREACH_FOOTER = "Răspundeți DA pentru publicare sau NU. Retragere: RETRAG";

/**
 * Șabloanele de preluare (forma finală aprobată de Adrian, 17 dec 2026),
 * APPROVED la Meta și comutate în trimitere la decizia lui din 18 dec 2026.
 * Ordinea aprobată: întâi acordul de preluare a anunțului
 * pe realtrust.ro, alternativa de regim hotelier vine separat, după o
 * zi-două; de aceea butonul de calcul hotelier dispare din primul mesaj.
 * Dovada e vechimea agenției, nu cazările administrate (decizie Adrian).
 * `outreach-dispatch` trimite șablonul potrivit tipului de anunț prin
 * `ownerOutreachTemplateForCategory`; v1 rămâne doar pentru recunoașterea
 * răspunsurilor la mesajele vechi. Recunoașterea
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

/** Șablonul de preluare potrivit tipului de anunț (trimiterea automată). */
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
  // Abordarea în 2 pași (19 dec 2026): acordul contează doar după pasul 2,
  // poarta o ține webhook-ul (confirmarea de la pasul 1 nu publică).
  "outreach_disponibilitate_v1",
  // Test 14 zile (29 dec 2026): pasul 1 dublă ofertă, pasul 2 curat.
  "outreach_preluare_test_inchiriere_v1",
  "outreach_preluare_test_vanzare_v1",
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
  /^(?:da+|ok|se\s+poate|publicati|da,?\s+(?:puteti|se\s+poate)(?:\s+(?:sa\s+)?(?:il\s+)?publica(?:ti)?)?|pute?ti(?:\s+sa)?\s+(?:il\s+)?publica(?:ti)?|(?:e|este)\s+in\s+regula|in\s+regula)(?:[\s!.,]+(?:multumesc|mersi|va\s+multumesc))?[\s!.,]*$/;

/** „button” = butonul DA (v1 sau preluare); „text” = DA / Puteți publica / E în regulă scris. */
export function ownerOutreachConsentReply(raw: string): "button" | "text" | null {
  const t = norm(raw);
  if (!t) return null;
  if (t === norm(OWNER_OUTREACH_BUTTONS.consent) || t === norm(OWNER_TAKEOVER_BUTTONS.consent) || t === "da, publicati") return "button";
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
export function ownerOutreachConsentCheck(
  raw: string,
  requestTemplate?: string | null,
  opts?: { step2Sent?: boolean },
): OwnerOutreachConsentCheck {
  const reply = ownerOutreachConsentReply(raw);
  if (!reply) return { status: "not_applicable" };
  // Fluxul în doi pași: un „DA” după pasul 1 e confirmare de disponibilitate,
  // NU acord de publicare — acordul contează doar după pasul 2 cu butoane
  // (opts.step2Sent). Fără această poartă, wa-consent-recheck putea
  // înregistra acordul sărind pasul 2 aprobat.
  if ((requestTemplate === "outreach_disponibilitate_v1" ||
    requestTemplate === "outreach_preluare_test_inchiriere_v1" ||
    requestTemplate === "outreach_preluare_test_vanzare_v1") && !opts?.step2Sent) {
    return { status: "not_applicable" };
  }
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

// ─────────────────────────────────────────────────────────────────────────────
// Abordarea în 2 pași (Adrian, 19 dec 2026): pasul 1 e o întrebare simplă
// de disponibilitate, fără mențiune de agenție/transparență (decizia lui
// explicită); confirmarea deschide fereastra de 24h, în care pasul 2 aduce
// propunerea de preluare cu previzualizarea și butoane rapide. Fără al
// treilea pas. Regulile existente rămân: verificat, complet cu telefon,
// agenții excluse, max 10/zi, o dată per proprietar, 09:00–19:00, stop la
// primul răspuns, contorul comun.
// ─────────────────────────────────────────────────────────────────────────────

export const WA_OWNER_TWO_STEP_TEMPLATE = "outreach_disponibilitate_v1";

/**
 * Corpul pasului 1: salut fix „Bună ziua!” (Adrian, 19 dec 2026) — Meta
 * respinge variabilele la începutul șablonului, deci salutul după oră ca
 * {{1}} nu poate fi creat; {{1}} vânzare/închiriere, {{2}} zonă/complex.
 */
export const WA_OWNER_TWO_STEP_BODY =
  "Bună ziua! În legătură cu anunțul dumneavoastră de {{1}} din {{2}}, mai este valabil?";

export const WA_OWNER_TWO_STEP_COMPONENTS = [
  {
    type: "BODY",
    text: WA_OWNER_TWO_STEP_BODY,
    example: { body_text: [["vânzare", "complexul City of Mara"]] },
  },
];

/** Complexele aprobate de Adrian pentru variabila {{2}} (denumire curată). */
export const TWO_STEP_APPROVED_COMPLEXES: readonly { name: string; aliases: string[] }[] = [
  { name: "City of Mara", aliases: ["city of mara"] },
  { name: "Fructus Plaza", aliases: ["fructus plaza", "fructus"] },
  { name: "Ring Residence", aliases: ["ring residence"] },
  { name: "NordOne Brediceanu", aliases: ["nordone brediceanu", "nord one brediceanu", "nordone", "nord one"] },
  { name: "Dorobanților Residence", aliases: ["dorobantilor residence", "dorobanților residence"] },
  { name: "Paltim", aliases: ["paltim"] },
  { name: "Vivalia", aliases: ["vivalia"] },
  { name: "Denya Forest", aliases: ["denya forest"] },
  { name: "Ateneo", aliases: ["ateneo"] },
  { name: "XCity", aliases: ["xcity", "x-city", "x city"] },
  { name: "Monarh", aliases: ["monarh"] },
  { name: "Iris", aliases: ["iris"] },
  { name: "Future Residence", aliases: ["future residence"] },
];

type TwoStepListing = {
  title?: string | null; zone?: string | null; location?: string | null;
  description?: string | null; category?: string | null;
} | null | undefined;

const twoStepHaystack = (p: TwoStepListing) =>
  norm(`${p?.title ?? ""} ${p?.zone ?? ""} ${p?.location ?? ""}`);

/** ISHO e blocat automat din flux (nu permite regim hotelier; decizie Adrian). */
export function isIshoListing(p: TwoStepListing): boolean {
  return /\bisho\b/.test(twoStepHaystack(p));
}

/** Cartiere cunoscute, căutate în titlu/locație când zona lipsește. */
const TWO_STEP_KNOWN_ZONES: readonly string[] = [
  "Complex Studențesc", "Circumvalațiunii", "Torontalului", "Aradului",
  "Șagului", "Lipovei", "Girocului", "Urseni", "Soarelui", "Dâmbovița",
  "Blașcovici", "Take Ionescu", "Ultracentral", "Medicinei", "Stadion",
  "Braytim", "Mehala", "Iosefin", "Steaua", "Cetate", "Centru",
];

/**
 * Curăță un candidat de zonă: „Calea Aradului” → „Aradului” (arterele
 * Calea X sunt nume de zonă), „ȘAGULUI – DÂMBOVIȚA” → „Șagului”.
 * Strada exactă (Strada/Bulevardul…, orice cifră) și frazele descriptive
 * din locație nu trec niciodată.
 */
function cleanZoneCandidate(raw?: string | null): string | null {
  let z = String(raw ?? "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim()
    .split(/\s*[–—|/]\s*|\s+-\s+/)[0].trim()
    .replace(/,?\s*(timișoara|timisoara)$/i, "").trim()
    .replace(/^complexul\s+/i, "").replace(/^zona\s+/i, "").trim()
    .replace(/^calea\s+/i, "").trim();
  if (!z || /\d/.test(z) || z.length > 32) return null;
  if (/^(str\.?|strada|bd\.?|bulevardul|splaiul|aleea|piata|piața)\b/i.test(z)) return null;
  if (/^(timișoara|timisoara)$/i.test(z)) return null;
  const words = z.split(" ");
  if (words.length > 3) return null;
  // Frază descriptivă din locație („liniștită de case”), nu nume de zonă.
  if (/\b(de|si|cu|pe|la|foarte|bine|excelent|accesibil|conectat|linistit|situat)/.test(norm(z))) return null;
  if (z === z.toUpperCase()) {
    z = words.map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(" ");
  }
  return z;
}

/**
 * Variabila {{2}}: complexul aprobat („complexul City of Mara”, fără
 * „complexul” dublat) sau, ca rezervă, cartierul/zona („zona Ultracentral”),
 * niciodată strada exactă lungă. Zona se caută în ordine: câmpul zone
 * (curățat, inclusiv „Calea X” → „zona X”), locație, „zona X”/cartier
 * cunoscut în titlu; „Timișoara” rămâne doar rezerva onestă când anunțul
 * nu poartă nicio zonă (21 dec 2026: 2 din 3 generice aveau zona în
 * „Calea Aradului”/„Calea Șagului”, respinsă ca stradă).
 */
export function twoStepZoneParam(p: TwoStepListing): string {
  const hay = twoStepHaystack(p);
  for (const c of TWO_STEP_APPROVED_COMPLEXES) {
    if (c.aliases.some((a) => new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(hay))) {
      return `complexul ${c.name}`;
    }
  }
  const fromZone = cleanZoneCandidate(p?.zone);
  if (fromZone) return `zona ${fromZone}`;
  const fromLocation = cleanZoneCandidate(p?.location);
  if (fromLocation) return `zona ${fromLocation}`;
  const title = String(p?.title ?? "");
  const labelled = title.match(/(?:zona|cartierul)\s+([A-ZĂÂÎȘȚ][\wăâîșț-]*(?:\s+[A-ZĂÂÎȘȚ][\wăâîșț-]*)?)/i);
  const fromTitle = cleanZoneCandidate(labelled?.[1]);
  if (fromTitle) return `zona ${fromTitle}`;
  const titleHay = norm(`${title} ${p?.location ?? ""}`);
  for (const z of TWO_STEP_KNOWN_ZONES) {
    if (new RegExp(`\\b${norm(z).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(titleHay)) {
      return `zona ${z}`;
    }
  }
  return "Timișoara";
}

/** Parametrii pasului 1: {{1}} vânzare/închiriere, {{2}} zonă/complex. */
export function twoStepTemplateParams(p: TwoStepListing): [string, string] {
  return [
    /vanzare|sale/i.test(String(p?.category ?? "")) ? "vânzare" : "închiriere",
    twoStepZoneParam(p),
  ];
}

/** Pasul 2, forma exactă a lui Adrian, cu linkul de previzualizare. */
export function twoStepSecondMessage(previewUrl: string): string {
  return "Mulțumesc pentru răspuns! Mă numesc Andrei, scriu din partea RealTrust, agenție imobiliară din Timișoara " +
    "cu peste 25 de ani de activitate. Ne-a atras atenția proprietatea și voiam să vă întreb dacă ați fi deschis " +
    "să o preluăm gratuit ca să o prezentăm clienților noștri, pe realtrust.ro, exact cu prețul și detaliile din " +
    "anunțul dumneavoastră. Retragerea se face oricând printr-un mesaj aici, iar noi filtrăm toate cererile, ca să " +
    `primiți doar clienții relevanți. Vedeți aici cum ar arăta anunțul: ${previewUrl}. Îl putem publica în forma asta?`;
}

/** Butoanele rapide ale pasului 2 (WhatsApp interactiv: max 20 de caractere). */
export const TWO_STEP_BUTTONS = [
  { id: "btn_publish_yes", title: "DA, publicați" },
  { id: "btn_has_question", title: "Am o întrebare" },
  { id: "btn_opt_out", title: "Nu doresc" },
] as const;

/**
 * Apăsarea pe buton dintr-un mesaj WhatsApp primit (Adrian, 22 dec 2026):
 * se înregistrează ca atare în bază și în firul Admin, deosebită de textul
 * liber. Acoperă butoanele interactive (pasul 2), butoanele de șablon și
 * listele. Textul liber întoarce null.
 */
export function waButtonPress(
  msg: {
    type?: string;
    button?: { text?: string; payload?: string };
    interactive?: {
      button_reply?: { id?: string; title?: string };
      list_reply?: { id?: string; title?: string };
    };
  } | null | undefined,
): { buttonId: string | null; buttonTitle: string } | null {
  if (!msg) return null;
  if (msg.type === "button" && msg.button?.text) {
    return { buttonId: msg.button.payload || null, buttonTitle: msg.button.text };
  }
  if (msg.type === "interactive") {
    const reply = msg.interactive?.button_reply || msg.interactive?.list_reply;
    if (reply?.title) return { buttonId: reply.id || null, buttonTitle: reply.title };
  }
  return null;
}

/** Închiderea politicoasă la refuz (forma lui Adrian). */
export const TWO_STEP_OPT_OUT_CLOSING =
  "Am înțeles, vă mulțumesc pentru răspuns! Nu vă mai contactăm în legătură cu acest anunț. O zi frumoasă!";

export type TwoStepReplyKind = "confirm" | "consent" | "refusal" | "question";

/** Răspunsul la pasul 1: confirmarea disponibilității NU e acord de publicare. */
export function classifyTwoStepFirstReply(raw: string): TwoStepReplyKind {
  const t = norm(raw);
  if (!t) return "question";
  // Refuzul are prioritate oriunde în mesaj: „Da, mai este valabil, dar nu
  // doresc” oprește definitiv, nu declanșează pasul 2.
  if (/^(nu doresc|nu|nu mai e valabil|nu mai este valabil|nu mai e disponibil|s-a vandut|s-a inchiriat|retrag|stop)\b/.test(t)
    || /\b(nu mai e|nu mai este|nu e|nu este) (valabil|disponibil)\b/.test(t)
    || /\bnu (doresc|vreau|ma intereseaza)\b/.test(t)
    // Cazul George, 30 dec 2026: typo „nu sunt interasat” citit confirmare.
    || /\bnu (sunt|suntem) inter[a-z]{3,8}\b/.test(t)
    || /\bnu (ma|ne) inter[a-z]{3,8}\b/.test(t)
    || /\bs-?a (vandut|inchiriat)\b/.test(t)
    // Vândut/închiriat deja, număr greșit, nu e proprietarul: oprire, nu pasul 2.
    || /\b(am|deja am|l-am|l-am dat|a fost) (vandut|inchiriat)\b/.test(t)
    || /\b(numar gresit|nu sunt proprietar|nu e numarul meu|greseala)\b/.test(t)
    // Refuz ostil fără „nu doresc” (caz auditat 24 dec 2026: „Opriti-va cu
    // vrajala asta” a rămas fără răspuns și fără DNC): oprire definitivă.
    || /\b(opriti|opriti-va|incetati|lasati-ma in pace|nu ma mai (contactati|sunati|deranjati|scrieti))\b/.test(t)) return "refusal";
  // Confirmarea poate veni după salut și detalii (cazul Artmix Studio,
  // 24 dec 2026: „Bună ziua. Apartamentul este în zona spitalului județean.
  // Da, mai este valabil.”) — nu doar la începutul mesajului.
  if (/^(da|da,? (este|e) valabil|este valabil|e valabil|valabil|da,? mai este|mai este valabil|disponibil|este disponibil|e disponibil|da,? este|da,? e)\b/.test(t)
    || /\bda,? mai este valabil\b/.test(t)
    || /\bmai este valabil\b/.test(t)
    || /\b(este|e|inca este|inca e) valabil\b/.test(t)
    || /\b(este|e|inca este|inca e|mai este) disponibil\b/.test(t)
    || /(^|[.!]\s*)da\b/.test(t)) return "confirm";
  return "question";
}

/**
 * Răspunsul la pasul 2 (buton sau text liber, regulile lui Adrian):
 * da/ok/se poate/publicați = acord; nu/nu mă interesează/ștergeți/nu vreau
 * agenții = refuz; orice altceva = întrebare.
 */
export function classifyTwoStepSecondReply(raw: string): TwoStepReplyKind {
  const t = norm(raw);
  if (!t) return "question";
  // Cazul Sorlea (29 dec 2026): „Nu reușesc să văd anunțul… suntem de acord
  // cu promovarea” a fost citit refuz doar pentru că începe cu „Nu”.
  // Acordul explicit oriunde în mesaj bate negația de deschidere; doar un
  // refuz explicit (nu doresc/vreau, nu sunt de acord, stop, retrag) oprește.
  const explicitRefusal = /\b(nu doresc|nu vreau|nu ma intereseaza|nu sunt inter[a-z]{3,8}|nu suntem inter[a-z]{3,8}|nu sunt de acord|nu suntem de acord|retrag|stop)\b/.test(t);
  const explicitConsent = /\b(suntem de acord|sunt de acord|de acord cu (promovarea|publicarea)|puteti publica|publicati anuntul|da,? publicati)\b/.test(t);
  if (explicitConsent && !explicitRefusal) return "consent";
  if (explicitRefusal) return "refusal";
  if (t === norm(TWO_STEP_BUTTONS[0].title) || t === "publicati anuntul"
    || /^(da|ok|se poate|publicati|publica|da,? publicati|da,? se poate|de acord|sunt de acord|puteti publica)\b/.test(t)) return "consent";
  // „Discuție 15 minute” = răspuns cald pentru Adrian, nu acord/refuz.
  if (t === "discutie 15 minute") return "question";
  if (t === norm(TWO_STEP_BUTTONS[2].title)
    || /^(nu|nu ma intereseaza|nu sunt inter[a-z]{3,8}|stergeti|nu vreau agentii|nu vreau|retrag|stop)\b/.test(t)) return "refusal";
  return "question";
}
