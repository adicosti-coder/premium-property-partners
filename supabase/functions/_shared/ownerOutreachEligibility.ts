// Cine poate primi mesaje automate de prospectare pe WhatsApp.
// Regula (22 nov 2026, prag actualizat 16 dec 2026): agențiile sunt blocate
// complet (status `blocked_agency`, fără outreach și fără răspuns automat);
// scorul de suspiciune de agenție blochează mesajele DOAR de la
// AGENCY_BLOCK_THRESHOLD în sus — sub prag, anunțul clasificat nu e marcat
// agenție pentru fluxul de mesaje (triggerul SQL îl pune `privat`), iar de la
// prag în sus blacklistul e doar propunere spre aprobare, niciodată automat.
// Trimiterea automată pleacă DOAR către proprietari particulari
// (`seller_type = privat`) cu scor > 60.
// `owner_sentiment = 'agentie'` (impresia scorerului de lead, fără prag) NU
// blochează mesajele: blocarea cere scor ≥ prag, clasificare/marcaj de agenție,
// lista de agenții, număr partajat sau cuvinte de agenție în nume/titlu/etichete.
// Fișier pur (fără Deno/Supabase), folosit de funcții, de panoul admin și de teste.
// Oglinda SQL: `public.prospect_is_agency` (aceiași termeni, aceeași eliminare a negațiilor).

export const OUTREACH_MIN_SCORE = 60;
/** Pragul unic de blocare pe scorul de agenție (decizie Adrian, 16 dec 2026). */
export const AGENCY_BLOCK_THRESHOLD = 85;
export const BLOCKED_AGENCY_STATUS = "blocked_agency";

/** Surse de prim contact / reluare la rece din coada WhatsApp (nu răspunsuri cerute de proprietar). */
export const COLD_OUTREACH_SOURCES = new Set([
  "auto_import", "auto_score", "scraper", "owner_recontact", "followup", "followup2", "estimate_followup", "owner_outreach_auto", "publish_consent_request",
]);

export type OutreachProspect = {
  seller_type?: string | null;
  agency_suspicion_score?: number | null;
  owner_sentiment?: string | null;
  prospect_type?: string | null;
  contact_name?: string | null;
  title?: string | null;
  tags?: string[] | null;
  lead_score?: number | null;
  outreach_status?: string | null;
};

const AGENCY_TYPES = new Set(["agentie", "agency", "agent", "broker", "agent imobiliar"]);

export function normalizeAgencyText(raw: string | null | undefined): string {
  return String(raw ?? "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    // Numele portalurilor (imobiliare.ro, storia.ro) nu înseamnă agenție.
    .replace(/(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:ro|com|eu|net)\b\S*/g, " ")
    .replace(/[_|/\\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// „Fără agenții”, „nu doresc agenți”, „agențiile să se abțină” = proprietar care refuză agențiile.
const NEGATED_AGENCY_RE =
  /\b(?:fara|nu(?:\s+(?:doresc|dorim|vreau|vrem|accept|acceptam|lucrez|lucram|colaborez|colaboram))?(?:\s+cu)?|exclus|rog)\s+(?:\w+\s+){0,2}?(?:agenti\w*|agent\w*|intermediar\w*|imobiliare|broker\w*)(?:\s+imobiliar\w*)?/g;
const AGENCY_ABSTAIN_RE =
  /\b(?:agenti\w*|agent\w*|intermediar\w*)(?:\s+imobiliar\w*)?\s+(?:va\s+rog\s+)?(?:sa\s+nu|sa\s+se\s+abtina|abtineti\w*|nu\s+sunati|nu\s+ma\s+contactati)\b/g;
const AGENCY_KEYWORD_RE =
  /\b(?:agenti\w*|agency|agent|agenta|broker\w*|imobiliare|srl|consultant\w*\s+imobiliar\w*)\b/;
// În titluri „Imobiliare” e de obicei categoria portalului („… ' Imobiliare ' OLX.ro”), nu agenția.
const TITLE_AGENCY_KEYWORD_RE =
  /\b(?:agenti\w*|agency|agent|agenta|broker\w*|srl|consultant\w*\s+imobiliar\w*)\b/;

const withoutNegations = (raw: string | null | undefined) =>
  normalizeAgencyText(raw).replace(NEGATED_AGENCY_RE, " ").replace(AGENCY_ABSTAIN_RE, " ");

/** true dacă numele / eticheta conține un termen de agenție (fără negații de tip „fără agenții”). */
export function hasAgencyKeyword(raw: string | null | undefined): boolean {
  return AGENCY_KEYWORD_RE.test(withoutNegations(raw));
}

/** Ca `hasAgencyKeyword`, dar pentru titlul anunțului (fără cuvântul de categorie „imobiliare”). */
export function titleHasAgencyKeyword(raw: string | null | undefined): boolean {
  return TITLE_AGENCY_KEYWORD_RE.test(withoutNegations(raw));
}

/** Agenție după clasificare, categorie, tip de contact sau cuvinte cheie (nume, titlu, etichete). */
export function isAgencyProspect(p: OutreachProspect | null | undefined): boolean {
  if (!p) return false;
  const seller = normalizeAgencyText(p.seller_type);
  if (seller === "agentie" || seller === "agency") return true;
  if (Number(p.agency_suspicion_score ?? 0) >= AGENCY_BLOCK_THRESHOLD) return true;
  if (AGENCY_TYPES.has(normalizeAgencyText(p.prospect_type))) return true;
  if ((p.tags ?? []).some((tag) => hasAgencyKeyword(tag))) return true;
  return hasAgencyKeyword(p.contact_name) || titleHasAgencyKeyword(p.title);
}

/** Motivul exact al blocării ca agenție, pentru Admin, sau null dacă nu e blocat ca agenție. */
export function agencyBlockReason(p: OutreachProspect | null | undefined): string | null {
  if (!p) return null;
  const score = Number(p.agency_suspicion_score ?? 0);
  if (score >= AGENCY_BLOCK_THRESHOLD) {
    return `Agenție blocată — scor de suspiciune ${score} (prag ${AGENCY_BLOCK_THRESHOLD})`;
  }
  const seller = normalizeAgencyText(p.seller_type);
  if (seller === "agentie" || seller === "agency") {
    return "Agenție blocată — clasificat agenție (marcaj manual, lista de agenții sau număr partajat)";
  }
  if (AGENCY_TYPES.has(normalizeAgencyText(p.prospect_type))) {
    return "Agenție blocată — tip de contact agenție/broker";
  }
  if ((p.tags ?? []).some((tag) => hasAgencyKeyword(tag))) {
    return "Agenție blocată — etichetele conțin cuvinte de agenție";
  }
  if (hasAgencyKeyword(p.contact_name)) {
    return "Agenție blocată — numele de contact conține cuvinte de agenție";
  }
  if (titleHasAgencyKeyword(p.title)) {
    return "Agenție blocată — titlul conține cuvinte de agenție";
  }
  return null;
}

export type AutoOutreachBlock = "blocked_agency" | "not_private" | "low_score";

/** De ce nu poate pleca un mesaj automat de prospectare, sau null dacă poate. */
export function autoOutreachBlockReason(
  p: OutreachProspect | null | undefined,
  opts?: { takeoverTestCohort?: boolean },
): AutoOutreachBlock | null {
  if (!p || isAgencyProspect(p) || p.outreach_status === BLOCKED_AGENCY_STATUS) return "blocked_agency";
  if (p.seller_type !== "privat") return "not_private";
  // Test 14 zile (Adrian, 29 dec 2026): cohorta B scor 45–60 intră doar
  // pe ruta de test marcată; pragul agenție 85 rămâne neatins.
  const minScore = opts?.takeoverTestCohort ? 45 : OUTREACH_MIN_SCORE + 1;
  if (!(Number(p.lead_score ?? 0) >= minScore)) return "low_score";
  return null;
}

export const AUTO_OUTREACH_BLOCK_LABELS: Record<AutoOutreachBlock, string> = {
  blocked_agency: "Agenție blocată",
  not_private: "Neconfirmat",
  low_score: `Scor ≤ ${OUTREACH_MIN_SCORE}`,
};

// ─── Primul mesaj automat după clasificarea periodică (22 nov 2026) ───
// Clasificarea rulează pe toate anunțurile noi, dar primul mesaj automat pleacă doar
// la anunțuri proaspete: fără valuri de mesaje către anunțuri vechi de săptămâni.
// Pragul de vechime: 30 de zile (decizie Adrian, 17 dec 2026; anunțurile încă
// active pe portal la 3–4 săptămâni nu sunt vechi). Garda `inactive_on_source`
// oprește separat anunțurile scoase de pe portal.
// Fereastra 09:00–19:00, contorul comun de prim contact (10/zi, o dată per
// proprietar) și dezabonările le aplică poarta din worker + RPC-ul de claim.
export const AUTO_OUTREACH_MAX_AGE_DAYS = 30;
export const NEEDS_PHONE_TAG = "necesita-telefon";
const CLOSED_LIFECYCLE = new Set(["rejected", "expired", "failed", "posted"]);

/** Mobil românesc valid (07… / +407… / 407…) → „+407XXXXXXXX”, altfel null. */
export function validOutreachMobile(raw: string | null | undefined): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.startsWith("0040")) d = d.slice(2);
  if (/^07\d{8}$/.test(d)) d = `4${d}`;
  return /^407\d{8}$/.test(d) ? `+${d}` : null;
}

export type AutoOutreachCandidate = OutreachProspect & {
  phone_normalized?: string | null;
  contact_phone?: string | null;
  is_active?: boolean | null;
  lifecycle_status?: string | null;
  expiry_check_status?: string | null;
  do_not_call?: boolean | null;
  auto_blacklisted_at?: string | null;
  published_at?: string | null;
  created_at?: string | null;
};

export type AutoOutreachSkip = AutoOutreachBlock | "no_phone" | "closed" | "excluded" | "already_contacted" | "stale" | "inactive_on_source";

/** De ce nu pleacă primul mesaj automat după clasificare, sau null dacă toate condițiile sunt îndeplinite. */
export function autoFirstMessageSkip(
  p: AutoOutreachCandidate | null | undefined, now = new Date(),
  opts?: { takeoverTestCohort?: boolean },
): AutoOutreachSkip | null {
  const block = autoOutreachBlockReason(p, opts);
  if (block || !p) return block ?? "blocked_agency";
  if (!validOutreachMobile(p.phone_normalized || p.contact_phone)) return "no_phone";
  if (p.outreach_status) return "already_contacted";
  if (p.do_not_call || p.auto_blacklisted_at) return "excluded";
  if (CLOSED_LIFECYCLE.has(String(p.lifecycle_status ?? ""))) return "closed";
  // Anunțurile parcate (nepublicate pe site) primesc și ele mesajul (decizie 22 nov 2026);
  // cele scoase de pe portal nu.
  if (["inactiv_sursa", "expired"].includes(String(p.expiry_check_status ?? ""))) return "inactive_on_source";
  const ref = Date.parse(String(p.published_at || p.created_at || ""));
  if (!Number.isFinite(ref) || now.getTime() - ref > AUTO_OUTREACH_MAX_AGE_DAYS * 86400000) return "stale";
  return null;
}
