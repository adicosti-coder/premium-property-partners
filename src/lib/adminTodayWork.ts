import { supabase } from "@/lib/supabaseClient";
import { fetchOwnerContactReady } from "./ownerFlowData";
import { isWhatsappCapable, normalizeRoPhone } from "./ownerOutreachTemplates";
import { classifyQueueItem, type QueueItemLike } from "../../supabase/functions/_shared/waHubRules";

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
  const cases = new Set<string>(input.hot.map(r => `prospect:${r.id}`));
  for (const r of [...approvals, ...prepared, ...failed, ...noWa]) {
    cases.add(r.prospect_listing_id ? `prospect:${r.prospect_listing_id}` : `message:${r.id}`);
  }
  return {
    toVerify: uniqueProspects(approvals), hot: input.hot.length, outreachPending: prepared.length,
    waPending: queue.filter(r => r.status === "pending").length, waFailed: failed.length,
    noWhatsApp: uniqueProspects(noWa), anomalies: input.anomalies, urgentTotal: cases.size + input.anomalies,
  };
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
export async function fetchTodayWork() {
  const since = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
  const [approvals, ready, prepared, queue, prospects, drops, anomalies] = await Promise.all([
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
    supabase.from("automation_anomalies").select("id", { count: "exact", head: true }).is("acknowledged_at", null),
  ]);
  if (anomalies.error) throw anomalies.error;
  const open = prospects.filter(isOpenProspect);
  return {
    ...summarizeTodayWork({ approvals, hot: ready.filter(r => isOpenProspect(r) && (r.lead_score ?? 0) > 80), prepared, queue, anomalies: anomalies.count ?? 0 }),
    newToday: open.filter(r => r.created_at >= since(24)).length,
    expiringSoon: open.filter(r => r.last_seen_at && r.last_seen_at < since(21 * 24)).length,
    priceDrops: drops.filter(r => isOpenProspect(r.prospect)).length,
  };
}

export async function fetchHotOwnerCount() {
  return (await fetchOwnerContactReady()).filter(r => isOpenProspect(r) && (r.lead_score ?? 0) > 80).length;
}