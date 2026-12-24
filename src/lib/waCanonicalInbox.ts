// Inbox canonic WhatsApp (Adrian, 24 dec 2026): o singură listă pentru
// proprietari și clienți, cu starea fluxului și timpul rămas din fereastra
// de 24 de ore. Logică pură, testată; componenta doar afișează și, la
// confirmarea explicită a lui Adrian, trimite pasul 2 aprobat complet.
import { replyWindowExpiry } from "./ownerReplies";
import {
  OWNER_STATE_LABELS,
  type OwnerFlowState,
} from "../../supabase/functions/_shared/ownerStateMachine";

export type InboxAudience = "proprietar" | "client";
export type InboxFilter = "toate" | "proprietari" | "clienti";

export interface InboxConversation {
  id: string;
  phone_normalized: string;
  wa_profile_name: string | null;
  status: string | null;
  handoff_reason?: string | null;
  prospect_id?: string | null;
  last_inbound_at: string | null;
  last_outbound_at: string | null;
  window_expires_at: string | null;
}

export interface InboxListing {
  id: string;
  title: string | null;
  zone: string | null;
  location?: string | null;
  category?: string | null;
  price: number | null;
  currency: string | null;
  source_url?: string | null;
  short_code?: string | null;
  phone_normalized?: string | null;
  contact_phone?: string | null;
}

export interface InboxFlowState {
  phone_normalized: string;
  state: string;
  owner_corrected_zone: string | null;
  listing_zone?: string | null;
  prospect_listing_id?: string | null;
}

export interface InboxDecision {
  conversation_id: string;
  decision: string;
  reason_ro: string;
  auto_kind: string | null;
  buttons_sent: { title?: string }[] | null;
  created_at: string;
}

export interface InboxRow {
  conversation: InboxConversation;
  audience: InboxAudience;
  listing: InboxListing | null;
  flow: InboxFlowState | null;
  lastDecision: InboxDecision | null;
  lastMessage: { direction: string; content: string | null; created_at: string } | null;
  expiresAt: number | null;
  remainingMs: number | null;
  windowOpen: boolean;
  awaitingReply: boolean;
  /** Pasul 2 aprobat a plecat deja (stare sau jurnal cu butoane). */
  step2Sent: boolean;
}

/**
 * Proprietar = conversația e legată de un anunț colectat sau de mașina de
 * stări a fluxului în doi pași. Restul sunt clienți (rezervări, întrebări).
 * Nicio ghicire din textul mesajului.
 */
export function inboxAudience(input: {
  conversation: Pick<InboxConversation, "prospect_id">;
  listing: unknown | null;
  flow: unknown | null;
}): InboxAudience {
  return input.conversation.prospect_id || input.listing || input.flow
    ? "proprietar"
    : "client";
}

const STEP2_DONE_STATES: ReadonlySet<string> = new Set([
  "pas2_trimis", "acord", "publicat", "refuz", "inchis",
]);

export function step2AlreadySent(
  flow: InboxFlowState | null,
  decision: InboxDecision | null,
): boolean {
  if (flow && STEP2_DONE_STATES.has(flow.state)) return true;
  return !!(
    decision
    && decision.decision === "sent"
    && decision.auto_kind === "owner_two_step2"
    && (decision.buttons_sent?.length ?? 0) > 0
  );
}

export function buildInboxRow(input: {
  conversation: InboxConversation;
  listing: InboxListing | null;
  flow: InboxFlowState | null;
  lastDecision: InboxDecision | null;
  lastMessage: InboxRow["lastMessage"];
  now?: number;
}): InboxRow {
  const now = input.now ?? Date.now();
  const expiresAt = replyWindowExpiry(input.conversation);
  const inbound = input.conversation.last_inbound_at
    ? Date.parse(input.conversation.last_inbound_at)
    : 0;
  const outbound = input.conversation.last_outbound_at
    ? Date.parse(input.conversation.last_outbound_at)
    : 0;
  return {
    conversation: input.conversation,
    audience: inboxAudience(input),
    listing: input.listing,
    flow: input.flow,
    lastDecision: input.lastDecision,
    lastMessage: input.lastMessage,
    expiresAt,
    remainingMs: expiresAt === null ? null : expiresAt - now,
    windowOpen: expiresAt !== null && expiresAt > now
      && input.conversation.status !== "closed",
    awaitingReply: inbound > outbound,
    step2Sent: step2AlreadySent(input.flow, input.lastDecision),
  };
}

/**
 * Ordinea de lucru: întâi cine așteaptă răspuns cu fereastra deschisă
 * (expiră primele primele), apoi restul cu fereastră deschisă, apoi
 * conversațiile cu fereastra închisă după ultimul mesaj primit.
 */
export function sortInboxRows(rows: InboxRow[]): InboxRow[] {
  const rank = (r: InboxRow) => (r.windowOpen && r.awaitingReply ? 0 : r.windowOpen ? 1 : 2);
  return [...rows].sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (rank(a) < 2) return (a.expiresAt ?? 0) - (b.expiresAt ?? 0);
    const ai = a.conversation.last_inbound_at ? Date.parse(a.conversation.last_inbound_at) : 0;
    const bi = b.conversation.last_inbound_at ? Date.parse(b.conversation.last_inbound_at) : 0;
    return bi - ai;
  });
}

export function filterInboxRows(rows: InboxRow[], filter: InboxFilter): InboxRow[] {
  if (filter === "proprietari") return rows.filter((r) => r.audience === "proprietar");
  if (filter === "clienti") return rows.filter((r) => r.audience === "client");
  return rows;
}

/** Eticheta stării: fluxul proprietarului, altfel starea conversației. */
export function inboxStateLabel(row: InboxRow): string {
  if (row.audience === "proprietar" && row.flow) {
    return OWNER_STATE_LABELS[row.flow.state as OwnerFlowState] ?? row.flow.state;
  }
  if (row.audience === "proprietar") return "Proprietar (fără stare de flux)";
  switch (row.conversation.status) {
    case "awaiting_human": return "Așteaptă operator";
    case "escalated_to_call": return "Escaladat la apel";
    case "closed": return "Închis";
    default: return "Client activ";
  }
}

/**
 * Butonul „Trimite pasul 2 aprobat” există doar când pasul 2 e următorul
 * pas legitim: proprietar, fereastră deschisă, anunț cunoscut pentru linkul
 * de previzualizare, pasul 2 neplecat și stare care îl permite. Fără stare
 * de flux înregistrată, doar dacă proprietarul așteaptă răspuns (confirmare
 * veche, înainte de mașina de stări) — garda server rămâne ultima poartă.
 */
export function canSendApprovedStep2(row: InboxRow): boolean {
  if (row.audience !== "proprietar" || !row.windowOpen || !row.listing) return false;
  if (row.step2Sent) return false;
  if (!row.flow) return row.awaitingReply;
  return ["confirmat", "intrebare", "preluare_manuala"].includes(row.flow.state);
}
