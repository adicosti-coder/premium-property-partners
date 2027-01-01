// Sincronizarea plecărilor din Pynbooking (PMS) în baza site-ului
// (Adrian, 28 Dec 2026). Scopul: cererea automată de recenzie Google să
// ajungă și la oaspeții din PMS, cu reguli pe surse, verificate în cont:
//
// - emailurile personale există în profilul oaspetelui, completate la
//   check-in-ul online (Booking 9/13, Airbnb 2/2, direct 2/2 în eșantion);
//   aliasul anonim @guest.booking.com rămâne doar la cei fără check-in
//   complet și e respins întotdeauna;
// - Booking.com cu email personal real = eligibil, dar cererea pleacă a
//   doua zi după check-out, ca să nu se suprapună cu cererea Booking din
//   seara plecării; scopul explicit (o singură cerere post-sejur, cu
//   opoziție/dezabonare) se adaugă în textele GuestApp (decizia lui Adrian);
// - Airbnb rămâne blocat pentru Google indiferent de email (politica
//   interzice cererea de recenzie pe alt site);
// - Expedia și orice sursă necunoscută: fail-closed, fără Google.
//
// Emailul oaspeților neeligibili NU se stochează deloc (minimizare GDPR):
// în baza site-ului ajunge doar sursa, datele sejurului și unitatea.

export interface PynbookingReservation {
  id?: string | number;
  checkInDate?: string;
  checkOutDate?: string;
  roomName?: string;
  source?: string;
  status?: string;
  guestEmail?: string;
  country?: string; guestCountry?: string; countryCode?: string; nationality?: string;
  language?: string; guestLanguage?: string; locale?: string;
}

export interface PmsDepartureRow {
  pynbooking_reservation_id: string;
  source: string | null;
  guest_email: string | null;
  guest_country: string | null;
  guest_language: string | null;
  check_in: string | null;
  check_out: string;
  room_name: string | null;
  status: string | null;
  google_review_eligible: boolean;
}

/** Surse directe cunoscute în Pynbooking (normalizate, fără diacritice). */
const DIRECT_SOURCES = new Set([
  "individual",
  "direct",
  "directa",
  "website",
  "site",
  "booking engine",
  "motor rezervari",
  "motor de rezervari",
  "realtrust",
  "telefon",
  "phone",
  "email",
  "whatsapp",
  "walk-in",
  "walk in",
  "receptie",
]);

/** Domenii de alias/releu OTA — niciodată email real al oaspetelui. */
const OTA_ALIAS_DOMAINS = ["guest.booking.com", "booking.com", "airbnb.com", "airbnbmail.com"];

export function normalizeSource(source: string | null | undefined): string {
  return (source ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/** Sursă OTA recunoscută explicit (Booking/Airbnb/alte canale), indiferent de email. */
export function isOtaSource(source: string | null | undefined): boolean {
  const s = normalizeSource(source);
  return /booking|airbnb|expedia|hotels\.com|vrbo|agoda|trip\.com|channel|ota/.test(s);
}

export function isDirectSource(source: string | null | undefined): boolean {
  return DIRECT_SOURCES.has(normalizeSource(source));
}

/** Sursă Booking.com (nu alt OTA): eligibilă doar cu email personal real. */
export function isBookingSource(source: string | null | undefined): boolean {
  return /booking/.test(normalizeSource(source));
}

/** Sursă Airbnb: niciodată cerere Google, indiferent de email. */
export function isAirbnbSource(source: string | null | undefined): boolean {
  return /airbnb/.test(normalizeSource(source));
}

/** Email real al oaspetelui: format valid și nu alias/releu OTA. */
export function isRealGuestEmail(email: string | null | undefined): boolean {
  const value = (email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return false;
  const domain = value.split("@")[1];
  return !OTA_ALIAS_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/**
 * Eligibil pentru cererea Google: sursă directă cunoscută + email real,
 * sau Booking.com + email personal real din check-in (aliasul
 * @guest.booking.com e respins de isRealGuestEmail). Airbnb, Expedia și
 * orice sursă necunoscută sunt întotdeauna excluse (fail-closed).
 */
export function isGoogleReviewEligible(
  source: string | null | undefined,
  email: string | null | undefined,
): boolean {
  if (!isRealGuestEmail(email)) return false;
  if (isDirectSource(source)) return true;
  return isBookingSource(source);
}

/**
 * Întârzierea cererii Google față de check-out, în zile: direct = 0 (ziua
 * plecării), Booking = 1 (a doua zi, după cererea Booking din seara
 * plecării), restul = null (neeligibil).
 */
export function googleReviewDelayDays(
  source: string | null | undefined,
): number | null {
  if (isDirectSource(source)) return 0;
  if (isBookingSource(source)) return 1;
  return null;
}

/** Rezervare confirmată (nu anulată, nu în așteptare). */
export function isConfirmedStatus(status: string | null | undefined): boolean {
  const s = normalizeSource(status);
  return s === "confirmata" || s === "confirmed" || s === "checked out" || s === "check-out";
}

/**
 * Transformă o rezervare Pynbooking în rând de sincronizat. Emailul se
 * păstrează doar pentru oaspeții eligibili (direcți sau Booking, email
 * personal real); pentru Airbnb/Expedia/necunoscuți și pentru aliasul
 * Booking rămâne null, ca să nu ajungă niciodată într-o trimitere.
 */
export function toDepartureRow(reservation: PynbookingReservation): PmsDepartureRow | null {
  const id = String(reservation.id ?? "").trim();
  const checkOut = (reservation.checkOutDate ?? "").trim();
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut)) return null;
  const eligible = isGoogleReviewEligible(reservation.source, reservation.guestEmail);
  return {
    pynbooking_reservation_id: id,
    source: reservation.source?.trim() || null,
    guest_email: eligible ? reservation.guestEmail!.trim().toLowerCase() : null,
    guest_country: eligible ? (reservation.country ?? reservation.guestCountry ?? reservation.countryCode ?? reservation.nationality ?? "").trim() || null : null,
    guest_language: eligible ? (reservation.language ?? reservation.guestLanguage ?? reservation.locale ?? "").trim() || null : null,
    check_in: /^\d{4}-\d{2}-\d{2}$/.test(reservation.checkInDate ?? "")
      ? reservation.checkInDate!
      : null,
    check_out: checkOut,
    room_name: reservation.roomName?.trim() || null,
    status: reservation.status?.trim() || null,
    google_review_eligible: eligible,
  };
}

/** Adaugă zile la o dată YYYY-MM-DD (aritmetică UTC, fără fus orar). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Cererea către POST /reservation/search/. Documentația OpenAPI descrie
 * endpointul ca privire înainte („look ahead”, „any future date range”):
 * o dată de început în trecut e respinsă cu 400 (verificat live
 * 28 Dec 2026 cu azi−3 zile). De aceea căutarea pornește de azi
 * (Europe/Bucharest) pe 3 zile: prinde plecările de azi și de mâine,
 * iar plecările de ieri au fost deja scrise de sincronizarea de ieri,
 * când erau „azi/mâine”. Fereastra de scriere rămâne ieri..mâine, ca
 * o rulare ratată să nu piardă cererea Booking de a doua zi.
 */
export function departureSearchRequest(today: string): { date: string; days: number } {
  return { date: today, days: 3 };
}

/** Fereastra de plecări scrisă în pms_departures: ieri, azi, mâine. */
export function syncWindow(today: string): { from: string; to: string } {
  return { from: addDays(today, -1), to: addDays(today, 1) };
}

/** Etichetele exacte de sursă văzute, unice și sortate — doar etichete. */
export function sourceLabels(rows: Array<{ source: string | null }>): string[] {
  return [...new Set(rows.map((r) => r.source?.trim()).filter(Boolean) as string[])].sort();
}

/**
 * Detaliul erorii Pynbooking, curățat pentru răspuns/log: doar câmpurile
 * de mesaj din corp, fără emailuri, fără tokenuri lungi, trunchiat.
 * Fără el, un 400 e imposibil de diagnosticat din afară.
 */
export function sanitizePynbookingError(status: number, bodyText: string): string {
  let detail = "";
  try {
    const parsed = JSON.parse(bodyText);
    const candidate = parsed?.message ?? parsed?.error ?? parsed?.detail ?? parsed?.data?.message;
    if (typeof candidate === "string") detail = candidate;
  } catch {
    detail = bodyText;
  }
  detail = detail
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[redactat]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
  return detail ? `pynbooking ${status}: ${detail}` : `pynbooking ${status}`;
}
