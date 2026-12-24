// Raportul zilnic cu pâlnia proprietarilor (24 dec 2026): colectate ieri,
// stocul activ acum, eligibilii necontactați și motivele salvate de
// respingere/eșec (baleiere `outreach_error`, coadă `last_error`), ca o
// anulare sau un eșec definitiv (ex. Meta 131026) să fie vizibile a doua
// zi dimineață, fără verificare manuală. Modul pur în partea de calcul,
// testat din src/lib/ownerFunnelReport.test.ts; citirea din bază e jos.

import { AUTO_OUTREACH_MAX_AGE_DAYS, validOutreachMobile } from "./ownerOutreachEligibility.ts";
import { FIRST_CONTACT_SOURCES } from "./ownerOutreachAutomation.ts";

export interface FunnelListingRow {
  seller_type?: string | null;
  lead_score?: number | null;
  price?: number | null;
  size?: number | null;
  rooms?: number | null;
  phone_normalized?: string | null;
  contact_phone?: string | null;
  outreach_status?: string | null;
  outreach_error?: string | null;
  do_not_call?: boolean | null;
  auto_blacklisted_at?: string | null;
  created_at?: string | null;
  published_at?: string | null;
}
export interface FunnelQueueRow {
  status?: string | null;
  last_error?: string | null;
  sent_at?: string | null;
  updated_at?: string | null;
}

export interface SellerBreakdown { total: number; privat: number; agentie: number; deVerificat: number }
export interface OwnerFunnelStats {
  collectedYesterday: SellerBreakdown;
  activeNow: SellerBreakdown;
  completePrivateNow: number;
  eligibleUncontactedNow: number;
  sentYesterday: number;
  failedYesterday: number;
  cancelledYesterday: number;
  /** Motive salvate ieri: eșecuri/anulări din coadă + note de baleiere noi. */
  reasonsYesterday: Array<{ label: string; count: number }>;
}

const breakdown = (rows: FunnelListingRow[]): SellerBreakdown => ({
  total: rows.length,
  privat: rows.filter((r) => r.seller_type === "privat").length,
  agentie: rows.filter((r) => r.seller_type === "agentie").length,
  deVerificat: rows.filter((r) => r.seller_type !== "privat" && r.seller_type !== "agentie").length,
});

const SWEEP_LABELS: Record<string, string> = {
  blocked_agency: "agenție blocată",
  not_private: "proprietar neconfirmat",
  low_score: "scor ≤ 60",
  no_phone: "fără mobil valid",
  incomplete: "anunț incomplet",
  already_contacted: "deja contactat",
  excluded: "exclus (nu suna / blacklist)",
  closed: "anunț închis",
  inactive_on_source: "inactiv pe portal",
  stale: `mai vechi de ${AUTO_OUTREACH_MAX_AGE_DAYS} de zile`,
};

/**
 * Eticheta românească a unui motiv salvat. Numerele lungi (telefon) nu ajung
 * niciodată în raport; necunoscutul rămâne vizibil, tăiat, nu ascuns.
 */
export function funnelReasonLabel(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) return "fără motiv salvat";
  const sweep = s.match(/^baleiere:([a-z_]+)@/);
  if (sweep) return `baleiere: ${SWEEP_LABELS[sweep[1]] ?? sweep[1]}`;
  if (/^stale_over_\d+_days/.test(s)) return "anulat: anunț mai vechi decât pragul de vechime";
  if (/131026|undeliverable/i.test(s)) return "fără WhatsApp (Meta 131026, definitiv)";
  if (/deduplicat|duplicat/i.test(s)) return "duplicat oprit (o dată per proprietar)";
  if (/isho/i.test(s)) return "ISHO blocat";
  if (/agentie|agenție/i.test(s)) return "agenție blocată";
  if (/blocat|excludere|do_not_call|nu suna/i.test(s)) return "număr exclus / nu suna";
  const meta = s.match(/\b(1\d{5})\b/);
  if (meta) return `eroare Meta ${meta[1]}`;
  return s.replace(/\+?\d[\d\s-]{7,}\d/g, "[număr]").slice(0, 80);
}

/** Data notei de baleiere salvate (`baleiere:<motiv>@<ISO>`), sau null. */
export function sweepNoteDate(raw: unknown): number | null {
  const m = String(raw ?? "").match(/^baleiere:[a-z_]+@(.+)$/);
  if (!m) return null;
  const t = Date.parse(m[1]);
  return Number.isFinite(t) ? t : null;
}

const inWindow = (iso: string | null | undefined, start: number, end: number) => {
  const t = Date.parse(String(iso ?? ""));
  return Number.isFinite(t) && t >= start && t < end;
};

export function computeOwnerFunnel(input: {
  collectedYesterday?: FunnelListingRow[] | null;
  activeNow?: FunnelListingRow[] | null;
  queueYesterday?: FunnelQueueRow[] | null;
  yesterdayStartIso: string;
  dayStartIso: string;
  now?: Date;
}): OwnerFunnelStats {
  const start = Date.parse(input.yesterdayStartIso);
  const end = Date.parse(input.dayStartIso);
  const now = input.now ?? new Date(end);
  const active = input.activeNow ?? [];
  const queue = input.queueYesterday ?? [];

  const completePrivate = active.filter((r) =>
    r.seller_type === "privat" && validOutreachMobile(r.phone_normalized || r.contact_phone)
    && Number(r.price ?? 0) > 0 && Number(r.size ?? 0) > 0 && Number(r.rooms ?? 0) > 0);
  const eligible = completePrivate.filter((r) => {
    if (Number(r.lead_score ?? 0) <= 60 || r.outreach_status || r.do_not_call || r.auto_blacklisted_at) return false;
    const ref = Date.parse(String(r.published_at || r.created_at || ""));
    return Number.isFinite(ref) && now.getTime() - ref <= AUTO_OUTREACH_MAX_AGE_DAYS * 86400000;
  });

  const reasons = new Map<string, number>();
  const add = (raw: unknown) => {
    const label = funnelReasonLabel(raw);
    reasons.set(label, (reasons.get(label) ?? 0) + 1);
  };
  let failed = 0, cancelled = 0;
  for (const q of queue) {
    if (!inWindow(q.updated_at, start, end)) continue;
    if (q.status === "failed") { failed++; add(q.last_error); }
    if (q.status === "cancelled") { cancelled++; add(q.last_error); }
  }
  for (const r of active) {
    const noted = sweepNoteDate(r.outreach_error);
    if (noted !== null && noted >= start && noted < end) add(r.outreach_error);
  }

  return {
    collectedYesterday: breakdown(input.collectedYesterday ?? []),
    activeNow: breakdown(active),
    completePrivateNow: completePrivate.length,
    eligibleUncontactedNow: eligible.length,
    sentYesterday: queue.filter((q) =>
      ["sent", "replied"].includes(String(q.status)) && inWindow(q.sent_at, start, end)).length,
    failedYesterday: failed,
    cancelledYesterday: cancelled,
    reasonsYesterday: [...reasons.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  };
}

const sellerLine = (b: SellerBreakdown) =>
  `${b.total} (proprietari confirmați ${b.privat}, agenții ${b.agentie}, de verificat ${b.deVerificat})`;

/** Secțiunea de pâlnie din raportul zilnic de la 08:00. */
export function ownerFunnelReportText(s: OwnerFunnelStats): string {
  const lines = [
    "",
    "Pâlnia proprietari:",
    `- Colectate ieri: ${sellerLine(s.collectedYesterday)}`,
    `- Active acum: ${sellerLine(s.activeNow)}`,
    `- Proprietari compleți acum (mobil, preț, suprafață, camere): ${s.completePrivateNow}`,
    `- Eligibili necontactați acum (privat, scor >60, complet, ≤${AUTO_OUTREACH_MAX_AGE_DAYS} zile): ${s.eligibleUncontactedNow}`,
    `- Prim contact ieri: ${s.sentYesterday} trimise, ${s.failedYesterday} eșuate, ${s.cancelledYesterday} anulate`,
  ];
  if (s.reasonsYesterday.length) {
    lines.push("- Motive salvate ieri (respingere/eșec):");
    for (const r of s.reasonsYesterday) lines.push(`  · ${r.label}: ${r.count}`);
  } else {
    lines.push("- Motive salvate ieri (respingere/eșec): niciunul");
  }
  return lines.join("\n");
}

/** Citește pâlnia din bază; eșecul citirii e aruncat, raportul zilnic continuă fără secțiune. */
export async function gatherOwnerFunnel(
  db: any, yesterdayStartIso: string, dayStartIso: string,
): Promise<OwnerFunnelStats> {
  const [collected, active, queue] = await Promise.all([
    db.from("prospect_listings").select("seller_type")
      .gte("created_at", yesterdayStartIso).lt("created_at", dayStartIso).limit(10000),
    db.from("prospect_listings")
      .select("seller_type,lead_score,price,size,rooms,phone_normalized,contact_phone,outreach_status,outreach_error,do_not_call,auto_blacklisted_at,created_at,published_at")
      .eq("is_active", true).limit(10000),
    db.from("wa_outbound_queue").select("status,last_error,sent_at,updated_at")
      .in("source", [...FIRST_CONTACT_SOURCES])
      .gte("updated_at", yesterdayStartIso).lt("updated_at", dayStartIso).limit(2000),
  ]);
  for (const q of [collected, active, queue]) if (q.error) throw q.error;
  return computeOwnerFunnel({
    collectedYesterday: collected.data ?? [],
    activeNow: active.data ?? [],
    queueYesterday: queue.data ?? [],
    yesterdayStartIso, dayStartIso,
  });
}
