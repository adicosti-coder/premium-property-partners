import { supabase } from "@/lib/supabaseClient";
import { fetchOwnerContactReady } from "./ownerFlowData";
import { isWhatsappCapable, normalizeRoPhone } from "./ownerOutreachTemplates";
import { classifyQueueItem, type QueueItemLike } from "../../supabase/functions/_shared/waHubRules";
import { openOwnerReplies, type OwnerReplyConversation } from "./ownerReplies";
import { awaitsOwnerConfirmation, type BookingPaymentRow } from "./bookingRequestAdmin";
import { openAutomationAnomalies } from "../../supabase/functions/_shared/automationAnomalies";

export const TODAY_QUERY_KEY = ["admin-daily-command-center"] as const;
export const OPEN_PROSPECT_COLUMNS = "id,is_active,dismissed_at,lifecycle_status,seller_type,prospect_type,outreach_status,do_not_call,lead_score,contact_phone,phone_normalized";
export interface WorkProspect {
  id: string; is_active: boolean | null; dismissed_at?: string | null;
  lifecycle_status: string | null; seller_type?: string | null; prospect_type?: string | null;
  outreach_status?: string | null; do_not_call?: boolean | null; lead_score?: number | null;
  contact_phone?: string | null; phone_normalized?: string | null;
}
export function isOpenProspect(p: WorkProspect | null | undefined): boolean {
  return !!p && p.is_active === true && !p.dismissed_at
    && !["expired", "rejected"].includes(p.lifecycle_status ?? "")
    && p.seller_type !== "agentie" && p.prospect_type !== "agentie"
    && p.outreach_status !== "blocked_agency";
}
type LinkedWork = { id: string; prospect_listing_id: string | null; prospect: WorkProspect | null };
type QueuedWork = LinkedWork & QueueItemLike;

/** Categoriile care compun insigna „N de rezolvat” din Astăzi. */
export type UrgentCategoryKey =
  | "replies" | "bookingRequests" | "staleLeads" | "arrivals"
  | "verify" | "noWhatsApp" | "hot" | "prepared" | "waFailed" | "anomalies";
export interface UrgentBreakdownItem { key: UrgentCategoryKey; label: string; count: number }

const URGENT_LABELS: Record<UrgentCategoryKey, (count: number) => string> = {
  replies: n => n === 1 ? "răspuns care expiră" : "răspunsuri care expiră",
  bookingRequests: n => n === 1 ? "cerere neconfirmată" : "cereri neconfirmate",
  staleLeads: n => n === 1 ? "lead peste 24h" : "lead-uri peste 24h",
  arrivals: n => n === 1 ? "sosire azi" : "sosiri azi",
  verify: () => "de verificat",
  noWhatsApp: () => "de sunat",
  hot: n => n === 1 ? "fierbinte" : "fierbinți",
  prepared: n => n === 1 ? "mesaj pregătit" : "mesaje pregătite",
  waFailed: n => n === 1 ? "WhatsApp eșuat" : "WhatsApp eșuate",
  anomalies: n => n === 1 ? "problemă automatizări" : "probleme automatizări",
};

/**
 * Detalierea insignei pe contribuții distincte: fiecare caz e atribuit
 * primei categorii (în ordinea dată) în care apare, deci suma detaliilor
 * afișate este exact urgentTotal, iar o categorie fără cazuri distincte
 * noi nu apare în linie.
 */
export function urgentBreakdown(groups: { key: UrgentCategoryKey; caseIds: Iterable<string> }[]): UrgentBreakdownItem[] {
  const seen = new Set<string>();
  const items: UrgentBreakdownItem[] = [];
  for (const group of groups) {
    let count = 0;
    for (const id of group.caseIds) {
      if (!seen.has(id)) { seen.add(id); count++; }
    }
    if (count > 0) items.push({ key: group.key, label: URGENT_LABELS[group.key](count), count });
  }
  return items;
}

/** Detalierea completă: categoriile cu termen întâi, apoi cele din rezumat. */
export function urgentBreakdownWithDeadlines(
  summaryBreakdown: UrgentBreakdownItem[],
  deadlines: { repliesExpiring: number; bookingRequestsUnconfirmed: number; staleLeads: number; arrivalsToday: number },
): UrgentBreakdownItem[] {
  const deadlineItems = urgentBreakdown([
    { key: "replies", caseIds: Array.from({ length: deadlines.repliesExpiring }, (_, i) => `reply:${i}`) },
    { key: "bookingRequests", caseIds: Array.from({ length: deadlines.bookingRequestsUnconfirmed }, (_, i) => `booking-request:${i}`) },
    { key: "staleLeads", caseIds: Array.from({ length: deadlines.staleLeads }, (_, i) => `lead:${i}`) },
    { key: "arrivals", caseIds: Array.from({ length: deadlines.arrivalsToday }, (_, i) => `arrival:${i}`) },
  ]);
  return [...deadlineItems, ...summaryBreakdown];
}
export function summarizeTodayWork(input: {
  approvals: LinkedWork[]; hot: { id: string }[]; prepared: LinkedWork[];
  queue: QueuedWork[]; anomalies: number;
}) {
  const approvals = input.approvals.filter(r => isOpenProspect(r.prospect));
  const prepared = input.prepared.filter(r => isOpenProspect(r.prospect)
    && !r.prospect?.do_not_call && r.prospect?.seller_type === "privat" && (r.prospect.lead_score ?? 0) > 60);
  const queue = input.queue.filter(r => r.prospect_listing_id === null
    || (isOpenProspect(r.prospect) && !r.prospect?.do_not_call));
  const failed = queue.filter(r => r.status === "failed"
    && ["critical", "retryable", "uncertain"].includes(classifyQueueItem(r)));
  const noWa = queue.filter(r => r.status === "failed" && /131026/.test(r.last_error ?? "")
    && r.prospect?.seller_type === "privat"
    && isWhatsappCapable(normalizeRoPhone(r.prospect.phone_normalized || r.prospect.contact_phone)));
  const uniqueProspects = (rows: LinkedWork[]) => new Set(rows.map(r => r.prospect_listing_id).filter(Boolean)).size;
  // One case per listing, even when it appears in multiple action categories.
  // Unlinked client messages are independent cases and must not disappear.
  const caseId = (r: LinkedWork) => r.prospect_listing_id ? `prospect:${r.prospect_listing_id}` : `message:${r.id}`;
  const breakdown = urgentBreakdown([
    { key: "verify", caseIds: approvals.map(caseId) },
    { key: "noWhatsApp", caseIds: noWa.map(caseId) },
    { key: "hot", caseIds: input.hot.map(r => `prospect:${r.id}`) },
    { key: "prepared", caseIds: prepared.map(caseId) },
    { key: "waFailed", caseIds: failed.map(caseId) },
    { key: "anomalies", caseIds: Array.from({ length: input.anomalies }, (_, i) => `anomaly:${i}`) },
  ]);
  return {
    toVerify: uniqueProspects(approvals), hot: input.hot.length, outreachPending: prepared.length,
    waPending: queue.filter(r => r.status === "pending").length, waFailed: failed.length,
    noWhatsApp: uniqueProspects(noWa), anomalies: input.anomalies,
    urgentBreakdown: breakdown,
    urgentTotal: breakdown.reduce((sum, item) => sum + item.count, 0),
  };
}

/** Ziua curentă la Timișoara (yyyy-mm-dd), indiferent de fusul browserului. */
export function bucharestToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest" }).format(now);
}

export interface TodayBookingRequest extends BookingPaymentRow { check_in: string }
/** Cerere care așteaptă confirmarea lui Adrian și nu e deja trecută. */
export function isUnconfirmedBookingRequest(r: TodayBookingRequest, today = bucharestToday(), now = Date.now()): boolean {
  return awaitsOwnerConfirmation(r, new Date(now)) && r.check_in.slice(0, 10) >= today;
}

export interface TodayLead {
  created_at: string; engagement_status: string | null;
  archived_at?: string | null; crm_status?: string | null; touch_count?: number | null;
}
/** Lead nou, necontactat, mai vechi de 24 de ore (definiția cozii de urmărire). */
export function isStaleLead(l: TodayLead, now = Date.now()): boolean {
  if (l.archived_at) return false;
  if (l.engagement_status && l.engagement_status !== "new") return false;
  if ((l.touch_count ?? 0) > 0) return false;
  if (["vandut", "inchiriat", "pierdut", "closed"].includes(l.crm_status ?? "")) return false;
  const created = Date.parse(l.created_at);
  return Number.isFinite(created) && created < now - 24 * 3600_000;
}

/**
 * Numerele cu termen din meniu și din „Astăzi”, dintr-o singură definiție:
 * răspunsurile cu fereastra WhatsApp de 24h încă deschisă (lista din Flux
 * proprietari → Răspunsuri) și cererile de rezervare neconfirmate (lista
 * filtrată din Cereri rezervare). Insigna din meniu numără exact lista pe
 * care o deschide contorul din Astăzi, pentru că ambele trec pe aici.
 */
export function deadlineCounts(
  conversations: OwnerReplyConversation[],
  bookingRequests: TodayBookingRequest[],
  today = bucharestToday(),
  now = Date.now(),
) {
  return {
    repliesExpiring: openOwnerReplies(conversations, now).length,
    bookingRequestsUnconfirmed: bookingRequests.filter(r => isUnconfirmedBookingRequest(r, today, now)).length,
  };
}

export interface TodayArrival { check_in: string; status: string | null }
/** Sosire azi, neanulată. */
export function isArrivalToday(b: TodayArrival, today = bucharestToday()): boolean {
  return b.check_in.slice(0, 10) === today && b.status !== "cancelled";
}

async function allRows<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await build(offset, offset + 499);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 500) return rows;
  }
}
/** Doar cele două numere cu termen, pentru insignele din meniu (aceleași interogări ca în Astăzi). */
export async function fetchDeadlineCounts() {
  const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();
  const today = bucharestToday();
  const [conversations, bookingRequests] = await Promise.all([
    allRows<OwnerReplyConversation>((a,b) => supabase.from("wa_conversations")
      .select("id,phone_normalized,wa_profile_name,status,last_inbound_at,last_outbound_at,window_expires_at")
      .gte("last_inbound_at", since24h).order("last_inbound_at", { ascending: true }).range(a,b)),
    allRows<TodayBookingRequest & { id: string }>((a,b) => supabase.from("booking_requests")
      .select("id,check_in,status,owner_confirmed_at,payment_status,paid_at,refunded_at,payment_amount_cents,payment_currency,refund_amount_cents")
      .gte("check_in", today).order("check_in", { ascending: true }).range(a,b)),
  ]);
  return deadlineCounts(conversations, bookingRequests, today);
}

export async function fetchTodayWork() {
  const since = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
  const today = bucharestToday();
  const [approvals, ready, prepared, queue, prospects, drops, anomalies, conversations, bookingRequests, leads, arrivals] = await Promise.all([
    allRows<LinkedWork>((a,b) => supabase.from("listing_inspections")
      .select(`id,prospect_listing_id,prospect:prospect_listings(${OPEN_PROSPECT_COLUMNS})`)
      .eq("status", "pending").order("id").range(a,b)),
    fetchOwnerContactReady(),
    allRows<LinkedWork>((a,b) => supabase.from("owner_outreach_messages")
      .select(`id,prospect_listing_id,prospect:prospect_listings(${OPEN_PROSPECT_COLUMNS})`)
      .in("status", ["auto_queued", "draft", "pending"]).order("id").range(a,b)),
    allRows<QueuedWork>((a,b) => supabase.from("wa_outbound_queue")
      .select(`id,prospect_listing_id,status,last_error,scheduled_at,prospect:prospect_listings(${OPEN_PROSPECT_COLUMNS})`)
      .in("status", ["pending", "failed"]).order("id").range(a,b)),
    allRows<WorkProspect & { created_at: string; last_seen_at: string | null }>((a,b) => supabase.from("prospect_listings")
      .select(`${OPEN_PROSPECT_COLUMNS},created_at,last_seen_at`).eq("is_active", true).order("id").range(a,b)),
    allRows<{ id: string; prospect: WorkProspect | null }>((a,b) => supabase.from("prospect_price_drop_alerts")
      .select(`id,prospect:prospect_listings(${OPEN_PROSPECT_COLUMNS})`)
      .gte("alerted_at", since(24)).order("id").range(a,b)),
    // Aceeași definiție ca lista din panoul de sănătate: toate anomaliile
    // neconfirmate, indiferent de tip — numărul = lungimea listei deschise.
    allRows<{ id: string; acknowledged_at: string | null }>((a,b) => supabase.from("automation_anomalies")
      .select("id,acknowledged_at").is("acknowledged_at", null).order("created_at", { ascending: false }).range(a,b)),
    allRows<OwnerReplyConversation>((a,b) => supabase.from("wa_conversations")
      .select("id,phone_normalized,wa_profile_name,status,last_inbound_at,last_outbound_at,window_expires_at")
      .gte("last_inbound_at", since(24)).order("last_inbound_at", { ascending: true }).range(a,b)),
    allRows<TodayBookingRequest & { id: string }>((a,b) => supabase.from("booking_requests")
      .select("id,check_in,status,owner_confirmed_at,payment_status,paid_at,refunded_at,payment_amount_cents,payment_currency,refund_amount_cents")
      .gte("check_in", today).order("check_in", { ascending: true }).range(a,b)),
    allRows<TodayLead & { id: string }>((a,b) => supabase.from("leads")
      .select("id,created_at,engagement_status,archived_at,crm_status,touch_count")
      .is("archived_at", null).lt("created_at", since(24)).order("created_at", { ascending: true }).range(a,b)),
    allRows<TodayArrival & { id: string }>((a,b) => supabase.from("bookings")
      .select("id,check_in,status").eq("check_in", today).order("id").range(a,b)),
  ]);
  const open = prospects.filter(isOpenProspect);
  const summary = summarizeTodayWork({ approvals, hot: ready.filter(r => isOpenProspect(r) && (r.lead_score ?? 0) > 80), prepared, queue, anomalies: openAutomationAnomalies(anomalies).length });
  const { repliesExpiring, bookingRequestsUnconfirmed } = deadlineCounts(conversations, bookingRequests, today);
  const staleLeads = leads.filter(l => isStaleLead(l)).length;
  const arrivalsToday = arrivals.filter(b => isArrivalToday(b, today)).length;
  return {
    ...summary,
    repliesExpiring, bookingRequestsUnconfirmed, staleLeads, arrivalsToday,
    urgentBreakdown: urgentBreakdownWithDeadlines(summary.urgentBreakdown, {
      repliesExpiring, bookingRequestsUnconfirmed, staleLeads, arrivalsToday,
    }),
    urgentTotal: summary.urgentTotal + repliesExpiring + bookingRequestsUnconfirmed + staleLeads + arrivalsToday,
    newToday: open.filter(r => r.created_at >= since(24)).length,
    expiringSoon: open.filter(r => r.last_seen_at && r.last_seen_at < since(21 * 24)).length,
    priceDrops: drops.filter(r => isOpenProspect(r.prospect)).length,
  };
}

export async function fetchHotOwnerCount() {
  return (await fetchOwnerContactReady()).filter(r => isOpenProspect(r) && (r.lead_score ?? 0) > 80).length;
}