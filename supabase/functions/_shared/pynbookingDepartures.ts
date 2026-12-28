// Sincronizarea plecărilor din Pynbooking (PMS) în baza site-ului
// (Adrian, 28 Dec 2026). Scopul: cererea automată de recenzie Google să
// ajungă și la oaspeții direcți din PMS, nu doar la rezervările directe
// de pe site — dar niciodată la oaspeții OTA:
//
// - Booking.com dă în PMS doar aliasul anonim @guest.booking.com, iar
//   termenii interzic comunicări nesolicitate pe datele primite;
// - Airbnb nu transmite email și interzice cererea de recenzie pe alt site;
// - orice altă sursă necunoscută e tratată fail-closed: fără Google.
//
// De aceea eligibilitatea e o listă explicită de surse directe + email
// real. Emailul oaspeților neeligibili NU se stochează deloc (minimizare
// GDPR): în baza site-ului ajunge doar sursa, datele sejurului și unitatea.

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

/** Email real al oaspetelui: format valid și nu alias/releu OTA. */
export function isRealGuestEmail(email: string | null | undefined): boolean {
  const value = (email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return false;
  const domain = value.split("@")[1];
  return !OTA_ALIAS_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/**
 * Eligibil pentru cererea Google: doar sursă directă cunoscută + email
 * real. Booking (alias sau nu) și Airbnb sunt întotdeauna excluse, la fel
 * orice sursă necunoscută (fail-closed).
 */
export function isGoogleReviewEligible(
  source: string | null | undefined,
  email: string | null | undefined,
): boolean {
  if (isOtaSource(source)) return false;
  return isDirectSource(source) && isRealGuestEmail(email);
}

/** Rezervare confirmată (nu anulată, nu în așteptare). */
export function isConfirmedStatus(status: string | null | undefined): boolean {
  const s = normalizeSource(status);
  return s === "confirmata" || s === "confirmed" || s === "checked out" || s === "check-out";
}

/**
 * Transformă o rezervare Pynbooking în rând de sincronizat. Emailul se
 * păstrează doar pentru oaspeții eligibili (direcți, email real); pentru
 * OTA/necunoscuți rămâne null, ca aliasul să nu ajungă niciodată în baza
 * site-ului sau într-o trimitere.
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
