/**
 * Rapoartele de prim contact WhatsApp citesc trimiterile reale din
 * `wa_outbound_queue`, pe șabloanele de preluare aprobate de Adrian
 * (17 dec 2026, comutate la trimitere 18 dec 2026). Șablonul vechi v6
 * rămâne în raport doar ca istoric, etichetat ca atare — trimiterile noi
 * nu mai arată zero.
 */
export const TAKEOVER_TEMPLATE_SALE = "outreach_preluare_vanzare_v1";
export const TAKEOVER_TEMPLATE_RENT = "outreach_preluare_inchiriere_v1";
export const LEGACY_FIRST_CONTACT_TEMPLATE = "prospect_intro_premium_v6";

export const TWO_STEP_TEMPLATE = "outreach_disponibilitate_v1";

export const FIRST_CONTACT_TEMPLATES: readonly string[] = [
  TWO_STEP_TEMPLATE,
  TAKEOVER_TEMPLATE_SALE,
  TAKEOVER_TEMPLATE_RENT,
  LEGACY_FIRST_CONTACT_TEMPLATE,
];

export const FIRST_CONTACT_TEMPLATE_LABELS: Record<string, string> = {
  [TWO_STEP_TEMPLATE]: "Disponibilitate (2 pași)",
  [TAKEOVER_TEMPLATE_SALE]: "Preluare vânzare",
  [TAKEOVER_TEMPLATE_RENT]: "Preluare închiriere",
  [LEGACY_FIRST_CONTACT_TEMPLATE]: "Mesaj vechi (v6)",
  prospect_intro_premium_v5: "Mesaj vechi (v5)",
  prospect_intro_premium_v3: "Mesaj vechi (v3)",
};

export function isFirstContactTemplate(name?: string | null): boolean {
  return !!name && FIRST_CONTACT_TEMPLATES.includes(name);
}

/**
 * Zona din primul parametru al șablonului: la preluare e descrierea
 * apartamentului („Torontalului (2 camere)”), la v6 era doar zona.
 */
export function zoneFromTemplateParams(
  params: unknown, fallback = "Timișoara", templateName?: string | null,
): string {
  // Pasul 1 (salut fix): {{1}} tip, {{2}} zonă/complex; rândurile vechi din
  // coadă cu 3 parametri (salut, tip, zonă) rămân citibile.
  const arr = Array.isArray(params) ? params : [];
  const first = templateName === TWO_STEP_TEMPLATE
    ? (arr.length === 3 ? arr[2] : arr[1])
    : arr[0];
  const raw = String(first ?? "").trim();
  if (!raw) return fallback;
  const zone = raw.split(" (")[0].trim();
  return zone || fallback;
}

/** Butoanele recunoscute în raportul de eficiență, inclusiv cele de preluare. */
export const FIRST_CONTACT_BUTTONS: { key: string; label: string; match: RegExp }[] = [
  { key: "preluare_da", label: "DA, publicați gratuit", match: /^da,? publicați( gratuit)?/i },
  { key: "preluare_intrebare", label: "Am o întrebare", match: /^am o [iî]ntrebare/i },
  { key: "preluare_nu", label: "Nu doresc", match: /^nu doresc/i },
  { key: "vanzare", label: "Colaborare vânzare (v6)", match: /colaborare v[aâ]nzare|v[aâ]nzare asistat/i },
  { key: "clasic", label: "Închiriere clasică (v6)", match: /[iî]nchiriere clasic/i },
  { key: "hotelier", label: "Regim hotelier (v6)", match: /regim hotelier|administrare hotelier/i },
  { key: "stop", label: "Nu / STOP", match: /^(stop|nu,? mul[tț]umesc|dezabonare)\b/i },
];
