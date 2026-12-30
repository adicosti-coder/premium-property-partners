// Pure list parsers for the continuous collector (unit-tested from src/lib/portalParsers.test.ts).
import { decodeHtmlEntities } from "../_shared/prospectQuality.ts";
export type SellerVerdict = 'private' | 'agency' | 'unknown';
export interface PortalListStats { agencyRejected: number; privateKept: number; unknownKept: number }
export interface ParsedResult {
  url: string; title?: string; markdown?: string; description?: string;
  ownerList?: boolean; ownerReview?: boolean; sellerVerdict?: SellerVerdict;
}
const TITLE_MAX = 500;
// O singură definiție a decodării, cea din modulul de calitate: entitățile
// numerice/dublu-codate („&#238;”, „&amp;#238;”) nu mai ajung în titluri.
const decode = (s: string) => decodeHtmlEntities(s);
const slugTitle = (href: string) => {
  const slug = href.split("/").pop()?.replace(/\.html$/, "").replace(/-\d{5,}$/, "") ?? "";
  return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
};

/**
 * Suprafața din text, cu zecimala păstrată: „54,5 mp” și „54.5 mp” dau 54.5,
 * niciodată 545 (virgula pierdută la colectare, diagnostic 17 dec 2026:
 * candidatul Torontalului, 2 camere, înregistrat 545 mp în loc de 54,5).
 * Eticheta „Suprafață” câștigă în fața primei mențiuni generice (balconul
 * de 11 mp din descriere nu e suprafața apartamentului), iar prețul pe
 * metru pătrat („2 364 EUR/m2”) nu e niciodată suprafață.
 */
function surfaceValue(raw: string | undefined): number | null {
  if (!raw) return null;
  const v = Number(raw.replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * Doar suprafața etichetată, în formele reale de pe Publi24 (diagnostic
 * 21 dec 2026: proprietari cu scor 43–52 blocați de suprafața lipsă, deși
 * pagina o arată): specificația „Suprafata utila, 52, m2” (virgule ca
 * separatori), „Suprafață de aproximativ 115 m2” și „87 metri utili”.
 * Prețul pe metru pătrat („2 364 EUR/m2”) nu e niciodată suprafață.
 */
export function parseLabelledSurfaceSqm(text: string): number | null {
  const t = text || "";
  const labelled = t.match(
    /suprafa[țt][aă](?:\s+(?:util[aă]|total[aă]))?(?:\s+de)?(?:\s+aproximativ)?[:\s,]*?(?<![\d.,])(\d{1,3}(?:[.,]\d{1,2})?)(?!\d)\s*,?\s*(?:mp|m2|m²|metri(?:\s+(?:utili|p[aă]tra[țt]i))?)\b/i,
  )?.[1];
  // Faptele etichetate de pe pagina de detaliu imobiliare.ro pot veni fără
  // unitate („Suprafață utilă: 55 · Camere: 2”, diagnostic 25 dec 2026:
  // două închirieri active fără preț/suprafață deși detaliul le poartă).
  // Separatorul explicit (: , -) e obligatoriu, ca „suprafață mare,
  // 2 camere” să nu devină suprafață 2.
  const labelledNoUnit = t.match(
    /suprafa[țt][aă](?:\s+(?:util[aă]|total[aă]))?\s*[:,\-]\s*(?<![\d.,])(\d{1,3}(?:[.,]\d{1,2})?)(?!\d)(?!\s*(?:camere|etaj|ani|%))/i,
  )?.[1];
  const metriUtili = t.match(
    /(?<![\d.,/])(\d{1,3}(?:[.,]\d{1,2})?)(?!\d)\s*metri\s+(?:utili|p[aă]tra[țt]i)\b/i,
  )?.[1];
  return surfaceValue(labelled) ?? surfaceValue(labelledNoUnit) ?? surfaceValue(metriUtili);
}

/**
 * Numărul de camere, în formele reale de pe Publi24 (diagnostic 21 dec
 * 2026: cele 3 anunțuri active fără camere erau proprietari `privat` cu
 * scor 77–82, blocați doar de camere — cardul nu emitea deloc faptul
 * „N camere”, iar titlurile nu-l conțineau: „2 dormitoare + living open
 * space”, „Proprietar inchiriez apartament in centr”, „Apartament 70 mp
 * la vilă”). Ordinea: specificația etichetată („Numar camere, 3”),
 * mențiunea explicită („3 camere”), dormitoare + living (2 + 1 = 3),
 * segmentul de categorie din URL (`/apartamente-3-camere/`, verificat pe
 * 30 de zile: coincide cu camerele cunoscute în 324/329 de cazuri, cele
 * 5 diferențe având mențiune explicită contrară — de aceea e doar
 * rezervă), garsonieră = 1. „1,5 camere” nu e niciodată 5.
 */
export function parseRoomsCount(text: string, url = ""): number | null {
  const t = text || "";
  const sane = (raw?: string) => {
    const n = Number(raw);
    return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
  };
  const labelled = sane(t.match(/num[aă]r(?:ul)?\s+(?:de\s+)?camere[:\s,]*(\d{1,2})\b/i)?.[1]);
  if (labelled) return labelled;
  const explicit = sane(t.match(/(?<![\d.,])(\d{1,2})[-\s]?camere\b/i)?.[1]);
  if (explicit) return explicit;
  const bedrooms = sane(t.match(/(?<![\d.,])(\d{1,2})\s*dormitoare\b/i)?.[1]);
  if (bedrooms && /\bliving\b/i.test(t)) return bedrooms + 1;
  const fromUrl = sane(url.match(/\/apartamente-(\d{1,2})-camere\//i)?.[1]);
  if (fromUrl) return fromUrl;
  if (/garsonier/i.test(t) || /\/garsoniera\//i.test(url)) return 1;
  return null;
}

export function parseSurfaceSqm(text: string): number | null {
  const t = text || "";
  const labelled = parseLabelledSurfaceSqm(t);
  if (labelled) return labelled;
  // Generic „55 mp / 55 m² / 55 m2” din descriere (25 dec 2026: forma
  // „115 m2” fără etichetă în apropiere scăpa extractorului generic).
  // Prețul pe metru pătrat nu e suprafață: sărim orice potrivire precedată
  // de „/” sau de monedă („2 364 EUR/m2 | 55 m2” dă 55, nu 2 364).
  for (const m of t.matchAll(/(?<![\d.,/])(\d{1,3}(?:[.,]\d{1,2})?)(?!\d)\s*(?:mp|m²|m2)\b/gi)) {
    const before = t.slice(Math.max(0, (m.index ?? 0) - 16), m.index ?? 0);
    if (/(?:€|eur|euro|lei|ron)\s*\/\s*$/i.test(before) || /\/\s*$/.test(before)) continue;
    const v = surfaceValue(m[1]);
    if (v) return v;
  }
  return null;
}

/**
 * Prețul anunțului, cu faptul de pe card câștigător (diagnostic 21 dec
 * 2026, închirieri Publi24): extractorul lua primul „euro” din titlu +
 * descriere, înaintea faptului „Preț: …” emis de card — cazul live
 * „chirie 400eur” în descriere cu cardul la 350 EUR s-a salvat 400, iar
 * o garanție/utilități scrise înaintea chiriei ar fi devenit prețul.
 * Ordinea: faptul etichetat de pe card („Preț: 420 EUR”), forma de
 * chirie („420 euro pe lună”, „chirie 420/lună”, „1.800 lei/lună”),
 * apoi suma generică în euro/lei — niciodată EUR/m2 și niciodată suma
 * etichetată garanție. Pragurile >60/85 și excluderea agențiilor
 * neschimbate; conversia RON→EUR rămâne la apelant.
 */
/**
 * Doar prețul etichetat / forma de chirie, fără suma generică — pentru
 * pagina de detaliu, unde o sumă generică poate fi parcarea sau garanția
 * scrisă înaintea prețului real (25 dec 2026).
 */
export function parseLabelledListingPrice(text: string): { price: number; currency: string } | null {
  const t = text || "";
  const amount = (raw?: string): number | null => {
    if (!raw) return null;
    const n = Number(raw.replace(/\s/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(/,(?=\d{3}\b)/g, "").replace(",", "."));
    return Number.isFinite(n) && n >= 50 ? n : null;
  };
  const cur = (raw?: string) => (/lei|ron/i.test(raw || "") ? "RON" : "EUR");
  const NUM = String.raw`(\d{1,3}(?:[ .]\d{3})+|\d+(?:[.,]\d+)?)`;
  const CUR = String.raw`(€|eur\b|euro\b|lei\b|ron\b)`;
  // 1. Faptul etichetat emis de card/parser („Preț: 420 EUR · …”) bate
  //    orice sumă din descriere.
  const labelled = t.match(new RegExp(String.raw`preț:\s*${NUM}\s*${CUR}`, "i"))
    ?? t.match(new RegExp(String.raw`pre[țt]:\s*${NUM}\s*${CUR}`, "i"));
  if (labelled) {
    const v = amount(labelled[1]);
    if (v) return { price: v, currency: cur(labelled[2]) };
  }
  // 2. Forma de chirie, cu sau fără monedă scrisă.
  const rentAfter = t.match(new RegExp(String.raw`${NUM}\s*${CUR}?\s*(?:/|pe\s+)(?:luna|lună|lunar)(?![a-zăâîșț])`, "i"));
  if (rentAfter) {
    const v = amount(rentAfter[1]);
    if (v) return { price: v, currency: cur(rentAfter[2]) };
  }
  const rentBefore = t.match(new RegExp(String.raw`chiri[ae](?:\s+este|\s+de|:)?\s*${NUM}\s*${CUR}?`, "i"));
  if (rentBefore) {
    const v = amount(rentBefore[1]);
    if (v) return { price: v, currency: cur(rentBefore[2]) };
  }
  return null;
}

export function parseListingPrice(text: string): { price: number; currency: string } | null {
  const t = text || "";
  const labelled = parseLabelledListingPrice(t);
  if (labelled) return labelled;
  const amount = (raw?: string): number | null => {
    if (!raw) return null;
    const n = Number(raw.replace(/\s/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(/,(?=\d{3}\b)/g, "").replace(",", "."));
    return Number.isFinite(n) && n >= 50 ? n : null;
  };
  const cur = (raw?: string) => (/lei|ron/i.test(raw || "") ? "RON" : "EUR");
  const NUM = String.raw`(\d{1,3}(?:[ .]\d{3})+|\d+(?:[.,]\d+)?)`;
  const CUR = String.raw`(€|eur\b|euro\b|lei\b|ron\b)`;
  // 3. Suma generică, sărind EUR/m2 și garanția.
  for (const m of t.matchAll(new RegExp(String.raw`${NUM}\s*${CUR}`, "gi"))) {
    const after = t.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 24);
    const before = t.slice(Math.max(0, (m.index ?? 0) - 24), m.index ?? 0);
    if (/^\s*\/\s*m(?:2|²|p)\b/i.test(after)) continue;
    if (/garan[țt]i/i.test(after) || /garan[țt]i[ae]?\s*(?:de|:)?\s*$/i.test(before)) continue;
    const v = amount(m[1]);
    if (v) return { price: v, currency: cur(m[2]) };
  }
  for (const m of t.matchAll(new RegExp(String.raw`${CUR}\s*${NUM}`, "gi"))) {
    const v = amount(m[2]);
    if (v) return { price: v, currency: cur(m[1]) };
  }
  return null;
}


export interface ListingFieldValues {
  price?: number | string | null;
  size?: number | string | null;
  rooms?: number | string | null;
}

/**
 * Completarea câmpurilor goale la colectare/revizită (diagnostic
 * 25 dec 2026: 4 proprietari eligibili blocați doar de preț/suprafață/
 * camere — unul cu suprafața scrisă în descrierea deja salvată
 * „Suprafață de aproximativ 115 m2”, unul cu camerele doar în categoria
 * din URL, doi imobiliare.ro cu faptele doar pe pagina de detaliu).
 * Ordinea de încredere: faptele proaspete de pe card/detaliu, apoi
 * titlul/descrierea deja salvate, apoi categoria din URL (camere).
 * Suprafața etichetată bate mențiunea generică din orice sursă
 * (balconul/curtea nu sunt suprafața apartamentului), prețul RON se
 * convertește la EUR ca la ingestie, iar un câmp deja complet nu se
 * suprascrie niciodată — câmpurile întreținute de om rămân neatinse.
 */
export function completeListingFields(
  existing: ListingFieldValues,
  freshText: string,
  savedText: string,
  url = "",
): { price?: number; size?: number; rooms?: number } {
  const out: { price?: number; size?: number; rooms?: number } = {};
  const missing = (v: number | string | null | undefined) => v == null || v === "" || Number(v) <= 0;
  if (missing(existing.price)) {
    const parsed = parseListingPrice(freshText) ?? parseListingPrice(savedText);
    if (parsed) out.price = parsed.currency === "RON" ? Math.round(parsed.price * 0.2) : parsed.price;
  }
  if (missing(existing.size)) {
    const size = parseLabelledSurfaceSqm(freshText) ?? parseLabelledSurfaceSqm(savedText)
      ?? parseSurfaceSqm(freshText) ?? parseSurfaceSqm(savedText);
    if (size != null && size >= 10 && size <= 1000) out.size = size;
  }
  if (missing(existing.rooms)) {
    const rooms = parseRoomsCount(freshText) ?? parseRoomsCount(savedText) ?? parseRoomsCount("", url);
    if (rooms != null) out.rooms = rooms;
  }
  return out;
}

/**
 * Descrierea salvată păstrează faptele etichetate de la coada cardului
 * („Preț: … · Suprafață: … · N camere”), pe care trunchierea la primele
 * 300 de caractere le tăia (25 dec 2026: descrierea salvată se termina
 * „Preț: 420 EUR · Su”, deci completarea ulterioară nu mai vedea
 * suprafața). Capul rămâne descrierea, coada faptele.
 */
export function listingDescriptionSnippet(text: string, max = 300): string | null {
  const clean = (text || "").replace(/[#*\[\]()!]/g, "").trim();
  if (!clean) return null;
  if (clean.length <= max) return clean;
  const facts = clean.match(/(?:Pre[țt]:|Suprafa[țt][aă]:)[^\n]{0,120}/i)?.[0]?.trim();
  if (!facts || clean.slice(0, max).includes(facts)) return clean.slice(0, max);
  const head = clean.slice(0, Math.max(0, max - facts.length - 1)).trimEnd();
  return `${head}\n${facts}`;
}


/**
 * Verdictul vânzătorului din datele serializate ale portalului
 * (diagnostic 25 dec 2026: Storia/Homezz au adus 142 de anunțuri noi în
 * 7 zile, toate agenții — filtrul Storia `ownerTypeSingleSelect=PRIVATE`
 * e moale și întoarce agenții promovate, iar colectarea marca tot ce
 * venea drept listă de proprietari fără să verifice cardul; Homezz nu
 * are filtru în URL, dar anunțul poartă tipul vânzătorului).
 * Citim doar chei explicite de tip vânzător, niciodată titlul/descrierea:
 * un proprietar care scrie „fără agenții” nu devine agenție, iar o
 * agenție care scrie „direct proprietar” nu devine proprietar.
 * Necunoscut ≠ privat: rămâne `ownerReview` (de verificat), nu listă
 * de proprietari confirmată.
 */
const normSellerText = (v: unknown) => String(v ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const SELLER_TYPE_KEYS = /^(advert_?type|owner_?type|seller_?type|user_?type|account_?type|advertiser_?type|business_?type|tip_?vanzator|tip_?anuntator|tip_?utilizator)$/i;
function verdictFromSellerValue(value: unknown): SellerVerdict {
  if (typeof value === 'boolean') return 'unknown';
  const v = normSellerText(value).replace(/[^a-z]+/g, ' ').trim();
  if (!v) return 'unknown';
  if (/\b(private|privat|particular|persoana fizica|proprietar|owner|individual)\b/.test(v)) return 'private';
  if (/\b(agency|agentie|developer|dezvoltator|company|firma|business|professional|profesional|juridica)\b/.test(v)) return 'agency';
  return 'unknown';
}
export function sellerVerdictFromObject(node: unknown, depth = 0): SellerVerdict {
  if (!node || typeof node !== 'object' || depth > 4) return 'unknown';
  if (Array.isArray(node)) {
    let found: SellerVerdict = 'unknown';
    for (const item of node) {
      const v = sellerVerdictFromObject(item, depth + 1);
      if (v === 'agency') return 'agency';
      if (v === 'private') found = 'private';
    }
    return found;
  }
  const obj = node as Record<string, unknown>;
  const found: { verdict: SellerVerdict } = { verdict: 'unknown' };
  const merge = (v: SellerVerdict) => { if (v === 'agency') found.verdict = 'agency'; else if (v === 'private' && found.verdict !== 'agency') found.verdict = 'private'; };
  for (const [key, value] of Object.entries(obj)) {
    const k = key.replace(/[^a-z]/gi, '');
    if (SELLER_TYPE_KEYS.test(key) || SELLER_TYPE_KEYS.test(k)) merge(verdictFromSellerValue(value));
    else if (/^(isprivate|isowner|privateowner)$/i.test(k) && typeof value === 'boolean') merge(value ? 'private' : 'agency');
    else if (/^(isagency|isdeveloper|isbusiness|iscompany)$/i.test(k) && value === true) merge('agency');
    else if (/^(agency|developer|company)$/i.test(k) && value && typeof value === 'object'
      && Object.values(value as Record<string, unknown>).some((x) => x != null && x !== '')) merge('agency');
    else if (/^(seller|owner|advertiser|user|account)$/i.test(k) && value && typeof value === 'object') {
      const nested = value as Record<string, unknown>;
      merge(verdictFromSellerValue(nested.type ?? nested.kind ?? nested.label ?? nested.value));
      merge(sellerVerdictFromObject(value, depth + 1));
    }
    if (found.verdict === 'agency') return 'agency';
  }
  return found.verdict;
}
const verdictFlags = (verdict: SellerVerdict) => verdict === 'private'
  ? { ownerList: true, ownerReview: false, sellerVerdict: verdict }
  : { ownerList: false, ownerReview: true, sellerVerdict: verdict };
function tallyVerdict(stats: PortalListStats | undefined, verdict: SellerVerdict) {
  if (!stats) return;
  if (verdict === 'agency') stats.agencyRejected++;
  else if (verdict === 'private') stats.privateKept++;
  else stats.unknownKept++;
}

/** Keyword „… pagina N” (2–3) reads a deeper results page of the same Timișoara owner list. */
export function pageFromQuery(query: string): number {
  const n = Number(query.match(/\bpagina\s*([1-3])\b/i)?.[1] ?? 1);
  return n >= 1 && n <= 3 ? n : 1;
}


/**
 * Lista Storia verificată card cu card (25 dec 2026): filtrul
 * `ownerTypeSingleSelect=PRIVATE` e moale — agențiile promovate rămân
 * în pagină — deci verdictul vine din datele serializate ale paginii
 * (`advertType`/`isPrivate`, când există) și din eticheta vizibilă a
 * cardului („Agenție imobiliară” / „Proprietar”, după ancoră, înaintea
 * următorului card). Agenția câștigă în fața oricărui semnal privat;
 * necunoscutul rămâne de verificat, niciodată listă de proprietari.
 * Agențiile respinse nu consumă plafonul per căutare.
 */
export function parseStoriaList(html: string, max: number, seen = new Set<string>(), stats?: PortalListStats): ParsedResult[] {
  const verdicts = new Map<string, SellerVerdict>();
  const keyOf = (url: string) => url.replace(/^https?:\/\/(?:www\.)?storia\.(?:ro|net)/i, '').split(/[?#]/)[0].replace(/\/$/, '');
  const remember = (url: string, verdict: SellerVerdict) => {
    if (!url || verdict === 'unknown') return;
    const key = keyOf(url);
    if (verdicts.get(key) !== 'agency') verdicts.set(key, verdict);
  };
  // 1. Datele serializate (__NEXT_DATA__): obiectul anunțului poartă
  //    tipul vânzătorului lângă URL/slug.
  const next = html.match(/<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (next) {
    try {
      const visit = (node: unknown, depth: number) => {
        if (!node || typeof node !== 'object' || depth > 12) return;
        if (Array.isArray(node)) { node.forEach((x) => visit(x, depth + 1)); return; }
        const obj = node as Record<string, unknown>;
        const rawUrl = [obj.url, obj.href, obj.link, obj.slug].find((x) => typeof x === 'string' && /oferta|ID[A-Za-z0-9]+/.test(x)) as string | undefined;
        if (rawUrl) {
          const verdict = sellerVerdictFromObject(obj);
          const url = rawUrl.includes('/ro/oferta/') ? rawUrl : `/ro/oferta/${rawUrl.replace(/^\//, '')}`;
          remember(url, verdict);
        }
        Object.values(obj).forEach((x) => visit(x, depth + 1));
      };
      visit(JSON.parse(next), 0);
    } catch { /* etichetele vizibile rămân ruta de rezervă */ }
  }
  // 2. Eticheta vizibilă a cardului, în fereastra dintre ancora
  //    anunțului și ancora următorului anunț distinct.
  const anchors = [...html.matchAll(/<a[^>]+href="(\/ro\/oferta\/[^"#?]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
  const anchorTitles = new Map<string, string>();
  for (let i = 0; i < anchors.length; i++) {
    const href = `https://www.storia.ro${anchors[i][1]}`;
    const title = decode(anchors[i][2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, TITLE_MAX);
    if (title && !anchorTitles.has(keyOf(href))) anchorTitles.set(keyOf(href), title);
    let end = html.length;
    for (let j = i + 1; j < anchors.length; j++) {
      if (keyOf(anchors[j][1]) !== keyOf(href)) { end = anchors[j].index ?? html.length; break; }
    }
    const start = (anchors[i].index ?? 0) + anchors[i][0].length;
    const cardText = decode(html.slice(start, Math.min(end, start + 8000)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
    if (/agen[țt]ie\s+imobiliar/i.test(cardText)) remember(href, 'agency');
    else if (/(?:^|\s)Proprietar(?:\s|$)/.test(cardText)) remember(href, 'private');
  }

  const out: ParsedResult[] = [];
  const accept = (row: ParsedResult) => {
    if (out.length >= max || seen.has(row.url)) return;
    const verdict = verdicts.get(keyOf(row.url)) ?? 'unknown';
    seen.add(row.url);
    tallyVerdict(stats, verdict);
    if (verdict === 'agency') return;
    const sellerFact = verdict === 'private' ? 'Tip vânzător: Proprietar' : '';
    out.push({ ...row, ...verdictFlags(verdict), markdown: [row.markdown, sellerFact].filter(Boolean).join('\n') });
  };
  // Cardurile complete din JSON-LD AggregateOffer (titlu, descriere,
  // camere, suprafață, preț) — verdictul de mai sus decide păstrarea.
  for (const script of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    if (out.length >= max) break;
    try {
      const visit = (node: unknown) => {
        if (!node || out.length >= max) return;
        if (Array.isArray(node)) { node.forEach(visit); return; }
        if (typeof node !== 'object') return;
        const obj = node as Record<string, any>;
        if (obj['@type'] === 'Offer' && typeof obj.url === 'string' && obj.url.includes('/ro/oferta/')) {
          const offered = obj.itemOffered && typeof obj.itemOffered === 'object' ? obj.itemOffered : {};
          const rooms = offered.numberOfRooms ? `${offered.numberOfRooms} camere` : '';
          const size = offered.floorSize?.value ? `${offered.floorSize.value} mp` : '';
          const location = offered.address?.addressLocality || '';
          const price = obj.price ? `${obj.price} EUR` : '';
          const description = decode(String(offered.description || ''));
          accept({
            url: obj.url,
            title: decode(String(obj.name || '')),
            description,
            markdown: `${decode(String(obj.name || ''))} ${description} ${rooms} ${size} ${location} ${price}`.trim(),
          });
        }
        Object.values(obj).forEach(visit);
      };
      visit(JSON.parse(script[1]));
    } catch { /* JSON-LD parțial — continuăm cu ancorele */ }
  }
  for (const [key, title] of anchorTitles) {
    if (out.length >= max) break;
    accept({ url: `https://www.storia.ro${key}`, title, markdown: title });
  }
  return out;
}

/** Card anchors carry the listing title in aria-label; only individual -<id>.html pages qualify. */
export function parseHomezzList(html: string, max: number, seen = new Set<string>(), stats?: PortalListStats): ParsedResult[] {
  const out: ParsedResult[] = [];
  // Current Homezz ships complete current ads in Next data; JSON-LD can be stale.
  const next = html.match(/<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (next) {
    try {
      const ads = JSON.parse(next)?.props?.pageProps?.initialListings;
      if (Array.isArray(ads)) {
        for (const ad of ads) {
          if (out.length >= max) break;
          const href = typeof ad.url === 'string' ? new URL(ad.url, 'https://homezz.ro').href : '';
          if (!/^https:\/\/(?:www\.)?homezz\.ro\/[a-z0-9-]+-\d{5,}\.html$/i.test(href) || seen.has(href)) continue;
          const city = String(ad.city?.name ?? ad.location ?? '');
          if (city && !/timi[sș]oara/i.test(city)) continue; // No sponsored Recaș or Bucharest results.
          // Tipul vânzătorului din datele listei decide înainte de
          // hidratare/telefon/scor: agenția nu mai intră deloc, iar
          // necunoscutul rămâne de verificat, nu proprietar confirmat.
          const verdict = sellerVerdictFromObject(ad);
          if (verdict === 'agency') { seen.add(href); tallyVerdict(stats, verdict); continue; }
          tallyVerdict(stats, verdict);
          const title = typeof ad.title === 'string' ? decode(ad.title).trim().slice(0, TITLE_MAX) : slugTitle(href);
          const currency = /ron|lei/i.test(String(ad.currency)) ? 'RON' : 'EUR';
          const price = ad.price == null ? '' : `Preț: ${String(ad.price)} ${currency}`;
          const images = (Array.isArray(ad.images) ? ad.images : []).slice(0, 8)
            .filter((x: any) => typeof x.url === 'string' && /^https:\/\/homezz\.ro\/media\//.test(x.url))
            .map((x: any) => `![](${x.url})`);
          seen.add(href);
          const sellerFact = verdict === 'private' ? 'Tip vânzător: Persoană fizică' : '';
          out.push({ url: href, title, ...verdictFlags(verdict), markdown: [price, title, typeof ad.subtitle === 'string' ? decode(ad.subtitle) : ad.subtitle, sellerFact, `Locație: ${city}`, ...images].filter(Boolean).join('\n') });
        }
        return out; // Authoritative current list; never append stale JSON-LD siblings.
      }
    } catch { /* fall back to public anchors */ }
  }
  // Cards render client-side; the JSON-LD ItemList carries every listing (name + url).
  const ld = /"name":"((?:[^"\\]|\\.){8,300})","url":"(https?:\/\/(?:www\.)?homezz\.ro\/[a-z0-9-]+-\d{5,}\.html)"/gi;
  for (const m of html.matchAll(ld)) {
    if (out.length >= max) break;
    if (seen.has(m[2])) continue;
    const title = decode(m[1].replace(/\\"/g, '"')).trim().slice(0, TITLE_MAX);
    if (title.length > 8) { seen.add(m[2]); tallyVerdict(stats, 'unknown'); out.push({ url: m[2], title, markdown: title, ...verdictFlags('unknown') }); }
  }
  const re = /<a\b[^>]*href="(https?:\/\/(?:www\.)?homezz\.ro\/[a-z0-9-]+-\d{5,}\.html)"[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    const href = m[1];
    if (seen.has(href)) continue;
    const label = m[0].match(/aria-label="([^"]+)"/i)?.[1]
      || href.replace(/^.*homezz\.ro\//, '').replace(/-\d{5,}\.html$/, '').replace(/-/g, ' ');
    const title = decode(label).trim().slice(0, TITLE_MAX);
    if (title.length > 8) { seen.add(href); tallyVerdict(stats, 'unknown'); out.push({ url: href, title, markdown: title, ...verdictFlags('unknown') }); }
  }
  return out;
}

const ANUNTUL_NOT_TIMISOARA = /(bucuresti|drumul-taberei|sector-\d|militari|berceni|titan|dristor|pallady|lujerului|ilfov|cluj|iasi|constanta|brasov)/;
export function parseAnuntulList(html: string, max: number, seen = new Set<string>()): ParsedResult[] {
  const out: ParsedResult[] = [];
  const re = /<a\b[^>]*href="((?:https?:\/\/(?:www\.)?anuntul\.ro)?\/anunt-(?:vanzare|inchiriere)-[^"#?\s]+)[^"]*"[^>]*>([\s\S]{0,600}?)<\/a>/gi;
  const matches = [...html.matchAll(re)];
  for (let i = 0; i < matches.length && out.length < max; i++) {
    const m = matches[i];
    const href = m[1].startsWith('http') ? m[1] : `https://www.anuntul.ro${m[1]}`;
    const slug = href.toLowerCase();
    if (seen.has(href) || ANUNTUL_NOT_TIMISOARA.test(slug)) continue;
    const title = decode(m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, TITLE_MAX);
    if (title.length <= 8) continue;
    // Diagnostic 16 dec 2026: price/photo/surface sit OUTSIDE the title
    // anchor in the card, so markdown=title saved 22/26 without price and
    // 25/26 without photos. Read the card window bounded by the neighbouring
    // listing anchors and carry the facts into markdown at ingest.
    const start = Math.max(i > 0 ? (matches[i - 1].index ?? 0) + matches[i - 1][0].length : 0, (m.index ?? 0) - 2500);
    const end = Math.min(i + 1 < matches.length ? (matches[i + 1].index ?? html.length) : html.length, (m.index ?? 0) + m[0].length + 2500);
    const card = html.slice(start, end);
    const toText = (x: string) => decode(x.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
    const anchorAt = (m.index ?? 0) - start;
    const beforeText = toText(card.slice(0, anchorAt));
    const afterText = toText(card.slice(anchorAt + m[0].length));
    const cardText = `${beforeText} ${title} ${afterText}`;
    // Nearest fact to the anchor wins, so the previous card's specs (which
    // sit between the two anchors) never bleed into this listing.
    const priceRe = /(\d[\d.]{2,})\s*(€|EUR\b|lei\b|RON\b)/gi;
    // matchAll on both sides: String.match with /g returns full-match strings,
    // not capture groups, so a price only after the anchor made price[1]
    // undefined and crashed the whole list on .trim() (17 dec 2026, both
    // evening runs, 0 cards). The live card puts the price after the anchor.
    const price = [...beforeText.matchAll(priceRe)].pop() ?? [...afterText.matchAll(priceRe)][0];
    const surface = parseSurfaceSqm(afterText) ?? parseSurfaceSqm(beforeText);
    const rooms = cardText.match(/(\d+)\s*camere/i);
    const img = card.match(/https?:\/\/stor\d*\.anuntul\.ro\/[^"'\s]+\.(?:jpe?g|png|webp)/i)?.[0]
      || card.match(/<img[^>]+(?:data-src|src)="(https?:\/\/[^"]+\.(?:jpe?g|png|webp)[^"]*)"/i)?.[1];
    const facts = [
      price && `Preț: ${price[1].trim()} ${price[2]}`,
      surface && `Suprafață: ${surface} mp`,
      rooms && `${rooms[1]} camere`,
    ].filter(Boolean).join(' · ');
    seen.add(href);
    out.push({ url: href, title, markdown: [title, facts, img ? `![](${img})` : ''].filter(Boolean).join('\n') });
  }
  return out;
}

/** Publi24 list cards (`div.article-item`), parsed at ingest with facts. */
export function parsePubli24Cards(html: string): ParsedResult[] {
  const out: ParsedResult[] = [];
  const strip = (x?: string) => decode((x || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  for (const block of html.split(/<div class="article-item[\s"]/).slice(1)) {
    const href = block.match(/href="(https?:\/\/(?:www\.)?publi24\.ro\/anunturi\/[^"#?]+\/anunt\/[^"#?]+\.html)"/i)?.[1];
    if (!href) continue;
    const title = strip(block.match(/<h2[^>]*class="article-title"[^>]*>([\s\S]*?)<\/h2>/i)?.[1])
      || strip(block.match(/<img[^>]+alt="([^"]+)"/i)?.[1]);
    if (!title) continue;
    const price = strip(block.match(/<span class="article-price">([\s\S]*?)<\/span>/i)?.[1]);
    const short = strip(block.match(/<p class="article-description[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1]);
    // Diagnostic 16 dec 2026: short-info reads "1 625 EUR/m2 | 120 m2"; the
    // old code rewrote only the first "m2" (the per-m² one), so the surface
    // extractor never saw "120 mp" and 104/292 saved without surface.
    const shortInfo = strip(block.match(/<p class="article-short-info[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1]);
    const surface = shortInfo.match(/(?:^|\|)\s*(\d+(?:[.,]\d+)?)\s*m(?:2|²|p)\b/i)?.[1]
      || shortInfo.match(/(\d+(?:[.,]\d+)?)\s*mp\b/i)?.[1]
      // Fără short-info, suprafața etichetată din titlu/descrierea scurtă
      // („suprafata utila de 51 mp”, „87 metri utili”) — niciodată o
      // mențiune generică de curte/terasă (21 dec 2026).
      || parseLabelledSurfaceSqm(`${title} ${short}`)?.toString();
    const location = strip(block.match(/<p class="article-location"[^>]*>([\s\S]*?)<\/p>/i)?.[1]);
    const img = block.match(/<img[^>]+(?:data-src|src)="(https:\/\/s3\.publi24\.ro\/[^"]+)"/i)?.[1];
    // Camerele lipsă (21 dec 2026): cardul nu emitea faptul „N camere”,
    // deci titlul fără mențiune explicită salva rooms gol deși categoria
    // din URL îl poartă. Vezi parseRoomsCount pentru ordine.
    const rooms = parseRoomsCount(`${title} ${short} ${shortInfo}`, href);
    const facts = [
      price && `Preț: ${price}`,
      surface && `Suprafață: ${surface.replace(",", ".")} mp`,
      rooms && `${rooms} camere`,
      location && `Localitate: ${location}`,
    ].filter(Boolean).join(' · ');
    out.push({
      url: href,
      title: title.slice(0, TITLE_MAX),
      markdown: [title, short, facts, img ? `![](${img})` : ''].filter(Boolean).join('\n'),
    });
  }
  return out;
}

/**
 * Galeria întreagă de pe pagina de detaliu Publi24 (30 dec 2026, cazul
 * Sorlea: cardul poartă doar coperta, pagina avea 4 poze, anunțul
 * publicat a rămas cu 1). Aceeași poză apare în variante top/extralarge
 * și în og:image — deduplicăm pe numele fișierului, păstrăm ordinea.
 */
export function extractPubli24GalleryImages(html: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of html.matchAll(/https:\/\/s3\.publi24\.ro\/[^\s"'<>]+\.(?:jpe?g|png|webp)/gi)) {
    const url = m[0];
    const key = (url.split('/').pop() || url).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(url);
    if (out.length >= 8) break;
  }
  return out;
}

/** Fallback when the serialized JSON layout changes: individual /oferta/<slug> links (plain, absolute or JSON-escaped). */
export function parseImobiliareOfferLinks(html: string, max: number): ParsedResult[] {
  const out: ParsedResult[] = [];
  const seen = new Set<string>();
  const re = /(?:https?:\\?\/\\?\/(?:www\.)?imobiliare\.ro)?\\?\/oferta\\?\/([a-z0-9][a-z0-9-]{8,}[a-z0-9])(?=["'?#\\\s])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    const href = `https://www.imobiliare.ro/oferta/${m[1].toLowerCase()}`;
    if (seen.has(href)) continue;
    seen.add(href);
    const title = slugTitle(href) || m[1].replace(/-/g, ' ');
    out.push({ url: href, title, markdown: title });
  }
  return out;
}


/** Resolve a query source before networking, including legacy General/empty labels with site: operators. */
export function querySource(label: string, query: string): string {
  const site = query.match(/\bsite:\s*(?:https?:\/\/)?(?:www\.)?([a-z0-9.-]+)/i)?.[1];
  const text = (site || label).toLowerCase().trim();
  const pairs = [
    ['bursaimobiliara', 'BursaImobiliara.ro'], ['anunturi-imobiliare', 'Anunturi-Imobiliare.ro'],
    ['facebook', 'Facebook Marketplace'], ['olx', 'OLX'], ['storia', 'Storia.ro'],
    ['homezz', 'Homezz.ro'], ['anuntul', 'Anuntul.ro'], ['imobiliare', 'imobiliare.ro'], ['publi24', 'Publi24'],
  ];
  return pairs.find(([part]) => text.includes(part))?.[1] || label;
}
export function sourceAllowed(label: string, query: string, disabled: string[]): boolean {
  return !disabled.includes(querySource(label, query));
}

/**
 * imobiliare.ro serialized list cards: {"id":…,"url":"/oferta/…", …}.
 * Extract price/surface/rooms/image from the card block itself so listings
 * arrive complete without a detail-page request per card. Agency/developer
 * cards are dropped here (owners-only rule, also enforced downstream).
 */
export function parseImobiliareList(html: string, max: number): ParsedResult[] {
  const out: ParsedResult[] = [];
  const seen = new Set<string>();
  const droppedAgency = new Set<string>();
  // Serialized cards may arrive JSON-escaped (\"id\":…,\"url\":\"\/oferta\/…\")
  // inside a script payload; unescape once so one set of patterns covers both.
  // Diagnostic 15 dec 2026: new listings arrived with title only (description
  // = slug title, no price/surface/photos), i.e. the strict
  // {"id":…,"url":"/oferta/…"} shape did not match the live payload and the
  // link-only fallback ran. Split on card starts instead and find the
  // /oferta/ URL anywhere inside the block, whatever the key order.
  const text = html.replace(/\\"/g, '"').replace(/\\\//g, '/');
  const re = /\{"id":\s*"?\d+"?([\s\S]{0,12000}?)(?=\{"id":\s*"?\d+"?|$)/gi;
  let m: RegExpExecArray | null;
  const str = (block: string, keys: string[]) => {
    for (const key of keys) {
      const v = block.match(new RegExp(`"${key}":"([^"]*)"`, 'i'))?.[1];
      if (v) return decode(v);
    }
    return '';
  };
  const num = (block: string, keys: string[]) => {
    for (const key of keys) {
      // Flat ("price":95000) or nested ("price":{"amount":95000}).
      const v = block.match(new RegExp(`"${key}":\s*(?:\{[^}]{0,120}?"(?:amount|value)":\s*)?"?([0-9][0-9.,]*)"?`, 'i'))?.[1];
      if (v) return v.replace(/[.,]+$/, '');
    }
    return '';
  };
  while ((m = re.exec(text)) && out.length < max) {
    const block = m[1];
    const path = block.match(/"url":\s*"(?:https?:\/\/(?:www\.)?imobiliare\.ro)?(\/oferta\/[^"?#]+)"/i)?.[1]
      || block.match(/(\/oferta\/[a-z0-9][a-z0-9-]{8,}[a-z0-9])/i)?.[1];
    if (!path) continue;
    const href = `https://www.imobiliare.ro${path.toLowerCase()}`;
    if (seen.has(href)) continue;
    const sellerType = str(block, ['sellerType', 'seller_type', 'ownerType']).toLowerCase();
    if (sellerType === 'agency' || sellerType === 'developer') { droppedAgency.add(href); continue; }
    seen.add(href);
    const title = str(block, ['title']) || slugTitle(href);
    const description = str(block, ['descriptionPreview', 'description']);
    // Faptele etichetate din descrierea cardului completează cheile JSON
    // lipsă (25 dec 2026): prețul doar etichetat/chirie (niciodată suma
    // generică, care poate fi parcarea), suprafața etichetată întâi.
    const descPrice = parseLabelledListingPrice(`${title}\n${description}`);
    const price = num(block, ['price', 'pret', 'priceValue', 'amount'])
      || (descPrice ? String(descPrice.price) : '');
    const currency = /ron|lei/i.test(str(block, ['currency', 'moneda']))
      || (!num(block, ['price', 'pret', 'priceValue', 'amount']) && descPrice?.currency === 'RON') ? 'RON' : 'EUR';
    const surface = num(block, ['surface', 'suprafata', 'area', 'usableArea', 'surfaceArea'])
      || (parseSurfaceSqm(`${title}\n${description}`)?.toString() ?? '');
    const rooms = num(block, ['rooms', 'camere', 'roomCount', 'numberOfRooms'])
      || (parseRoomsCount(`${title}\n${description}`, href)?.toString() ?? '');
    const location = str(block, ['location', 'zona', 'zone', 'address']);
    const image = block.match(/https?:\/\/[^"'\s]+\.(?:jpe?g|png|webp)(?:\?[^"'\s]*)?/i)?.[0];
    const facts = [
      price && `Preț: ${price} ${currency}`,
      surface && `Suprafață: ${surface} mp`,
      rooms && `${rooms} camere`,
      location && `Locație: ${location}`,
    ].filter(Boolean).join(' · ');
    const markdown = [title, description, facts, image ? `![](${image})` : '']
      .filter(Boolean).join('\n');
    out.push({ url: href, title: title.slice(0, TITLE_MAX), markdown });
  }
  // Diagnostic 21 dec 2026: the 12 imobiliare.ro listings whose phones were
  // recovered that day were ALL without price and 11 without surface, 7
  // owners over the contact threshold blocked by incompleteness alone.
  // The proxy returns Firecrawl 'html' (scripts stripped), so the
  // serialized card JSON the loop above reads carries only url/image —
  // slug title, no price/surface/rooms keys — while the visible HTML card
  // shows title, price and zone as text. Read the card window bounded by
  // the neighbouring distinct /oferta/ anchors (the Anuntul.ro repair
  // shape) and merge its facts into the JSON row; HTML-only cards are
  // appended. Agency/developer cards dropped above are never re-added.
  const stripTags = (x: string) => decode(x.replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const anchorRe = /<a\b[^>]*href=["']((?:https?:\/\/(?:www\.)?imobiliare\.ro)?\/oferta\/[a-z0-9][a-z0-9-]{8,}[a-z0-9])[^"']*["'][^>]*>/gi;
  const firstAt = new Map<string, number>();
  for (const a of html.matchAll(anchorRe)) {
    const href = `https://www.imobiliare.ro${a[1].replace(/^https?:\/\/(?:www\.)?imobiliare\.ro/i, '').toLowerCase()}`;
    if (!firstAt.has(href)) firstAt.set(href, a.index ?? 0);
  }
  const ordered = [...firstAt.entries()].sort((x, y) => x[1] - y[1]);
  const byUrl = new Map(out.map((r) => [r.url, r]));
  for (let i = 0; i < ordered.length; i++) {
    const [href, start] = ordered[i];
    if (droppedAgency.has(href)) continue;
    const end = i + 1 < ordered.length ? ordered[i + 1][1] : Math.min(html.length, start + 20000);
    const card = html.slice(start, Math.min(end, start + 20000));
    const cardText = stripTags(card);
    if (cardText.length < 20) continue;
    const heading = stripTags(card.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i)?.[1] ?? '');
    const alt = decode(card.match(/<img[^>]+alt=["']([^"']{8,300})["']/i)?.[1] ?? '').trim();
    const title = heading || alt;
    // Card price is the standalone amount after the title; description
    // snippets can carry other sums (parking, per-m²) before it.
    const priceRe = /(\d[\d.\s]{2,})\s*(€|EUR\b|lei\b|RON\b)/gi;
    const prices = [...cardText.matchAll(priceRe)]
      .filter((x) => !/^\s*\/\s*m/i.test(cardText.slice((x.index ?? 0) + x[0].length)));
    const afterTitle = title ? prices.filter((x) => (x.index ?? 0) > cardText.indexOf(title)) : [];
    const price = (afterTitle[0] ?? prices[prices.length - 1]) ?? null;
    const surface = parseSurfaceSqm(cardText);
    const rooms = cardText.match(/(\d+)\s*camere/i)?.[1] ?? href.match(/(\d+)-camere/)?.[1] ?? '';
    const image = card.match(/https?:\/\/[^"'\s]+\.(?:jpe?g|png|webp)(?:\?[^"'\s]*)?/i)?.[0];
    const facts = [
      price && `Preț: ${price[1].trim()} ${price[2]}`,
      surface && `Suprafață: ${surface} mp`,
      rooms && `${rooms} camere`,
    ].filter(Boolean).join(' · ');
    if (!facts && !title) continue;
    const existing = byUrl.get(href);
    if (existing) {
      if (title && existing.title === slugTitle(href)) existing.title = title.slice(0, TITLE_MAX);
      const md = existing.markdown ?? '';
      const missing = [
        price && !/Preț:/.test(md) && `Preț: ${price[1].trim()} ${price[2]}`,
        surface && !/Suprafață:/.test(md) && `Suprafață: ${surface} mp`,
        rooms && !/\d+\s*camere/i.test(md) && `${rooms} camere`,
      ].filter(Boolean).join(' · ');
      if (missing) existing.markdown = [md, missing].filter(Boolean).join('\n');
    } else if (out.length < max) {
      const row = {
        url: href,
        title: (title || slugTitle(href)).slice(0, TITLE_MAX),
        markdown: [title || slugTitle(href), facts, image ? `![](${image})` : ''].filter(Boolean).join('\n'),
      };
      out.push(row);
      byUrl.set(href, row);
    }
  }
  return out.slice(0, max);
}

/**
 * Detail-page facts from the serialized JSON payload (JSON-LD / Next data).
 * Diagnostic 16 dec 2026: hydration stripped every <script> before
 * extracting, so price/surface/phone/photos — which live in the serialized
 * payload on imobiliare.ro — never reached the extractor and new listings
 * were saved title-only. Read the payload fields directly instead.
 */
export interface DetailFacts {
  price: number | null;
  currency: string;
  size: number | null;
  rooms: number | null;
  phone: string | null;
  images: string[];
}
export function parseDetailFacts(html: string): DetailFacts {
  const text = html.replace(/\\"/g, '"').replace(/\\\//g, '/');
  const num = (keys: string[]): number | null => {
    for (const key of keys) {
      const v = text.match(new RegExp(`"${key}":\\s*(?:\\{[^}]{0,120}?"(?:amount|value)":\\s*)?"?([0-9][0-9.,]*)"?`, 'i'))?.[1];
      if (v) {
        const n = Number(v.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
        if (Number.isFinite(n) && n > 0) return n;
      }
    }
    return null;
  };
  const currency = /"currency":\s*"(RON|LEI)"/i.test(text) ? 'RON' : 'EUR';
  const phoneRaw = text.match(/"(?:phone|telefon|phoneNumber|contactPhone)":\s*"(\+?[\d\s.-]{9,16})"/i)?.[1] ?? '';
  const digits = phoneRaw.replace(/\D/g, '');
  const phone = /^07\d{8}$/.test(digits) ? digits
    : /^407\d{8}$/.test(digits) ? `0${digits.slice(2)}` : null;
  const images = [...new Set(
    [...text.matchAll(/https?:\/\/[^"'\s\\]+\.(?:jpe?g|png|webp)(?:\?[^"'\s\\]*)?/gi)].map((x) => x[0]),
  )].slice(0, 8);
  // Visible-text fallback (21 dec 2026): Firecrawl 'html' strips the
  // serialized payload, so the JSON keys above are absent on live detail
  // pages and hydrated listings still saved without price/surface. The
  // <title> carries the exact price ("… preț 108.860 € | Imobiliare.ro")
  // and the description the surface ("suprafata utila de 40.4mp").
  const visible = decode(html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ');
  const titleText = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
  const amount = (raw?: string) => {
    if (!raw) return null;
    const n = Number(raw.replace(/\s/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
    return Number.isFinite(n) && n >= 100 ? n : null;
  };
  const labelledVisiblePrice = parseLabelledListingPrice(visible);
  const visiblePrice = amount(titleText.match(/pre[țt]\s*(\d[\d.\s]*)\s*(?:€|eur|euro)/i)?.[1])
    ?? amount(visible.match(/pre[țt][^\d]{0,12}(\d[\d.\s]{2,})\s*(?:€|eur\b|euro\b)/i)?.[1])
    // Faptul etichetat / forma de chirie din tabelul de detalii
    // („Preț: 450 €/lună”), niciodată suma generică de pe pagină.
    ?? labelledVisiblePrice?.price
    ?? null;
  const visibleRooms = parseRoomsCount(visible);
  return {
    price: num(['price', 'pret', 'priceValue']) ?? visiblePrice,
    currency: num(['price', 'pret', 'priceValue']) ? currency : (labelledVisiblePrice?.currency ?? currency),
    size: num(['surface', 'suprafata', 'usableArea', 'surfaceArea', 'floorSize'])
      ?? parseSurfaceSqm(visible),
    rooms: num(['rooms', 'camere', 'roomCount', 'numberOfRooms']) ?? visibleRooms,
    phone,
    images,
  };
}

/**
 * Zona din titlu/locație/descriere/URL, la colectare (diagnostic 21 dec
 * 2026: proprietari activi cu zona null deși anunțul o poartă — „zona
 * Medicinei" cu locația „Medicinei", „Calea Urseni", „Tmisoara , Modern",
 * „Complexul Studentesc" și „zona AEM" doar în descriere). Formele reale
 * lipsesc din cuvintele-cheie, iar o revedere a unui anunț cunoscut nu
 * completa zona niciodată. Strada exactă nu devine zonă: doar cartiere,
 * artere-zonă (Calea X) și repere de zonă; „centrala proprie" (încălzire)
 * nu e Centru, iar ISHO rămâne detectat intern, blocat ca țintă în pasul 1.
 */
const ZONE_KEYWORDS: Record<string, string[]> = {
  'Lipovei-Aradului': ['zona lipovei aradului', 'lipovei aradului'],
  'Complex Studențesc': ['complex studentesc', 'complexul studentesc', 'studențesc', 'studentesc', 'studenti', 'facultatea de drept'],
  'Medicina': ['zona medicinei', 'medicinei', 'zona medicina', 'umf', 'zona umf'],
  'Centru': ['centru', 'zona centrala', 'pozitie centrala', 'locatie centrala', 'central', 'cetate', 'piata victoriei', 'piata unirii', 'opera', 'lloyd'],
  'Iosefin': ['iosefin', 'josefin'],
  'Fabric': ['fabric'],
  'Elisabetin': ['elisabetin'],
  'Circumvalațiunii': ['circumvalatiunii', 'circumvalațiunii'],
  'Take Ionescu': ['take ionescu', 'take-ionescu'],
  'Iulius Town': ['iulius', 'openville'],
  'Dâmbovița': ['dambovita', 'dâmbovița', 'dambovitei'],
  'Lipovei': ['lipovei'],
  'Soarelui': ['soarelui'],
  'Torontalului': ['torontalului'],
  'Aradului': ['aradului', 'calea aradului'],
  'Șagului': ['sagului', 'șagului', 'calea sagului'],
  'Girocului': ['girocului', 'calea girocului'],
  'Buziașului': ['buziasului', 'buziașului', 'calea buziasului'],
  'Martirilor': ['calea martirilor', 'martirilor'],
  'Lugojului': ['lugojului', 'calea lugojului'],
  'Urseni': ['calea urseni', 'urseni'],
  'Modern': ['cartierul modern', 'cartier modern', 'zona modern', ', modern'],
  'Dacia': ['cartierul dacia', 'cartier dacia', 'zona dacia'],
  'AEM': ['zona aem', 'aem'],
  'Mehala': ['mehala'],
  'Ronaț': ['ronat', 'ronaț'],
  'Bucovina': ['bucovina', 'bucovinei'],
  'Blașcovici': ['blascovici', 'blașcovici'],
  'Freidorf': ['freidorf'],
  'Plopi': ['plopi'],
  'Olimpia-Stadion': ['olimpia', 'stadion'],
  'Braytim': ['braytim'],
  'Steaua': ['steaua'],
  'Kuncz': ['kuncz'],
  'Gheorghe Lazăr': ['gheorghe lazar', 'gheorghe lazăr'],
  'Tipografilor': ['tipografilor'],
  'ISHO': ['isho'],
  'Giroc': ['giroc'],
  'Chișoda': ['chisoda', 'chișoda'],
  'Dumbrăvița': ['dumbravita', 'dumbrăvița'],
  'Ghiroda': ['ghiroda'],
  'Moșnița': ['mosnita', 'moșnița'],
  'Săcălaz': ['sacalaz', 'săcălaz'],
  'Remetea Mare': ['remetea'],
  'Sânmihaiu Român': ['sanmihaiu', 'sânmihaiu'],
};

const foldZoneText = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function detectZone(text: string): string | null {
  const lower = foldZoneText(text || '');
  for (const [zone, keywords] of Object.entries(ZONE_KEYWORDS)) {
    for (const kw of keywords) {
      const folded = foldZoneText(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Cuvânt întreg cu sufixe de articulare/genitiv (fabricii, centrului,
      // dambovitei), niciodată continuare liberă: „centrala proprie" nu e
      // Centru și „aem" nu se potrivește în interiorul altui cuvânt.
      const re = new RegExp(`(^|[^a-z0-9])${folded}(ului|ul|ei|ii|lor|i)?([^a-z0-9]|$)`);
      if (re.test(lower)) return zone;
    }
  }
  return null;
}
