// Ofertele preluate vin cu limbaj de vânzător privat („Proprietar…",
// „Persoană fizică", „fără comision", „fără agenție"). Pe RealTrust oferta
// e prezentată de agenție, deci aceste formulări nu au ce căuta public:
// nici în titlu, nici în descriere, alt text sau SEO. Datele proprietarului
// nu se schimbă — se curăță doar textul public, la afișare. La colectare
// aceeași curățare e în cleanTitle (supabase/functions/_shared/prospectQuality.ts).

const PROPRIETAR = String.raw`proprietar(?:i|ul|ului|a|ei|ele)?`;
const COMISION = String.raw`comision(?:ul|ului|e|a)?`;
const AGENTIE = String.raw`agen[tțţ]i(?:e|a|ei|i|ile|ilor)`;

const PHRASE_PATTERNS: Array<[RegExp, string]> = [
  // Paranteze care conțin doar limbaj de vânzător: „(proprietar, fără comision)"
  [new RegExp(String.raw`\(\s*[^)]*(?:${PROPRIETAR}|persoan[aă]\s+fizic[aă]|f[aă]r[aă]\s+${COMISION})[^)]*\)`, "gi"), " "],
  // „proprietar vând / închiriez" → verbul rămâne
  [new RegExp(String.raw`\b${PROPRIETAR}\s+(v[aâ]nd|vinde|închiriez|inchiriez|închiriaz[aă]|inchiriaza)\b`, "gi"), "$1"],
  // „direct de proprietar", „de la proprietar", „sunt proprietar"
  [new RegExp(String.raw`\b(?:direct\s+)?(?:de\s+la|de|c[aă]tre|sunt|suntem|este)\s+${PROPRIETAR}\b`, "gi"), " "],
  [/\bpersoan[aă]\s+fizic[aă](?![a-zăâîșț])/gi, " "],
  [/\bpers\.?\s+fizic[aă](?![a-zăâîșț])/gi, " "],
  [new RegExp(String.raw`\bf[aă]r[aă]\s+(?:niciun\s+|nici\s+un\s+)?${COMISION}\b`, "gi"), " "],
  // „Comision proprietar: 0%", „Comision: 0%", „comision de 0%" — echivalent „fără comision"
  [new RegExp(String.raw`\b${COMISION}(?:\s+(?:${PROPRIETAR}|chiria[sș]|v[aâ]nz[aă]tor|cump[aă]r[aă]tor))?\s*[:\-–—]?\s*(?:de\s*)?0\s*%`, "gi"), " "],
  [new RegExp(String.raw`\b0\s*%\s*${COMISION}(?:\s+${PROPRIETAR})?\b`, "gi"), " "],
  [new RegExp(String.raw`\bnu\s+(?:percep|percepem|se\s+percepe)\s+${COMISION}\b`, "gi"), " "],
  [new RegExp(String.raw`\bf[aă]r[aă]\s+${AGENTIE}\b`, "gi"), " "],
  [new RegExp(String.raw`\bnu\s+(?:sunt|suntem)\s+${AGENTIE}\b`, "gi"), " "],
  [new RegExp(String.raw`\bnu\s+colabor[aă]m\s+cu\s+${AGENTIE}\b`, "gi"), " "],
  // Cuvântul rămas singur, oriunde în text
  [new RegExp(String.raw`\b${PROPRIETAR}\b`, "gi"), " "],
];

function cleanupPunctuation(text: string): string {
  return text
    .replace(/\(\s*\)/g, " ")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/([.!?])\s*\.+/g, "$1")
    .replace(/([.!?])\s*,\s*/g, "$1 ")
    .replace(/(^|\n)\s*[,;:\-–—|·]\s*/g, "$1")
    .replace(/\s*[,;:\-–—|·]\s*($|\n)/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/(^|\n)[ \t]*[.!?]+[ \t]*/g, "$1")
    .replace(/ \n/g, "\n")
    .trim();
}

const capitalizeFirst = (text: string) =>
  text ? text.charAt(0).toUpperCase() + text.slice(1) : text;

/** Curăță limbajul de vânzător privat dintr-un text public (titlu/descriere/alt). */
export function cleanPublicListingText(raw: string | null | undefined): string {
  let text = String(raw ?? "");
  for (const [pattern, replacement] of PHRASE_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  text = cleanupPunctuation(text);
  // Început de rând rămas cu literă mică după scoaterea frazei
  text = text.replace(/(\n\s*)([a-zăâîșț])/g, (_m, prefix, ch) => prefix + ch.toUpperCase());
  return capitalizeFirst(text);
}

/** Titlu public curat; dacă rămâne gol, întoarce titlul original curățat de spații. */
export function cleanPublicListingTitle(raw: string | null | undefined): string {
  const cleaned = cleanPublicListingText(String(raw ?? "").replace(/\s+/g, " "));
  return cleaned || String(raw ?? "").replace(/\s+/g, " ").trim();
}
