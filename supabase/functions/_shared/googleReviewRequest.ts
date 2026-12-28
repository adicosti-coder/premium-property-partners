// Cerere automată de recenzie Google după check-out (Adrian, 28 Dec 2026).
//
// Reguli aprobate: text exact, o singură dată per rezervare, în ziua
// check-out-ului sau a doua zi, pe canalul conversației existente (emailul
// rezervării directe), fără stimulente și fără selecție — toți oaspeții cu
// rezervare directă confirmată primesc aceeași cerere. Aceeași cerere
// ajunge și la oaspeții Booking.com cu email personal din check-in, a doua
// zi după check-out, cu linie de opoziție/dezabonare și listă de suprimare
// respectată înainte de trimitere (scop explicit în textele GuestApp).

export const GOOGLE_REVIEW_LINK = "https://g.page/r/CVGWEk_W3E9xEBI/review";

/** Textul exact aprobat de Adrian — nu se reformulează. */
export const GOOGLE_REVIEW_REQUEST_TEXT =
  "Mulțumim că ați stat la noi. Dacă aveți un minut, o recenzie pe Google ne ajută mult: https://g.page/r/CVGWEk_W3E9xEBI/review. Orice părere sinceră e binevenită.";

export const GOOGLE_REVIEW_REQUEST_SUBJECT = "Mulțumim că ați stat la noi";

/**
 * Linia de opoziție/dezabonare, după textul aprobat: oaspetele răspunde
 * STOP la info@realtrust.ro și adresa intră în lista de suprimare
 * (google_review_suppression), respectată înainte de orice trimitere.
 */
export const GOOGLE_REVIEW_OPPOSITION_TEXT =
  "Primiți acest mesaj o singură dată, după sejur. Dacă nu doriți să mai primiți astfel de mesaje, răspundeți cu STOP și nu vă mai scriem.";

/** Data calendaristică Europe/Bucharest (YYYY-MM-DD) pentru un moment dat. */
export function bucharestDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Fereastra eligibilă: check-out azi sau ieri (Europe/Bucharest). */
export function reviewWindow(now: Date): { from: string; to: string } {
  const to = bucharestDate(now);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return { from: bucharestDate(yesterday), to };
}

export function isEligibleCheckOut(checkOut: string, now: Date): boolean {
  const { from, to } = reviewWindow(now);
  return checkOut >= from && checkOut <= to;
}

/** Corpul emailului: textul aprobat, cu linkul clicabil, plus opoziția. */
export function googleReviewRequestHtml(): string {
  const linked = GOOGLE_REVIEW_REQUEST_TEXT.replace(
    GOOGLE_REVIEW_LINK,
    `<a href="${GOOGLE_REVIEW_LINK}">${GOOGLE_REVIEW_LINK}</a>`,
  );
  return `<p>${linked}</p><p style="color:#666;font-size:12px">${GOOGLE_REVIEW_OPPOSITION_TEXT}</p>`;
}
