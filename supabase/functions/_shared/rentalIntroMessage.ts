// Primul mesaj WhatsApp pentru anunțurile de ÎNCHIRIERE: preluare întâi pe realtrust.ro
// (ordinea aprobată de Adrian, 17 dec 2026; dovada e vechimea agenției, 25+ ani).
// {numar_camere} și {zona} vin din anunț; fără camere → „apartamentul dumneavoastră din zona X”, fără zonă → „din Timișoara”.
// Păstrați sincronizat cu src/lib/ownerOutreachTemplates.ts (rentalFirstMessage / apartmentRef).
function apartmentRef(rooms?: number | string | null, zone?: string | null): string {
  const n = Number(String(rooms ?? "").trim());
  const r = Number.isFinite(n) && n > 0 && Number.isInteger(n) ? (n === 1 ? "o cameră" : `${n} camere`) : "";
  const z = String(zone ?? "").trim();
  const where = z ? `din zona ${z}` : "din Timișoara";
  return r ? `apartamentul de ${r} ${where}` : `apartamentul dumneavoastră ${where}`;
}

export function rentalFirstMessage(rooms?: number | string | null, zone?: string | null): string {
  return `Bună ziua! Sunt Andrei de la RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara. Am văzut ${apartmentRef(rooms, zone)} la închiriere și vrem să îl preluăm pentru a-l prezenta clienților noștri pe realtrust.ro, exact cu chiria și detaliile din anunțul dumneavoastră. Cu retragerea oricând printr-un mesaj aici, 0 lei la listare, iar noi filtrăm toate cererile, ca să primiți doar clienții relevanți. Îl putem publica în forma asta?`;
}
