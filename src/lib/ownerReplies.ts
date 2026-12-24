export interface OwnerReplyConversation {
  id: string;
  phone_normalized: string;
  wa_profile_name: string | null;
  status: string | null;
  last_inbound_at: string | null;
  last_outbound_at: string | null;
  window_expires_at: string | null;
}

export interface OwnerReplyRow extends OwnerReplyConversation {
  expiresAt: number;
  remainingMs: number;
  awaitingReply: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Fereastra WhatsApp de 24h curge de la ultimul mesaj primit. */
export function replyWindowExpiry(c: OwnerReplyConversation): number | null {
  const inbound = c.last_inbound_at ? Date.parse(c.last_inbound_at) : NaN;
  if (!Number.isFinite(inbound)) return null;
  const stored = c.window_expires_at ? Date.parse(c.window_expires_at) : NaN;
  return Math.max(inbound + DAY_MS, Number.isFinite(stored) ? stored : 0);
}

/** Doar ferestre deschise, cele care expiră primele primele. */
export function openOwnerReplies(rows: OwnerReplyConversation[], now = Date.now()): OwnerReplyRow[] {
  return rows
    .flatMap((c) => {
      const expiresAt = replyWindowExpiry(c);
      if (expiresAt === null || expiresAt <= now || c.status === "closed") return [];
      const inbound = Date.parse(c.last_inbound_at as string);
      const outbound = c.last_outbound_at ? Date.parse(c.last_outbound_at) : 0;
      return [{ ...c, expiresAt, remainingMs: expiresAt - now, awaitingReply: inbound > outbound }];
    })
    .sort((a, b) => a.expiresAt - b.expiresAt);
}

export function remainingLabel(ms: number): string {
  if (ms <= 0) return "fereastră închisă";
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `mai sunt ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `mai sunt ${hours}h ${rest}min` : `mai sunt ${hours}h`;
}
