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
}

export interface PmsDepartureRow {
  pynbooking_reservation_id: string;
  source: string | null;
  guest_email: string | null;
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
    check_in: /^\d{4}-\d{2}-\d{2}$/.test(reservation.checkInDate ?? "")
      ? reservation.checkInDate!
      : null,
    check_out: checkOut,
    room_name: reservation.roomName?.trim() || null,
    status: reservation.status?.trim() || null,
    google_review_eligible: eligible,
  };
}
