// Pure list parsers for the continuous collector (unit-tested from src/lib/portalParsers.test.ts).
export interface ParsedResult { url: string; title?: string; markdown?: string }
const TITLE_MAX = 500;
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const slugTitle = (href: string) => {
  const slug = href.split("/").pop()?.replace(/\.html$/, "").replace(/-\d{5,}$/, "") ?? "";
  return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
};

/** Keyword „… pagina N” (2–3) reads a deeper results page of the same Timișoara owner list. */
export function pageFromQuery(query: string): number {
  const n = Number(query.match(/\bpagina\s*([1-3])\b/i)?.[1] ?? 1);
  return n >= 1 && n <= 3 ? n : 1;
}

/** Card anchors carry the listing title in aria-label; only individual -<id>.html pages qualify. */
export function parseHomezzList(html: string, max: number, seen = new Set<string>()): ParsedResult[] {
  const out: ParsedResult[] = [];
  // Cards render client-side; the JSON-LD ItemList carries every listing (name + url).
  const ld = /"name":"((?:[^"\\]|\\.){8,300})","url":"(https?:\/\/(?:www\.)?homezz\.ro\/[a-z0-9-]+-\d{5,}\.html)"/gi;
  for (const m of html.matchAll(ld)) {
    if (out.length >= max) break;
    if (seen.has(m[2])) continue;
    const title = decode(m[1].replace(/\\"/g, '"')).trim().slice(0, TITLE_MAX);
    if (title.length > 8) { seen.add(m[2]); out.push({ url: m[2], title, markdown: title }); }
  }
  const re = /<a\b[^>]*href="(https?:\/\/(?:www\.)?homezz\.ro\/[a-z0-9-]+-\d{5,}\.html)"[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    const href = m[1];
    if (seen.has(href)) continue;
    const label = m[0].match(/aria-label="([^"]+)"/i)?.[1]
      || href.replace(/^.*homezz\.ro\//, '').replace(/-\d{5,}\.html$/, '').replace(/-/g, ' ');
    const title = decode(label).trim().slice(0, TITLE_MAX);
    if (title.length > 8) { seen.add(href); out.push({ url: href, title, markdown: title }); }
  }
  return out;
}

const ANUNTUL_NOT_TIMISOARA = /(bucuresti|drumul-taberei|sector-\d|militari|berceni|titan|dristor|pallady|lujerului|ilfov|cluj|iasi|constanta|brasov)/;
export function parseAnuntulList(html: string, max: number, seen = new Set<string>()): ParsedResult[] {
  const out: ParsedResult[] = [];
  const re = /<a\b[^>]*href="((?:https?:\/\/(?:www\.)?anuntul\.ro)?\/anunt-(?:vanzare|inchiriere)-[^"#?\s]+)[^"]*"[^>]*>([\s\S]{0,600}?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    const href = m[1].startsWith('http') ? m[1] : `https://www.anuntul.ro${m[1]}`;
    const slug = href.toLowerCase();
    if (seen.has(href) || ANUNTUL_NOT_TIMISOARA.test(slug)) continue;
    const title = decode(m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, TITLE_MAX);
    if (title.length > 8) { seen.add(href); out.push({ url: href, title, markdown: title }); }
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

