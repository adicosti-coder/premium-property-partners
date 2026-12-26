/**
 * Politica Admin pentru cererile de rezervare directă cu card (19 dec 2026).
 *
 * Rezervarea cu card e live, dar panoul Admin nu citea deloc câmpurile de
 * plată: o rezervare plătită arăta ca una nouă, putea fi anulată dintr-un
 * click fără avertisment că anularea nu rambursează, iar linkul „Confirmă
 * în sistem" (Pynbooking) rămânea activ peste o plată deja încasată —
 * risc de dublă rezervare. Aici stă regula unică, testată, folosită de
 * BookingRequestsPanel.
 */

export interface BookingPaymentRow {
  status: string | null;
  owner_confirmed_at?: string | null;
  confirmed_total?: number | string | null;
  payment_status: string | null;
  paid_at: string | null;
  refunded_at: string | null;
  payment_amount_cents: number | null;
  payment_currency: string | null;
  refund_amount_cents: number | null;
}

export type BookingPaymentTone = "paid" | "waiting" | "refunded" | "failed" | "none";

export interface BookingPaymentBadge {
  label: string;
  tone: BookingPaymentTone;
}

import { isPaymentLinkExpired } from "./bookingPaymentConfirmation";

/** Plata e înregistrată (sandbox marchează paid fără confirmare, live confirmă). */
export function isBookingPaid(row: BookingPaymentRow): boolean {
  return row.payment_status === "paid" && !!row.paid_at;
}

/** Plătită, dar rezervarea nu e confirmată: test sandbox sau confirmare lipsă. */
export function isPaidUnconfirmed(row: BookingPaymentRow): boolean {
  return isBookingPaid(row) && row.status !== "confirmed";
}

export function bookingPaymentBadge(row: BookingPaymentRow): BookingPaymentBadge {
  switch (row.payment_status) {
    case "paid":
      return isPaidUnconfirmed(row)
        ? { label: "Plată înregistrată, rezervare neconfirmată", tone: "waiting" }
        : { label: "Plătită cu cardul", tone: "paid" };
    case "checkout_created":
      return { label: "Checkout creat, neplătită", tone: "waiting" };
    case "refunded":
      return { label: "Rambursată", tone: "refunded" };
    case "failed":
      return { label: "Plată eșuată", tone: "failed" };
    default:
      return { label: "Fără plată online", tone: "none" };
  }
}

/** Suma plătită, format românesc cu virgulă: „110,25 €”. Null fără sumă. */
export function formatBookingPaymentAmount(row: BookingPaymentRow): string | null {
  if (row.payment_amount_cents == null) return null;
  const currency = (row.payment_currency || "eur").toUpperCase();
  try {
    return new Intl.NumberFormat("ro-RO", { style: "currency", currency }).format(
      row.payment_amount_cents / 100,
    );
  } catch {
    return `${(row.payment_amount_cents / 100).toLocaleString("ro-RO")} ${currency}`;
  }
}

/**
 * Linkul spre Pynbooking confirmă manual o cerere neplătită. Peste o plată
 * înregistrată ar dubla rezervarea, iar pe o cerere anulată/refuzată nu mai
 * are sens — în ambele cazuri dispare.
 */
export function showBookingEngineLink(row: BookingPaymentRow): boolean {
  if (isBookingPaid(row)) return false;
  return row.status !== "cancelled" && row.status !== "declined";
}

export interface ManualStatusGuard {
  /** Schimbarea cere dialogul de confirmare cu consecința scrisă. */
  needsConfirmation: boolean;
  destructive: boolean;
  description: string | null;
}

/**
 * Orice schimbare manuală de status peste o plată înregistrată trece prin
 * confirmare: anularea/refuzul din Admin NU rambursează plata și nu anulează
 * nimic la Stripe — consecința se scrie înainte de click, nu după.
 */
export function manualBookingStatusGuard(
  row: BookingPaymentRow,
  nextStatus: string,
): ManualStatusGuard {
  if (!isBookingPaid(row)) {
    return { needsConfirmation: false, destructive: false, description: null };
  }
  const amount = formatBookingPaymentAmount(row);
  const sum = amount ? ` de ${amount}` : "";
  if (nextStatus === "cancelled" || nextStatus === "declined") {
    return {
      needsConfirmation: true,
      destructive: true,
      description:
        `Rezervarea are o plată înregistrată${sum}. Schimbarea statusului în Admin ` +
        `nu rambursează plata și nu anulează nimic la Stripe — rambursarea se face ` +
        `separat, din Stripe, dacă e cazul.`,
    };
  }
  return {
    needsConfirmation: true,
    destructive: false,
    description:
      `Rezervarea are o plată înregistrată${sum}. Statusul manual nu schimbă ` +
      `plata; o plată live confirmă singură rezervarea.`,
  };
}

/**
 * Ordinea în panou: întâi banii care cer atenție (plătite neconfirmate),
 * apoi cererile noi neplătite, apoi restul — în interiorul fiecărui grup
 * rămâne ordinea din interogare (cele mai recente primele).
 */
export function bookingRequestPriority(row: BookingPaymentRow): number {
  if (isPaidUnconfirmed(row)) return 0;
  if (isBookingPaid(row)) return 1;
  if (!row.status || row.status === "pending") return 2;
  return 3;
}

export function sortBookingRequests<T extends BookingPaymentRow>(rows: T[]): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => bookingRequestPriority(a.row) - bookingRequestPriority(b.row) || a.index - b.index)
    .map(({ row }) => row);
}

/** Cerere neplătită care așteaptă confirmarea lui Adrian (sau reconfirmarea după expirarea linkului). */
export function awaitsOwnerConfirmation(row: BookingPaymentRow, now: Date = new Date()): boolean {
  return !isBookingPaid(row)
    && (!row.owner_confirmed_at || isPaymentLinkExpired(row, now))
    && row.status !== "cancelled"
    && row.status !== "declined";
}

export interface BookingPaymentSummary {
  paidCount: number;
  paidUnconfirmedCount: number;
  unpaidPendingCount: number;
  /** Cereri neplătite care așteaptă confirmarea lui Adrian înainte de plată. */
  awaitingConfirmationCount: number;
}

export function bookingPaymentSummary(rows: BookingPaymentRow[]): BookingPaymentSummary {
  return {
    paidCount: rows.filter(isBookingPaid).length,
    paidUnconfirmedCount: rows.filter(isPaidUnconfirmed).length,
    unpaidPendingCount: rows.filter(
      (r) => !isBookingPaid(r) && (!r.status || r.status === "pending"),
    ).length,
    awaitingConfirmationCount: rows.filter((r) => awaitsOwnerConfirmation(r)).length,
  };
}

/**
 * Confirmarea lui Adrian înainte de plata cu cardul (20 Dec 2026): cererea
 * așteaptă confirmarea lui, iar după confirmare plata se deschide cu
 * tariful confirmat. O cerere plătită/anulată/refuzată nu se mai confirmă.
 */
export function canConfirmForPayment(row: BookingPaymentRow): boolean {
  if (isBookingPaid(row)) return false;
  return row.status !== "cancelled" && row.status !== "declined";
}

export function bookingConfirmationBadge(row: BookingPaymentRow): BookingPaymentBadge {
  if (isBookingPaid(row)) return { label: "Plătită cu cardul", tone: "paid" };
  if (isPaymentLinkExpired(row)) {
    return { label: "Link de plată expirat · nopți eliberate", tone: "waiting" };
  }
  if (row.owner_confirmed_at) {
    const total = Number(row.confirmed_total);
    const sum = isFinite(total) && total > 0
      ? ` · ${total.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
      : "";
    return { label: `Confirmată pentru plată${sum}`, tone: "waiting" };
  }
  if (row.status === "cancelled" || row.status === "declined") {
    return { label: "Fără plată online", tone: "none" };
  }
  return { label: "Așteaptă confirmarea ta", tone: "waiting" };
}
