// Test 14 zile preluare proprietari (Adrian, 29 dec 2026 seara).
// Dublă ofertă, în ordinea proprietarului: întâi preluarea anunțului
// clasic (gratuit, filtrare cereri, administrare clasică fără tarif în
// pasul 1), hotelierul NU apare în pasul 1 sau 2 — abia după publicare
// și încredere, sau la întrebarea proprietarului. Randamentul pentru
// investitor NU apare la vânzare: vânzătorul ar mări prețul.
// Fișier pur, folosit de dispatch, worker, webhook, gardă și teste.

export const TAKEOVER_TEST_TEMPLATE_RENT = "outreach_preluare_test_inchiriere_v1";
export const TAKEOVER_TEST_TEMPLATE_SALE = "outreach_preluare_test_vanzare_v1";
export const TAKEOVER_TEST_TEMPLATES: readonly string[] = [
  TAKEOVER_TEST_TEMPLATE_RENT, TAKEOVER_TEST_TEMPLATE_SALE,
];
export function isTakeoverTestTemplate(name?: string | null): boolean {
  return !!name && TAKEOVER_TEST_TEMPLATES.includes(name);
}
export function takeoverTestTemplateForCategory(category?: string | null): string {
  return /vanzare|sale/i.test(String(category ?? ""))
    ? TAKEOVER_TEST_TEMPLATE_SALE : TAKEOVER_TEST_TEMPLATE_RENT;
}

/** Pasul 1 închiriere, forma lui Adrian (29 dec 21:42), fără tarif. */
export const TAKEOVER_TEST_BODY_RENT =
  "Bună ziua! Sunt Andrei de la RealTrust Timișoara. Am văzut apartamentul dumneavoastră din {{1}} " +
  "la închiriere, {{2}}, la {{3}} €/lună. Îl putem prelua și publica gratuit pe realtrust.ro, exact cu " +
  "prețul și detaliile dumneavoastră, iar noi filtrăm cererile. Dacă doriți, îl putem și administra: " +
  "verificăm plata chiriei, plata utilităților și a cheltuielilor către Administrația blocului și vă " +
  "raportăm lunar. Mai este valabil anunțul?";

/** Pasul 1 vânzare: preluare gratuită + filtrare cumpărători relevanți. */
export const TAKEOVER_TEST_BODY_SALE =
  "Bună ziua! Sunt Andrei de la RealTrust Timișoara. Am văzut apartamentul dumneavoastră din {{1}} " +
  "la vânzare, {{2}}, la {{3}} €. Îl putem prelua și publica gratuit pe realtrust.ro, exact cu prețul " +
  "și detaliile dumneavoastră, iar noi filtrăm cererile, ca să primiți doar cumpărători relevanți. " +
  "Mai este valabil anunțul?";

export const TAKEOVER_TEST_STEP1_BUTTONS = [
  "Da, mai este valabil", "Nu mai este valabil", "Nu doresc",
] as const;

const testComponents = (body: string, example: string[]) => [
  { type: "BODY", text: body, example: { body_text: [example] } },
  {
    type: "BUTTONS",
    buttons: TAKEOVER_TEST_STEP1_BUTTONS.map((text) => ({ type: "QUICK_REPLY", text })),
  },
];

export const TAKEOVER_TEST_TEMPLATE_DEFS = [
  {
    name: TAKEOVER_TEST_TEMPLATE_RENT, body: TAKEOVER_TEST_BODY_RENT,
    components: testComponents(TAKEOVER_TEST_BODY_RENT, ["zona Centru", "2 camere, 52 m²", "450"]),
  },
  {
    name: TAKEOVER_TEST_TEMPLATE_SALE, body: TAKEOVER_TEST_BODY_SALE,
    components: testComponents(TAKEOVER_TEST_BODY_SALE, ["zona Centru", "2 camere, 52 m²", "120.000"]),
  },
] as const;

export function takeoverTestTemplateDef(name?: string | null) {
  return TAKEOVER_TEST_TEMPLATE_DEFS.find((d) => d.name === name) ?? null;
}

/** Parametrii pasului 1 test: {{1}} zonă, {{2}} camere+suprafață, {{3}} preț. */
export function takeoverTestParams(p: {
  zoneParam: string; rooms?: number | null; size?: number | null; price?: number | null;
}): [string, string, string] {
  const rooms = Number(p.rooms ?? 0);
  const size = Number(p.size ?? 0);
  const detail = [
    rooms > 0 ? `${rooms} ${rooms === 1 ? "cameră" : "camere"}` : "",
    size > 0 ? `${size} m²` : "",
  ].filter(Boolean).join(", ");
  const price = Number(p.price ?? 0);
  return [p.zoneParam, detail, price > 0 ? String(price) : ""];
}

/** Pasul 2 curat (ambele tipuri): doar previzualizare + publicare. */
export function takeoverTestStep2Message(previewUrl: string): string {
  return "Mulțumesc pentru răspuns! Îl publicăm gratuit pe realtrust.ro, exact cu prețul și detaliile " +
    "din anunțul dumneavoastră, iar noi filtrăm cererile. Decizia rămâne la dumneavoastră la fiecare " +
    `cerere propusă. Vedeți aici cum ar arăta anunțul: ${previewUrl}. Îl putem publica în forma asta?`;
}

export const TAKEOVER_TEST_STEP2_BUTTONS = [
  { id: "btn_publish_listing", title: "Publicați anunțul" },
  { id: "btn_discussion_15", title: "Discuție 15 minute" },
  { id: "btn_opt_out", title: "Nu doresc" },
] as const;

/** Cohortă test: A scor >60 (ca azi), B scor 45–60 marcată separat. */
export type TakeoverTestCohort = "A" | "B";
export function takeoverTestCohort(score?: number | null): TakeoverTestCohort | null {
  const s = Number(score ?? 0);
  if (s > 60) return "A";
  if (s >= 45) return "B";
  return null;
}

/**
 * Ordinea de contactare în test: închirierile primele (țintă ≥70%),
 * apoi scor descrescător. Vânzarea nu dispare, doar așteaptă după
 * închirieri în același cap zilnic.
 */
export function takeoverTestRank<T extends { category?: string | null; lead_score?: number | null }>(
  rows: readonly T[],
): T[] {
  const isSale = (r: T) => /vanzare|sale/i.test(String(r.category ?? ""));
  return [...rows].sort((a, b) =>
    Number(isSale(a)) - Number(isSale(b)) ||
    Number(b.lead_score ?? 0) - Number(a.lead_score ?? 0));
}

/** Alerta de răspuns cald către Adrian: rezumat de 3 rânduri. */
export function warmReplyAlertText(input: {
  zone?: string | null; category?: string | null; rooms?: number | null;
  size?: number | null; price?: number | null; reply: string; cohort?: string | null;
}): string {
  const kind = /vanzare|sale/i.test(String(input.category ?? "")) ? "vânzare" : "închiriere";
  const detail = [
    input.zone ? `zona ${input.zone}` : "",
    Number(input.rooms ?? 0) > 0 ? `${input.rooms} camere` : "",
    Number(input.size ?? 0) > 0 ? `${input.size} m²` : "",
    Number(input.price ?? 0) > 0 ? `${input.price} €${kind === "închiriere" ? "/lună" : ""}` : "",
  ].filter(Boolean).join(", ");
  return [
    `Răspuns cald proprietar (${kind}${input.cohort ? `, cohorta ${input.cohort}` : ""}): ${detail}.`,
    `A răspuns: „${String(input.reply).slice(0, 200)}”`,
    "De preluat personal de Adrian în maximum 1 oră (09:00–19:00).",
  ].join("\n");
}

/** Termeni interziși în pasul 1/2 al testului (deciziile lui Adrian). */
export const TAKEOVER_TEST_FORBIDDEN = [
  "regim hotelier", "hotelier", "randament", "9,4%", "estimare",
] as const;
export function takeoverTestTextClean(text: string): boolean {
  const t = text.toLowerCase();
  return !TAKEOVER_TEST_FORBIDDEN.some((w) => t.includes(w));
}
