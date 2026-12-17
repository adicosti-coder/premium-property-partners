// Garda suprafeței suspecte (decizie Adrian, 17 dec 2026).
//
// Candidatul eligibil Torontalului (2 camere) avea suprafața înregistrată
// 545 mp — în anunțul sursă sunt 54,5 mp utili, virgula s-a pierdut la
// colectare. Mesajul personalizat al lui Andrei ar fi trimis proprietarului
// valoarea greșită. Regula: o suprafață implauzibilă pentru numărul de
// camere nu intră niciodată în mesajul către proprietar (se omite faptul,
// mesajul pleacă fără el) și e semnalată la trimitere/dry-run, ca să fie
// corectată în coadă. Nu blochează eligibilitatea și nu rescrie datele.
// Fișier pur (fără Deno/Supabase), folosit de funcții și de teste.

/** Plafon plauzibil (mp) pentru un apartament, după numărul de camere. */
export function maxPlausibleSurfaceSqm(rooms?: number | null): number {
  const r = Number(rooms ?? 0);
  if (!Number.isFinite(r) || r <= 0) return 400;
  if (r === 1) return 90;
  if (r === 2) return 150;
  if (r === 3) return 210;
  if (r === 4) return 280;
  return Math.min(500, r * 75);
}

/**
 * Motivul pentru care suprafața e suspectă pentru numărul de camere, sau
 * null dacă e plauzibilă (sau lipsește — lipsa o tratează completitudinea).
 */
export function suspiciousSurface(
  rooms?: number | null,
  size?: number | null,
): string | null {
  const s = Number(size ?? 0);
  if (!Number.isFinite(s) || s <= 0) return null;
  const r = Number(rooms ?? 0);
  if (s > maxPlausibleSurfaceSqm(rooms)) {
    return `suprafață suspectă: ${s} mp la ${r > 0 ? `${r} camere` : "camere necunoscute"}`;
  }
  if (r > 0 && s < r * 10) {
    return `suprafață suspectă: ${s} mp la ${r} camere (prea mică)`;
  }
  if (s < 12) return `suprafață suspectă: ${s} mp (sub minimul unei locuințe)`;
  return null;
}

/** Suprafața care poate fi spusă proprietarului: valoarea sau null dacă e suspectă. */
export function plausibleSurfaceSqm(
  rooms?: number | null,
  size?: number | null,
): number | null {
  const s = Number(size ?? 0);
  if (!Number.isFinite(s) || s <= 0) return null;
  return suspiciousSurface(rooms, s) ? null : s;
}

/** Formatare românească: 54.5 → „54,5 mp”, 55 → „55 mp”. */
export function formatSurfaceSqm(size: number): string {
  const v = Math.round(size * 10) / 10;
  return `${String(v).replace(".", ",")} mp`;
}
