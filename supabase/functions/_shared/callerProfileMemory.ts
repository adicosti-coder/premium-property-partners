// Caller Profiles (memoria vocală despre proprietar) în conversația WhatsApp
// a lui Andrei (Adrian, 18 dec 2026): doar profilul numărului concret, doar
// cu consimțământ de memorare, nearchivat și cu apeluri anterioare reale.
// Cifrele aprobate și lecțiile aprobate rămân sursele de adevăr — memoria
// nu aduce promisiuni, randamente sau linkuri în prompt.
// deno-lint-ignore-file no-explicit-any
import { phoneVariants } from "./waPhone.ts";

export interface CallerProfileRow {
  display_name?: string | null;
  preferred_branch?: string | null;
  budget_min?: number | null;
  budget_max?: number | null;
  preferred_zones?: string[] | null;
  property_types?: string[] | null;
  rooms_min?: number | null;
  rooms_max?: number | null;
  timeline?: string | null;
  notes?: string | null;
  last_objection?: string | null;
  call_count?: number | null;
  consent_remember?: boolean | null;
  archived_at?: string | null;
}

const BRANCH_LABELS: Record<string, string> = {
  vanzare: "vânzare",
  inchiriere: "închiriere",
  cazare: "cazare",
};

// Text liber din profil (notes / obiecție) care ar aduce în prompt promisiuni
// sau cifre neaprobate e scos, nu rescris: garanții, randament peste plafon,
// fotografii gratuite/incluse, linkuri, numere de telefon.
const BANNED = [
  /https?:\/\//i,
  /www\./i,
  /\bgarant/i,
  /fotografi\w*\s+(gratuite|incluse|gratis)/i,
  /(?:\+?40|0)\s?7\d{2}[\s.-]?\d{3}[\s.-]?\d{3}/,
];

function cleanFreeText(raw: string | null | undefined, max: number): string | null {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  if (BANNED.some((re) => re.test(text))) return null;
  // Orice procent peste plafonul aprobat de 9,4% scoate fragmentul.
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)) {
    if (Number(m[1].replace(",", ".")) > 9.4) return null;
  }
  return text.slice(0, max);
}

function cleanList(raw: string[] | null | undefined): string[] {
  return (raw ?? [])
    .map((v) => String(v ?? "").replace(/\s+/g, " ").trim())
    .filter((v) => v && v.length <= 40 && !BANNED.some((re) => re.test(v)))
    .slice(0, 5);
}

function range(min: number | null | undefined, max: number | null | undefined, unit: string): string | null {
  const lo = typeof min === "number" && min > 0 ? min : null;
  const hi = typeof max === "number" && max > 0 ? max : null;
  if (!lo && !hi) return null;
  return `${lo ?? "?"}–${hi ?? "?"}${unit}`;
}

/** Blocul de memorie pentru prompt, sau null când nu e nimic relevant/sigur. */
export function buildCallerProfileBlock(prof: CallerProfileRow | null | undefined): string | null {
  if (!prof) return null;
  if (prof.consent_remember === false) return null;
  if (prof.archived_at) return null;
  const calls = typeof prof.call_count === "number" ? prof.call_count : 0;
  if (calls <= 0) return null;

  const parts: string[] = [];
  const name = cleanFreeText(prof.display_name, 60);
  if (name) parts.push(`nume: ${name}`);
  const branch = BRANCH_LABELS[String(prof.preferred_branch ?? "").trim().toLowerCase()];
  if (branch) parts.push(`interes anterior: ${branch}`);
  const budget = range(prof.budget_min, prof.budget_max, " EUR");
  if (budget) parts.push(`buget menționat: ${budget}`);
  const zones = cleanList(prof.preferred_zones);
  if (zones.length) parts.push(`zone menționate: ${zones.join(", ")}`);
  const types = cleanList(prof.property_types);
  if (types.length) parts.push(`tip: ${types.join(", ")}`);
  const rooms = range(prof.rooms_min, prof.rooms_max, " camere");
  if (rooms) parts.push(`camere: ${rooms}`);
  const timeline = cleanFreeText(prof.timeline, 40);
  if (timeline) parts.push(`orizont: ${timeline}`);
  const objection = cleanFreeText(prof.last_objection, 160);
  if (objection) parts.push(`ultima obiecție: ${objection}`);
  const notes = cleanFreeText(prof.notes, 200);
  if (notes) parts.push(`context: ${notes}`);
  if (!parts.length) return null;

  return `MEMORIE PROPRIETAR (din ${calls} apeluri anterioare cu acest număr): ${parts.join("; ")}.
Folosește-o subtil, câte un detaliu pe mesaj, ca să nu repeți întrebări la care ai deja răspuns. Nu spune că ai un profil sau o bază de date; dacă proprietarul spune acum altceva, ce spune acum câștigă. Memoria nu schimbă cifrele și termenii aprobați de mai jos.`;
}

/** Profilul numărului concret, în orice formă ar fi salvat numărul. */
export async function fetchCallerProfileBlock(
  supabase: any,
  phone: string | null | undefined,
): Promise<string | null> {
  const variants = phoneVariants(phone);
  if (!variants.length) return null;
  try {
    const { data } = await supabase
      .from("voice_caller_profiles")
      .select("display_name, preferred_branch, budget_min, budget_max, preferred_zones, property_types, rooms_min, rooms_max, timeline, notes, last_objection, call_count, consent_remember, archived_at")
      .in("phone_normalized", variants)
      .is("archived_at", null)
      .limit(1)
      .maybeSingle();
    return buildCallerProfileBlock(data ?? null);
  } catch {
    return null;
  }
}
