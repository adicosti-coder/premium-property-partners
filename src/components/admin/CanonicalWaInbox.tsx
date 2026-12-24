import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Clock, Loader2, MessageSquare, Send } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { remainingLabel } from "@/lib/ownerReplies";
import { normalizeRoPhone } from "@/lib/ownerOutreachTemplates";
import {
  buildInboxRow, canSendApprovedStep2, filterInboxRows, inboxStateLabel,
  sortInboxRows, type InboxConversation, type InboxDecision, type InboxFilter,
  type InboxFlowState, type InboxListing, type InboxRow,
} from "@/lib/waCanonicalInbox";
import {
  TWO_STEP_BUTTONS, ownerOutreachPreviewUrl, twoStepSecondMessage,
} from "../../../supabase/functions/_shared/waOwnerOutreachTemplate";

export const CANONICAL_INBOX_QUERY_KEY = ["wa-hub", "canonical-inbox"] as const;

const LISTING_COLS =
  "id,title,zone,location,category,price,currency,source_url,short_code,phone_normalized,contact_phone";

/**
 * Inbox canonic: proprietari și clienți în aceeași listă, cu starea
 * fluxului și timpul rămas din fereastra de 24 de ore. Înlocuiește nevoia
 * de a căuta conversația în cele 4 ecrane vechi; ele rămân instrumente.
 */
export async function fetchCanonicalInbox(): Promise<InboxRow[]> {
  const { data: convs, error } = await supabase
    .from("wa_conversations")
    .select("id,phone_normalized,wa_profile_name,status,handoff_reason,prospect_id,last_inbound_at,last_outbound_at,window_expires_at")
    .order("last_inbound_at", { ascending: false, nullsFirst: false })
    .limit(200);
  if (error) throw error;
  const conversations = (convs ?? []) as InboxConversation[];
  if (!conversations.length) return [];

  const phones = conversations
    .map((c) => normalizeRoPhone(c.phone_normalized))
    .filter((p): p is string => p !== null);
  const variants = [...new Set(phones.flatMap((p) => [p, p.slice(1), `0${p.slice(3)}`]))];
  const prospectIds = [...new Set(conversations.map((c) => c.prospect_id).filter(Boolean))] as string[];

  const [msgs, listingsById, listingsByPhone, flows, decisions] = await Promise.all([
    supabase.from("wa_messages")
      .select("conversation_id,direction,content,created_at")
      .in("conversation_id", conversations.map((c) => c.id))
      .order("created_at", { ascending: false })
      .limit(1000),
    prospectIds.length
      ? supabase.from("prospect_listings").select(LISTING_COLS).in("id", prospectIds)
      : Promise.resolve({ data: [] as InboxListing[], error: null }),
    variants.length
      ? supabase.from("prospect_listings").select(LISTING_COLS)
        .in("phone_normalized", variants)
        .order("created_at", { ascending: false })
        .limit(200)
      : Promise.resolve({ data: [] as InboxListing[], error: null }),
    // Mașina de stări: tolerată absentă înainte de migrare.
    (async () => {
      if (!variants.length) return [] as InboxFlowState[];
      const { data, error: flowError } = await supabase.from("owner_flow_state" as never)
        .select("phone_normalized,state,owner_corrected_zone,listing_zone,prospect_listing_id")
        .in("phone_normalized", variants);
      return flowError ? [] : ((data ?? []) as unknown as InboxFlowState[]);
    })(),
    (async () => {
      const { data, error: decisionError } = await supabase.from("wa_decision_log" as never)
        .select("conversation_id,decision,reason_ro,auto_kind,buttons_sent,created_at")
        .in("conversation_id", conversations.map((c) => c.id))
        .order("created_at", { ascending: false })
        .limit(400);
      return decisionError ? [] : ((data ?? []) as unknown as InboxDecision[]);
    })(),
  ]);
  if (msgs.error) throw msgs.error;

  const lastByConv = new Map<string, InboxRow["lastMessage"]>();
  for (const m of msgs.data ?? []) {
    if (!lastByConv.has(m.conversation_id)) lastByConv.set(m.conversation_id, m);
  }
  const listingById = new Map<string, InboxListing>();
  for (const l of (listingsById.data ?? []) as InboxListing[]) listingById.set(l.id, l);
  const listingByPhone = new Map<string, InboxListing>();
  for (const l of (listingsByPhone.data ?? []) as InboxListing[]) {
    const phone = normalizeRoPhone(l.phone_normalized || l.contact_phone);
    if (phone && !listingByPhone.has(phone)) listingByPhone.set(phone, l);
  }
  const flowByPhone = new Map<string, InboxFlowState>();
  for (const f of flows) {
    const phone = normalizeRoPhone(f.phone_normalized);
    if (phone && !flowByPhone.has(phone)) flowByPhone.set(phone, f);
  }
  const decisionByConv = new Map<string, InboxDecision>();
  for (const d of decisions) {
    if (!decisionByConv.has(d.conversation_id)) decisionByConv.set(d.conversation_id, d);
  }

  const now = Date.now();
  return sortInboxRows(conversations.map((conversation) => {
    const phone = normalizeRoPhone(conversation.phone_normalized) ?? "";
    return buildInboxRow({
      conversation,
      listing: (conversation.prospect_id ? listingById.get(conversation.prospect_id) : undefined)
        ?? listingByPhone.get(phone) ?? null,
      flow: flowByPhone.get(phone) ?? null,
      lastDecision: decisionByConv.get(conversation.id) ?? null,
      lastMessage: lastByConv.get(conversation.id) ?? null,
      now,
    });
  }));
}

const fmt = (ms: number) =>
  new Date(ms).toLocaleString("ro-RO", {
    timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });

const FILTERS: { id: InboxFilter; label: string }[] = [
  { id: "toate", label: "Toate" },
  { id: "proprietari", label: "Proprietari" },
  { id: "clienti", label: "Clienți" },
];

export default function CanonicalWaInbox() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<InboxFilter>("toate");
  const [search, setSearch] = useState("");
  const [step2Row, setStep2Row] = useState<InboxRow | null>(null);
  const [sending, setSending] = useState(false);
  const query = useQuery({
    queryKey: CANONICAL_INBOX_QUERY_KEY,
    queryFn: fetchCanonicalInbox,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const rows = useMemo(() => query.data ?? [], [query.data]);
  const counts = useMemo(() => ({
    toate: rows.length,
    proprietari: rows.filter((r) => r.audience === "proprietar").length,
    clienti: rows.filter((r) => r.audience === "client").length,
  }), [rows]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = filterInboxRows(rows, filter);
    if (!q) return base;
    return base.filter((r) =>
      [r.conversation.wa_profile_name, r.conversation.phone_normalized, r.listing?.title, r.listing?.zone]
        .some((v) => (v ?? "").toLowerCase().includes(q)));
  }, [rows, filter, search]);

  // Textul exact aprobat + linkul de previzualizare + butoanele exacte,
  // din modulul comun — niciodată rescrise aici.
  const step2PreviewUrl = step2Row?.listing ? ownerOutreachPreviewUrl(step2Row.listing) : "";
  const step2Text = step2Row ? twoStepSecondMessage(step2PreviewUrl) : "";

  const sendStep2 = async () => {
    if (!step2Row) return;
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("wa-andrei-send", {
        body: {
          conversation_id: step2Row.conversation.id,
          manual: true,
          auto_kind: "owner_two_step2",
          text: step2Text,
          buttons: TWO_STEP_BUTTONS.map((b) => ({ id: b.id, title: b.title })),
        },
      });
      if (error || (data as { error?: string } | null)?.error) {
        throw new Error((data as { error?: string } | null)?.error || error?.message || "Trimitere eșuată");
      }
      toast({ title: "Pasul 2 aprobat a fost trimis", description: "Cu butoanele DA, publicați / Am o întrebare / Nu doresc." });
      setStep2Row(null);
      void qc.invalidateQueries({ queryKey: CANONICAL_INBOX_QUERY_KEY });
    } catch (e) {
      toast({ variant: "destructive", title: "Pasul 2 nu a plecat", description: (e as Error).message });
    } finally {
      setSending(false);
    }
  };

  if (query.isLoading) {
    return <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Se încarcă inboxul…</div>;
  }
  if (query.error) {
    return <p className="py-8 text-sm text-destructive">Inboxul nu s-a putut încărca. Reîncarcă pagina.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex gap-1.5" role="group" aria-label="Filtru inbox">
          {FILTERS.map((f) => (
            <Button
              key={f.id}
              size="sm"
              variant={filter === f.id ? "default" : "outline"}
              className="min-h-11 text-xs"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
            >
              {f.label} <span className="ml-1 opacity-70">{counts[f.id]}</span>
            </Button>
          ))}
        </div>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Caută nume, telefon, anunț sau zonă…"
          aria-label="Caută în inbox"
          className="h-11 sm:ml-auto sm:max-w-xs"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Cine așteaptă răspuns cu fereastra de 24 de ore deschisă e primul, în ordinea expirării.
      </p>
      {shown.length === 0 ? (
        <p className="py-8 text-sm text-muted-foreground">Nicio conversație în filtrul ales.</p>
      ) : (
        <div className="space-y-2">
          {shown.map((r) => (
            <article key={r.conversation.id} className="rounded-lg border border-foreground/20 bg-card p-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-medium">
                  {r.conversation.wa_profile_name || r.listing?.title || (r.audience === "proprietar" ? "Proprietar" : "Client")}
                </h3>
                <Badge variant={r.audience === "proprietar" ? "default" : "outline"}>
                  {r.audience === "proprietar" ? "Proprietar" : "Client"}
                </Badge>
                <Badge variant="outline">{inboxStateLabel(r)}</Badge>
                {r.windowOpen && r.awaitingReply && <Badge variant="destructive">așteaptă răspuns</Badge>}
                <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  {r.windowOpen && r.remainingMs !== null && r.expiresAt !== null
                    ? `${remainingLabel(r.remainingMs)} · expiră ${fmt(r.expiresAt)}`
                    : "fereastră închisă"}
                </span>
              </div>
              {(r.listing || r.flow?.owner_corrected_zone) && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {[
                    r.flow?.owner_corrected_zone
                      ? `zona corectată de proprietar: ${r.flow.owner_corrected_zone}`
                      : r.listing?.zone,
                    r.listing?.price
                      ? `${Number(r.listing.price).toLocaleString("ro-RO")} ${r.listing.currency ?? "€"}`
                      : null,
                    r.listing?.title,
                  ].filter(Boolean).join(" · ")}
                </p>
              )}
              {r.lastMessage?.content && (
                <p className="mt-2 line-clamp-3 text-sm">
                  <span className="text-muted-foreground">
                    {r.lastMessage.direction === "inbound"
                      ? (r.audience === "proprietar" ? "Proprietarul: " : "Clientul: ")
                      : "Noi: "}
                  </span>
                  {r.lastMessage.content}
                </p>
              )}
              {r.lastDecision && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Ultima decizie: {r.lastDecision.decision === "blocked" ? "blocat" : r.lastDecision.decision === "sent" ? "trimis" : r.lastDecision.decision}
                  {r.lastDecision.auto_kind ? ` · ${r.lastDecision.auto_kind}` : ""}
                  {r.lastDecision.buttons_sent?.length
                    ? ` · butoane: ${r.lastDecision.buttons_sent.map((b) => b.title).filter(Boolean).join(" / ")}`
                    : ""}
                  {r.lastDecision.decision === "blocked" ? ` — ${r.lastDecision.reason_ro}` : ""}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm" className="min-h-[44px]">
                  <Link
                    to={`/admin/hub-whatsapp?section=instrumente&view=whatsapp-threads&conversation=${r.conversation.id}`}
                    aria-label={`Deschide firul conversației cu ${r.conversation.wa_profile_name || "contactul"}`}
                  >
                    <MessageSquare className="mr-2 h-4 w-4" /> Deschide firul
                  </Link>
                </Button>
                {canSendApprovedStep2(r) && (
                  <Button size="sm" className="min-h-[44px]" onClick={() => setStep2Row(r)}>
                    <Send className="mr-2 h-4 w-4" /> Trimite pasul 2 aprobat
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={!!step2Row} onOpenChange={(o) => !o && setStep2Row(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Trimiți pasul 2 aprobat?</DialogTitle>
            <DialogDescription>
              Mesajul de mai jos pleacă acum pe WhatsApp către proprietar, cu cele trei butoane.
              Nu se trimite nimic altceva și nu se repetă dacă a plecat deja.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <p className="whitespace-pre-wrap rounded-lg border border-foreground/20 bg-card p-3 text-sm">{step2Text}</p>
            <div className="flex flex-wrap gap-1.5" aria-label="Butoanele mesajului">
              {TWO_STEP_BUTTONS.map((b) => (
                <Badge key={b.id} variant="outline">{b.title}</Badge>
              ))}
            </div>
            {step2PreviewUrl && (
              <p className="break-all text-xs text-muted-foreground">
                Link de previzualizare:{" "}
                <a href={step2PreviewUrl} target="_blank" rel="noreferrer" className="underline">{step2PreviewUrl}</a>
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" className="min-h-12" onClick={() => setStep2Row(null)}>Renunță</Button>
            <Button className="min-h-12" disabled={sending} onClick={() => void sendStep2()}>
              {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Da, trimite pasul 2
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
