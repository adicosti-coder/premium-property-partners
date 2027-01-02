// Andrei citește anunțul și pozele și personalizează mesajul către proprietar
// (decizie Adrian, 17 dec 2026).
//
// Primul contact rămâne șablonul Meta aprobat `outreach_proprietar_butoane_v1`
// cu doi parametri: {{1}} zona și {{2}} linkul de analiză. Personalizarea
// intră în {{1}} ca descriere factuală scurtă a apartamentului concret
// („Iosefin (2 camere, 55 mp; living luminos cu balcon)”), fără un șablon nou
// de aprobat la Meta. Mesajul bogat, personalizat, e mesajul de continuare
// după răspunsul proprietarului, în fereastra de 24 de ore, prin
// `wa-andrei-reply`, care primește observația verificată în prompt.
//
// Modelul: Gemini direct gratuit (același `GEMINI_API_KEY` ca Andrei pe site
// și pe WhatsApp), maximum 4 poze, o singură generare per anunț (cache în
// `prospect_listings.andrei_message_*`), deci maximum 10 generări/zi la capul
// aprobat al automatizării și o singură dată per proprietar. Cost: 0 € cât
// ține cota gratuită; la epuizare sau eroare se cade pe textul determinist
// din faptele anunțului și trimiterea nu se blochează.
//
// Gărzi deterministe, verificate în teste: intrarea e anonimizată (fără
// telefon, nume de contact, URL sursă), observația nu conține cifre inventate
// (fără digiți, procente sau sume), mesajul de continuare poate cita doar
// cifrele aprobate (19 proprietăți conform Booking.com, 9,7/10 din 594 recenzii Booking, pachete
// 15/18/20/25% + TVA, randament până la 9,4% net), fără garanții, fără
// fotografii „gratuite/incluse”, fără linkuri sau date de contact generate.
// Orice încălcare aruncă textul modelului și folosește rezerva deterministă.
// Suprafața suspectă pentru numărul de camere (545 mp la 2 camere, virgula
// pierdută la colectare) nu intră în prompt, rezervă sau parametru
// (`_shared/listingSurface.ts`); faptul se omite, mesajul nu se blochează.
// Fișier pur (fără Deno/Supabase), folosit de funcții și de teste.

import { assistantCompanyFactLines } from "./assistantCompanyFacts.ts";
import { ownerOutreachZone } from "./waOwnerOutreachTemplate.ts";
import { formatSurfaceSqm, plausibleSurfaceSqm, suspiciousSurface } from "./listingSurface.ts";

export { suspiciousSurface } from "./listingSurface.ts";

export const ANDREI_MESSAGE_MODEL = "gemini-3.6-flash";
export const ANDREI_MESSAGE_MAX_IMAGES = 4;
export const ANDREI_OBSERVATION_MAX = 90;
export const ANDREI_CONTINUATION_MAX = 420;
export const ANDREI_TEMPLATE_PARAM_MAX = 110;

export type ListingForAndreiMessage = {
  title?: string | null;
  description?: string | null;
  zone?: string | null;
  location?: string | null;
  price?: number | null;
  currency?: string | null;
  rooms?: number | null;
  size?: number | null;
  category?: string | null;
  images?: unknown;
};

export type AndreiListingMessage = {
  /** Observație calitativă scurtă, fără cifre: intră în parametrul {{1}}. */
  observation: string;
  /** Mesaj de continuare după răspuns, în fereastra de 24 de ore. */
  continuation: string;
  /** true când textul vine din model și a trecut gărziile; false = rezerva deterministă. */
  fromModel: boolean;
};

/** URL-urile pozelor anunțului (șiruri sau obiecte cu url/src), https, unice, maximum 4. */
export function listingImageUrls(images: unknown, max = ANDREI_MESSAGE_MAX_IMAGES): string[] {
  if (!Array.isArray(images)) return [];
  const urls: string[] = [];
  for (const item of images) {
    const raw = typeof item === "string"
      ? item
      : item && typeof item === "object"
        ? String((item as Record<string, unknown>).url ?? (item as Record<string, unknown>).src ?? "")
        : "";
    const url = raw.trim();
    if (!/^https:\/\//i.test(url) || urls.includes(url)) continue;
    urls.push(url);
    if (urls.length >= max) break;
  }
  return urls;
}

const clean = (s: unknown, max: number) =>
  String(s ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** Scoate telefoane, e-mailuri și URL-uri din textul liber al anunțului. */
export function scrubListingText(s: unknown, max: number): string {
  return clean(s, max * 2)
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ")
    .replace(/(?:\+?40|0)[\s.-]?7\d{2}(?:[\s.-]?\d{3}){2}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Faptele anunțului, anonimizate: fără telefon, nume de contact sau URL sursă. */
export function listingFactsText(p: ListingForAndreiMessage): string {
  // Suprafața suspectă nu ajunge la model nici prin titlu/descriere, ca să
  // nu o repete în mesajul de continuare („545 mp” în loc de 54,5).
  const suspect = suspiciousSurface(p.rooms, p.size);
  const scrubSurface = (t: string) => suspect && p.size
    ? t.replace(new RegExp(`\\b${p.size}\\s*(?:mp|m2|m²)\\b`, "gi"), " ")
    : t;
  const lines = [
    p.title ? `Titlu: ${scrubSurface(scrubListingText(p.title, 160))}` : null,
    `Zonă: ${ownerOutreachZone(p)}`,
    p.rooms ? `Camere: ${p.rooms}` : null,
    plausibleSurfaceSqm(p.rooms, p.size) ? `Suprafață: ${formatSurfaceSqm(plausibleSurfaceSqm(p.rooms, p.size)!)}` : null,
    p.price ? `Preț cerut: ${p.price} ${p.currency ?? "EUR"}` : null,
    p.category ? `Tip anunț: ${clean(p.category, 40)}` : null,
    p.description ? `Descriere: ${scrubSurface(scrubListingText(p.description, 1200))}` : null,
  ].filter(Boolean);
  return lines.join("\n");
}

/** Promptul lui Andrei pentru citirea anunțului și a pozelor. */
export function andreiListingMessagePrompt(p: ListingForAndreiMessage, imageCount: number, knowledgeFragment?: string | null): string {
  return [
    "Ești Andrei, consultant RealTrust Timișoara. Citești anunțul unui proprietar și pozele apartamentului, ca să-i scrii un mesaj personalizat, cald și concret, nu un șablon generic.",
    imageCount > 0
      ? `Ai ${imageCount} poze ale apartamentului atașate. Observația trebuie să vină din ce se vede în poze sau scrie în anunț: lumină, balcon/terasă, mobilare, finisaje, vedere, stare. Nu inventa nimic ce nu se vede sau nu scrie.`
      : "Nu ai poze; observația vine doar din textul anunțului. Nu inventa nimic ce nu scrie.",
    "REGULI STRICTE:",
    `- „observatie”: maximum ${ANDREI_OBSERVATION_MAX} de caractere, o singură frază scurtă, FĂRĂ cifre, procente, sume sau prețuri (faptele numerice le adăugăm noi determinist). Exemplu bun: „living luminos cu balcon și bucătărie deschisă, gata de primit oaspeți”.`,
    `- „mesaj_continuare”: maximum ${ANDREI_CONTINUATION_MAX} de caractere, mesajul pe care îl trimiți proprietarului după ce răspunde la primul nostru mesaj. Psihologia preluării, în ordine: mulțumire scurtă, observația concretă despre apartamentul lui, controlul rămâne la el (prețul/chiria și detaliile aprobate de el, corecturi oricând), risc zero (0 lei la listare, fără exclusivitate, retragere oricând cu un mesaj), timp economisit (filtrăm noi cererile), apoi o singură întrebare ușoară cu două variante: „Publicăm varianta din previzualizare sau doriți o corectură înainte?”. Fără markdown, fără liste, fără linkuri, fără număr de telefon.`,
    "- O singură ofertă, indiferent de tipul anunțului: preluarea gratuită pe realtrust.ro, exact cu prețul (vânzare) sau chiria (închiriere) și detaliile din anunțul proprietarului. NU propune regim hotelier, administrare, vânzare asistată sau alt serviciu în acest mesaj; alternativa vine separat, după o zi-două de la preluare, doar dacă proprietarul întreabă el.",
    "- Obiecțiile previzibile se dezamorsează într-o frază, fără defensivă: cost („0 lei la listare”), exclusivitate („anunțul rămâne activ oriunde doriți”), control („publicăm doar varianta aprobată de dumneavoastră”), încredere („agenție imobiliară cu peste 25 de ani de activitate în Timișoara”), timp („filtrăm noi cererile, primiți doar clienții relevanți”). Dovada în etapa preluării e vechimea agenției, NU cazările administrate sau scorul Booking.",
    "- Interzis: clienți, cumpărători, chiriași sau investitori existenți care ar căuta exact acest apartament ori această zonă; presiune sau urgență („doar azi”, „ultima șansă”); ticul „Înțeleg perfect”; superlative („cel mai bun”, „nr. 1”); repetarea cuvântului „gratuit” de mai multe ori.",
    "- Cifrele permise sunt DOAR cele aprobate de mai jos. Randamentul se spune cel mult „până la 9,4% net”, niciodată mai mult și niciodată garantat. Nu promite ocupare, venit, cumpărători existenți sau termene. Fotografiile profesionale sunt 50/50, niciodată gratuite sau incluse.",
    "- Nu menționa că ai analizat pozele cu inteligență artificială și nu copia textul anunțului.",
    "",
    ...(knowledgeFragment ? [knowledgeFragment, ""] : []),
    "CIFRE ȘI TERMENI APROBAȚI (singurele permise):",
    ...assistantCompanyFactLines("ro").map((l) => `- ${l}`),
    "",
    "ANUNȚUL (date anonimizate):",
    listingFactsText(p),
    "",
    'Răspunde DOAR cu JSON: {"observatie": "...", "mesaj_continuare": "..."}',
  ].join("\n");
}

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Procentele aprobate: pachete, randament, ocupare, foto 50/50, comision vânzare. */
const APPROVED_PERCENTS = new Set([2, 4, 6.5, 9.4, 15, 18, 20, 25, 50, 65, 70, 75]);

/**
 * Garda textului generat. Întoarce motivul respingerii sau null dacă textul
 * poate fi trimis. Observația nu are voie cifre deloc; continuarea poate cita
 * doar procente aprobate și niciodată un randament peste 9,4%.
 */
export function andreiMessageGuard(observation: string, continuation: string): string | null {
  const obs = clean(observation, ANDREI_OBSERVATION_MAX + 1);
  const cont = clean(continuation, ANDREI_CONTINUATION_MAX + 1);
  if (!obs || obs.length > ANDREI_OBSERVATION_MAX) return "observation_length";
  if (!cont || cont.length > ANDREI_CONTINUATION_MAX) return "continuation_length";
  if (/\d/.test(obs)) return "observation_digits";
  const both = `${obs} ${cont}`;
  if (/https?:\/\/|www\.|@/.test(both)) return "contact_or_link";
  if (/\b07\d{8}\b|\b\+40\d{9}\b/.test(both.replace(/[\s.-]/g, ""))) return "phone";
  const t = norm(both);
  if (/garant/.test(t)) return "guarantee";
  // Clienți/cumpărători/investitori existenți pentru acest apartament: afirmație neverificată.
  if (/(clienti|cumparatori|chiriasi|investitori)\b[^.]{0,60}\b(cauta|interesati|verificati|calificati|potriviti)\b/.test(t)) return "existing_buyers_claim";
  if (/inteleg perfect/.test(t)) return "empathy_tic";
  // Etapa preluării: dovada e vechimea agenției, nu cazările/Booking (decizie Adrian).
  if (/\d+ cazari|booking/.test(t)) return "takeover_stage_proof";
  // Alternativa de regim hotelier nu intră în continuarea de preluare.
  if (/regim hotelier|administrare in regim/.test(t)) return "hotelier_too_early";
  if (/doar azi|ultima sansa|grabiti|nu ratati/.test(t)) return "pressure";
  if (/(fotografi\w*|poze\w*)(?:\s+\w+){0,3}\s+(gratuite|incluse|gratis|gratuita|inclusa)\b/.test(t)) return "free_photos";
  if (/direct5|asigurare de 3|3\.000\.000|3000000/.test(t)) return "removed_claim";
  // Orice procent din continuare trebuie să fie unul aprobat.
  for (const m of cont.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)) {
    const value = Number(m[1].replace(",", "."));
    if (!APPROVED_PERCENTS.has(value)) return `percent_${value}`;
  }
  // Randamentul, în orice formulare, cel mult 9,4%.
  for (const m of t.matchAll(/randament\w*[^.]{0,40}?(\d+(?:[.,]\d+)?)\s*%/g)) {
    if (Number(m[1].replace(",", ".")) > 9.4) return "yield_over_cap";
  }
  return null;
}

/** Parsează răspunsul modelului; null la JSON invalid sau gardă încălcată. */
export function parseAndreiListingMessage(raw: string): AndreiListingMessage | null {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  const observation = clean(parsed.observatie, ANDREI_OBSERVATION_MAX);
  const continuation = clean(parsed.mesaj_continuare, ANDREI_CONTINUATION_MAX);
  if (andreiMessageGuard(observation, continuation)) return null;
  return { observation, continuation, fromModel: true };
}

/** Rezerva deterministă, din faptele anunțului, când modelul nu răspunde sau e respins. */
export function fallbackAndreiListingMessage(p: ListingForAndreiMessage): AndreiListingMessage {
  const zone = ownerOutreachZone(p);
  const facts = [
    p.rooms ? `${p.rooms} ${Number(p.rooms) === 1 ? "cameră" : "camere"}` : null,
    plausibleSurfaceSqm(p.rooms, p.size) ? formatSurfaceSqm(plausibleSurfaceSqm(p.rooms, p.size)!) : null,
  ].filter(Boolean).join(", ");
  const observation = "apartament potrivit pentru prezentare pe realtrust.ro";
  const ref = `Apartamentul dumneavoastră${facts ? ` de ${facts}` : ""} din ${zone}`;
  // O singură ofertă, indiferent de tip: preluarea pe realtrust.ro, cu
  // controlul la proprietar, risc zero și timp economisit. Alternativa de
  // regim hotelier vine separat, după o zi-două de la preluare (Adrian).
  const priceWord = /vanzare|sale/i.test(String(p.category ?? "")) ? "prețul" : "chiria";
  const continuation =
    `Mulțumim pentru răspuns! ${ref} îl putem prelua gratuit pe realtrust.ro, exact cu ${priceWord} și detaliile ` +
    "aprobate de dumneavoastră: 0 lei la listare, fără exclusivitate, retragere oricând cu un mesaj aici, " +
    "iar noi filtrăm cererile ca să primiți doar clienții relevanți. " +
    "Publicăm varianta din previzualizare sau doriți o corectură înainte?";
  return { observation, continuation: clean(continuation, ANDREI_CONTINUATION_MAX), fromModel: false };
}

/**
 * Parametrul {{1}} al șablonului Meta aprobat, personalizat factual:
 * „Iosefin (2 camere, 55 mp; living luminos cu balcon)”. Fără rânduri noi,
 * cu plafon de lungime; fraza șablonului rămâne „apartamentul dumneavoastră
 * din {{1}}”.
 */
export function personalizedTemplateZone(p: ListingForAndreiMessage, observation?: string | null): string {
  const zone = ownerOutreachZone(p);
  const facts = [
    p.rooms ? `${p.rooms} ${Number(p.rooms) === 1 ? "cameră" : "camere"}` : null,
    plausibleSurfaceSqm(p.rooms, p.size) ? formatSurfaceSqm(plausibleSurfaceSqm(p.rooms, p.size)!) : null,
  ].filter(Boolean).join(", ");
  const obs = clean(observation, ANDREI_OBSERVATION_MAX).replace(/[.;]+$/, "");
  const detail = [facts, obs].filter(Boolean).join("; ");
  const param = detail ? `${zone} (${detail})` : zone;
  return param.slice(0, ANDREI_TEMPLATE_PARAM_MAX).trim();
}
