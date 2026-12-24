import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { openOwnerReplies, remainingLabel, type OwnerReplyConversation } from "@/lib/ownerReplies";
import { normalizeRoPhone } from "@/lib/ownerOutreachTemplates";
import { Clock, Loader2, MessageSquare } from "lucide-react";

export const OWNER_REPLIES_QUERY_KEY = ["owner-flow", "replies"] as const;

interface LastMessage { conversation_id: string; direction: string; content: string | null; created_at: string }
interface Listing { title: string | null; zone: string | null; price: number | null; currency: string | null; phone_normalized: string | null; contact_phone: string | null }

/**
 * Răspunsuri — conversațiile WhatsApp cu fereastra de 24 de ore încă
 * deschisă, ordonate după expirare. Doar citire: răspunsul se dă din firul
 * conversației, aici se vede ce expiră primul.
 */
export async function fetchOwnerReplies() {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: convs, error } = await supabase
    .from("wa_conversations")
    .select("id,phone_normalized,wa_profile_name,status,last_inbound_at,last_outbound_at,window_expires_at")
    .gte("last_inbound_at", since)
    .order("last_inbound_at", { ascending: true })
    .limit(100);
  if (error) throw error;
  const rows = openOwnerReplies((convs ?? []) as OwnerReplyConversation[]);
  if (!rows.length) return [];

  const [{ data: msgs, error: msgError }, listings] = await Promise.all([
    supabase.from("wa_messages")
      .select("conversation_id,direction,content,created_at")
      .in("conversation_id", rows.map((r) => r.id))
      .order("created_at", { ascending: false })
      .limit(500),
    (async () => {
      const phones = rows.map((r) => normalizeRoPhone(r.phone_normalized)).filter((p): p is string => p !== null);
      const variants = [...new Set(phones.flatMap((p) => [p, p.slice(1), `0${p.slice(3)}`]))];
      if (!variants.length) return [] as Listing[];
      const { data, error: listingError } = await supabase.from("prospect_listings")
        .select("title,zone,price,currency,phone_normalized,contact_phone")
        .in("phone_normalized", variants)
        .order("created_at", { ascending: false })
        .limit(100);
      if (listingError) throw listingError;
      return (data ?? []) as Listing[];
    })(),
  ]);
  if (msgError) throw msgError;

  const lastByConv = new Map<string, LastMessage>();
  for (const m of (msgs ?? []) as LastMessage[]) {
    if (!lastByConv.has(m.conversation_id)) lastByConv.set(m.conversation_id, m);
  }
  const listingByPhone = new Map<string, Listing>();
  for (const l of listings) {
    const phone = normalizeRoPhone(l.phone_normalized || l.contact_phone);
    if (phone && !listingByPhone.has(phone)) listingByPhone.set(phone, l);
  }
  return rows.map((r) => ({
    ...r,
    lastMessage: lastByConv.get(r.id) ?? null,
    listing: listingByPhone.get(normalizeRoPhone(r.phone_normalized) ?? "") ?? null,
  }));
}

const fmt = (ms: number) =>
  new Date(ms).toLocaleString("ro-RO", { timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function OwnerRepliesPanel() {
  const query = useQuery({ queryKey: OWNER_REPLIES_QUERY_KEY, queryFn: fetchOwnerReplies, staleTime: 30_000, refetchInterval: 60_000 });
  if (query.isLoading) {
    return <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Se încarcă răspunsurile…</div>;
  }
  if (query.error) {
    return <p className="py-8 text-sm text-destructive">Răspunsurile nu s-au putut încărca. Reîncarcă pagina.</p>;
  }
  const rows = query.data ?? [];
  if (!rows.length) {
    return <p className="py-8 text-sm text-muted-foreground">Nicio conversație cu fereastra de 24 de ore deschisă acum.</p>;
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        {rows.length} {rows.length === 1 ? "conversație" : "conversații"} cu fereastra deschisă, cele care expiră primele primele.
      </p>
      {rows.map((r) => (
        <article key={r.id} className="rounded-lg border border-foreground/20 bg-card p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium">{r.wa_profile_name || r.listing?.title || "Proprietar"}</h3>
            {r.awaitingReply
              ? <Badge variant="destructive">așteaptă răspuns</Badge>
              : <Badge variant="outline">răspuns trimis</Badge>}
            <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" /> {remainingLabel(r.remainingMs)} · expiră {fmt(r.expiresAt)}
            </span>
          </div>
          {r.listing && (
            <p className="mt-1 text-xs text-muted-foreground">
              {[r.listing.zone, r.listing.price ? `${Number(r.listing.price).toLocaleString("ro-RO")} ${r.listing.currency ?? "€"}` : null].filter(Boolean).join(" · ")}
            </p>
          )}
          {r.lastMessage?.content && (
            <p className="mt-2 line-clamp-3 text-sm">
              <span className="text-muted-foreground">{r.lastMessage.direction === "inbound" ? "Proprietarul: " : "Noi: "}</span>
              {r.lastMessage.content}
            </p>
          )}
          <Button asChild variant="outline" size="sm" className="mt-3 min-h-[44px]">
            <Link to="/admin/hub-wa-conversations?view=whatsapp-threads" aria-label={`Deschide firul conversației cu ${r.wa_profile_name || "proprietarul"}`}>
              <MessageSquare className="mr-2 h-4 w-4" /> Deschide firul
            </Link>
          </Button>
        </article>
      ))}
    </div>
  );
}
