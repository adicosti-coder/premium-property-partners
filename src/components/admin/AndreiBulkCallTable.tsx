/**
 * Trimitere în masă către Andrei (WhatsApp) din „Flux proprietari”.
 * Doar proprietari privați confirmați, mobil 07…, status nou/revenire.
 * Canal principal: WhatsApp, prin contorul comun de prim contact
 * (maximum 10/zi pe toate căile, 09:00–19:00, o dată per proprietar).
 *
 * Redesign mobil (26 dec 2026, captura lui Adrian): carduri în loc de tabel,
 * taburi Eligibili/Blocați/Trimiși cu o singură definiție (contorul din tab
 * este lungimea listei afișate), bară cu capul rămas azi din contorul comun,
 * selecția oprită la cap, buton fix jos cu numărul selectat.
 * Căutare/filtrare (26 dec 2026): text liber fără diacritice + zonă + sursă,
 * contorii din taburi sunt lungimea listelor filtrate afișate.
 * Filtru Vânzare/Închiriere (26 dec 2026): comutator Toate/Vânzare/Închiriere
 * cu contori reali, aceeași definiție a tipului ca insigna de pe card.
 * Selecție pe cheia grupului (27 dec 2026, alerta Lovable): bifa pe
 * duplicatul vizibil sub filtru selectează grupul, nu id-ul primarului
 * afișat, deci proprietarul nu mai lipsește tăcut din lot.
 */
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ExternalLink, Loader2, MessageCircle, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  ANDREI_DAILY_CAP, ANDREI_FIRST_CONTACT_SOURCES, andreiCanSelectMore, andreiCapRemaining,
  andreiFilterActive, andreiFilterOptions, andreiIneligibleReason, andreiListingKind, andreiScenario,
  andreiTopSelectionKeys, bucharestDayStartIso, decodeHtmlEntities, filterAndreiRows, groupAndreiDuplicates,
  partitionAndreiRows, resolveAndreiChosen, sortAndreiRows, toRoE164, type AndreiListingKind, type AndreiRowGroup,
} from "@/lib/andreiBulkQueue";
import { twoStepTemplateParams, WA_OWNER_TWO_STEP_BODY } from "../../../supabase/functions/_shared/waOwnerOutreachTemplate";

interface Row {
  id: string;
  title: string | null;
  zone: string | null;
  rooms: number | null;
  price: number | null;
  surface: number | null;
  currency: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  phone_normalized: string | null;
  source_platform: string | null;
  source_url: string | null;
  created_at: string | null;
  lifecycle_status: string | null;
  seller_type: string | null;
  lead_score?: number | null;
  agency_suspicion_score?: number | null;
  owner_sentiment?: string | null;
  prospect_type?: string | null;
  category: string | null;
  tags: string[] | null;
  andrei_queued_at: string | null;
  andrei_call_after: string | null;
  outreach_status: string | null;
}

type TabKey = "eligible" | "blocked" | "sent";

const QK = ["andrei-bulk-queue-rows"];
const QK_CAP = ["andrei-bulk-cap-today"];
const fmtDate = (v: string) => new Date(v).toLocaleString("ro-RO", { timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Vechimea anunțului, scurt: „azi”, „ieri”, „acum 5 zile”. */
const ageLabel = (v?: string | null): string | null => {
  if (!v) return null;
  const days = Math.floor((Date.now() - new Date(v).getTime()) / 86_400_000);
  if (Number.isNaN(days) || days < 0) return null;
  return days === 0 ? "azi" : days === 1 ? "ieri" : `acum ${days} zile`;
};

/** Prețul cu unitatea corectă: închirierea are „/lună”, vânzarea nu. */
const priceLabel = (r: Row): string | null => {
  if (!r.price) return null;
  const unit = (r.currency || "EUR").toUpperCase() === "RON" ? "lei" : "€";
  const base = `${Math.round(r.price).toLocaleString("ro-RO")} ${unit}`;
  return andreiListingKind(r.category) === "închiriere" ? `${base}/lună` : base;
};

/** Textul exact al pasului 1 pentru un anunț, cu parametrii reali. */
const step1Text = (r: Row): string => {
  const [kind, zone] = twoStepTemplateParams(r);
  return WA_OWNER_TWO_STEP_BODY.replace("{{1}}", kind).replace("{{2}}", zone);
};

export default function AndreiBulkCallTable() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<TabKey>("eligible");
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"" | AndreiListingKind>("");
  const [zoneFilter, setZoneFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: QK,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("prospect_listings")
        .select("id,title,zone,rooms,price,surface:size,currency,contact_name,contact_phone,phone_normalized,source_platform,source_url,created_at,lifecycle_status,seller_type,category,tags,andrei_queued_at,andrei_call_after,outreach_status,lead_score,agency_suspicion_score,owner_sentiment,prospect_type")
        .eq("is_active", true).eq("seller_type", "privat").eq("do_not_call", false)
        .order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  // Capul rămas azi, aceeași definiție ca pe server (wa-outbound-enqueue):
  // trimise azi pe căile de prim contact + deja în coadă. Dacă citirea
  // eșuează, capul e „necunoscut” spus plain — poarta finală rămâne serverul.
  const { data: capRemaining = null } = useQuery({
    queryKey: QK_CAP,
    staleTime: 30_000,
    queryFn: async (): Promise<number | null> => {
      const dayStart = bucharestDayStartIso();
      const [{ count: sentToday, error: e1 }, { count: pendingFirst, error: e2 }] = await Promise.all([
        supabase.from("wa_outbound_queue").select("id", { count: "exact", head: true })
          .in("source", [...ANDREI_FIRST_CONTACT_SOURCES]).in("status", ["sent", "replied"]).gte("sent_at", dayStart),
        supabase.from("wa_outbound_queue").select("id", { count: "exact", head: true })
          .in("source", [...ANDREI_FIRST_CONTACT_SOURCES]).in("status", ["pending", "sending"]),
      ]);
      if (e1 || e2) return null;
      return andreiCapRemaining(sentToday ?? 0, pendingFirst ?? 0);
    },
  });

  // Căutare/filtrare peste rândurile încărcate; opțiunile poartă contorul real.
  const filter = { query, kind: kindFilter, zone: zoneFilter, source: sourceFilter };
  const filterActive = andreiFilterActive(filter);
  const filterOptions = useMemo(() => andreiFilterOptions(rows), [rows]);
  const visibleRows = useMemo(
    () => filterAndreiRows(rows, { query, kind: kindFilter, zone: zoneFilter, source: sourceFilter }),
    [rows, query, kindFilter, zoneFilter, sourceFilter],
  );

  // O singură definiție: taburile împart rândurile vizibile (filtrate), sortate
  // după scor/completitudine și grupate pe duplicate — contorul = cardurile afișate.
  const groups = useMemo(() => {
    const parts = partitionAndreiRows(visibleRows);
    return {
      eligible: groupAndreiDuplicates(sortAndreiRows(parts.eligible)),
      blocked: groupAndreiDuplicates(sortAndreiRows(parts.blocked)),
      sent: groupAndreiDuplicates(sortAndreiRows(parts.sent)),
    } satisfies Record<TabKey, AndreiRowGroup<Row>[]>;
  }, [visibleRows]);

  // Selecția e pe cheia grupului și rămâne valabilă și dacă filtrul ascunde
  // un card selectat sau arată duplicatul în locul primarului: numărul din
  // bară și lista din dialog o arată întreagă, nimic nu pleacă tăcut.
  const chosen = useMemo(() => resolveAndreiChosen(rows, selected), [rows, selected]);
  const canSelectMore = andreiCanSelectMore(chosen.length, capRemaining);
  const selectLimit = capRemaining === null ? groups.eligible.length : Math.min(capRemaining, groups.eligible.length);

  const toggle = (groupKey: string, on: boolean) => {
    if (on && !canSelectMore) {
      toast.info(`Capul de azi e atins (${ANDREI_DAILY_CAP}/zi pe toate căile). Restul rămâne pentru mâine.`);
      return;
    }
    setSelected((prev) => { const n = new Set(prev); if (on) n.add(groupKey); else n.delete(groupKey); return n; });
  };
  const selectTop = () => setSelected(andreiTopSelectionKeys(groups.eligible, selectLimit));
  const clearFilters = () => { setQuery(""); setKindFilter(""); setZoneFilter(""); setSourceFilter(""); };

  const scenarios = [...new Set(chosen.map((r) => andreiScenario(r.category)))];
  const chosenKinds = [...new Set(chosen.map((r) => andreiListingKind(r.category)))];

  const confirm = async () => {
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("andrei-bulk-queue", {
        body: { prospect_ids: chosen.map((r) => r.id), channel: "whatsapp", scenario: scenarios.join(" / ") },
      });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const details = ctx ? await ctx.text().catch(() => "") : "";
        throw new Error(details || error.message);
      }
      const skipped = (data?.skipped ?? []).length;
      const fb = data?.voice_fallback ?? 0;
      toast.success(`${data?.whatsapp ?? 0} proprietari trimiși pe WhatsApp`, {
        description: [fb ? `${fb} fără WhatsApp livrat → sunați de Andrei (fallback)` : null, skipped ? `${skipped} săriți (deja contactați sau neeligibili)` : null].filter(Boolean).join(" · ") || "Mesajele pleacă acum prin WhatsApp.",
      });
      setOpen(false);
      setSelected(new Set());
      await Promise.all([qc.invalidateQueries({ queryKey: QK }), qc.invalidateQueries({ queryKey: QK_CAP })]);
    } catch (e) {
      toast.error("Trimiterea către Andrei a eșuat", { description: (e as Error).message });
    } finally {
      setSending(false);
    }
  };

  const tabs: { key: TabKey; label: string }[] = [
    { key: "eligible", label: `Eligibili (${groups.eligible.length})` },
    { key: "blocked", label: `Blocați (${groups.blocked.length})` },
    { key: "sent", label: `Trimiși (${groups.sent.length})` },
  ];

  const renderCard = (group: AndreiRowGroup<Row>) => {
    const r = group.primary;
    const reason = andreiIneligibleReason(r);
    const kind = andreiListingKind(r.category);
    const isSelected = selected.has(group.key) && !reason;
    const facts = [
      r.zone ? decodeHtmlEntities(r.zone) : "zonă necunoscută",
      r.rooms ? `${r.rooms} cam.` : null,
      r.surface ? `${Math.round(r.surface)} mp` : null,
      priceLabel(r),
      ageLabel(r.created_at),
    ].filter(Boolean).join(" · ");
    return (
      <li key={group.key} className={`rounded-lg border p-3 ${isSelected ? "border-primary bg-primary/5" : "border-border"}`}>
        <div className="flex items-start gap-3">
          <Checkbox
            aria-label={`Selectează ${decodeHtmlEntities(r.title) || "anunțul"}`}
            disabled={!!reason || (!isSelected && !canSelectMore)}
            checked={isSelected}
            onCheckedChange={(v) => toggle(group.key, v === true)}
            className="mt-1 h-6 w-6 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="line-clamp-2 font-medium leading-snug">{decodeHtmlEntities(r.title) || "Fără titlu"}</div>
            <div className="mt-1 text-sm text-muted-foreground">{facts}</div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge variant={kind === "închiriere" ? "secondary" : "default"}>{kind === "închiriere" ? "Închiriere" : "Vânzare"}</Badge>
              {r.lead_score != null && <Badge variant="outline">Scor {Math.round(r.lead_score)}</Badge>}
              {group.duplicates.length > 0 && <Badge variant="outline">+{group.duplicates.length} duplicate</Badge>}
              {reason === "Trimis la Andrei" ? (
                <Badge variant="secondary">{r.lifecycle_status === "calling" ? "În curs de apelare" : r.andrei_call_after ? `Apel fallback · ${fmtDate(r.andrei_call_after)}` : "Trimis la Andrei"}</Badge>
              ) : reason ? <Badge variant="outline">{reason}</Badge> : <Badge>Eligibil</Badge>}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="tabular-nums">{r.phone_normalized || r.contact_phone || "fără telefon"}</span>
              {r.source_url ? (
                <a href={r.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
                  {r.source_platform || "sursă"} <ExternalLink className="h-3 w-3" />
                </a>
              ) : r.source_platform ? <span>{r.source_platform}</span> : null}
            </div>
          </div>
        </div>
      </li>
    );
  };

  return (
    <Card>
      <CardHeader className="space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><MessageCircle className="h-4 w-4 text-primary" /> Andrei · WhatsApp</CardTitle>
        <CardDescription>
          Proprietari privați verificați. Canal principal: <strong>WhatsApp</strong>, prin contorul comun de prim contact
          (maximum 10/zi pe toate căile, 09:00–19:00, o dată per proprietar, prag agenție 85).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 pb-24 sm:pb-6">
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Caută titlu, zonă, sursă, nume sau telefon…"
              aria-label="Caută proprietari" className="min-h-[48px] pl-9 pr-10 text-base"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Șterge căutarea"
                className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-border p-1" role="group" aria-label="Filtrează după tipul anunțului">
            {([
              { value: "" as const, label: `Toate (${rows.length})` },
              ...filterOptions.kinds.map((k) => ({ value: k.value, label: `${k.label} (${k.count})` })),
            ]).map((opt) => (
              <button
                key={opt.value || "toate"} type="button" aria-pressed={kindFilter === opt.value}
                onClick={() => setKindFilter(opt.value)}
                className={`min-h-[44px] rounded-md px-2 text-sm font-medium ${kindFilter === opt.value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)} aria-label="Filtrează după zonă"
              className="min-h-[48px] w-full rounded-md border border-input bg-background px-2 text-sm">
              <option value="">Toate zonele ({rows.length})</option>
              {filterOptions.zones.map((z) => (
                <option key={z.value} value={z.value}>{z.label} ({z.count})</option>
              ))}
            </select>
            <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} aria-label="Filtrează după sursă"
              className="min-h-[48px] w-full rounded-md border border-input bg-background px-2 text-sm">
              <option value="">Toate sursele ({rows.length})</option>
              {filterOptions.sources.map((src) => (
                <option key={src.value} value={src.value}>{src.label} ({src.count})</option>
              ))}
            </select>
          </div>
          {filterActive && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
              <span>Afișați <strong className="text-foreground">{visibleRows.length}</strong> din {rows.length}</span>
              <Button variant="outline" size="sm" className="min-h-[40px]" onClick={clearFilters}>
                <X className="mr-1 h-3.5 w-3.5" /> Șterge filtrele
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border px-3 py-2 text-sm" aria-live="polite">
          <span>Selectați <strong>{chosen.length}</strong></span>
          <span aria-hidden="true">·</span>
          <span>{capRemaining === null
            ? `Cap rămas azi: necunoscut (max ${ANDREI_DAILY_CAP}/zi)`
            : `Cap rămas azi: ${capRemaining}/${ANDREI_DAILY_CAP}`}</span>
          <span aria-hidden="true">·</span>
          <span>Fereastră 09:00–19:00</span>
          {tab === "eligible" && groups.eligible.length > 0 && (
            <Button variant="outline" size="sm" className="ml-auto min-h-[40px]" onClick={selectTop} disabled={selectLimit === 0}>
              Selectează primii {selectLimit}
            </Button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-lg border border-border p-1" role="tablist" aria-label="Proprietari după stare">
          {tabs.map((t) => (
            <button
              key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={`min-h-[44px] rounded-md px-2 text-sm font-medium ${tab === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Se încarcă anunțurile…</div>
        ) : error ? (
          <p className="py-6 text-sm text-destructive">Nu am putut încărca anunțurile: {(error as Error).message}</p>
        ) : groups[tab].length === 0 ? (
          <div className="space-y-2 py-6 text-sm text-muted-foreground">
            <p>{filterActive
              ? "Niciun proprietar nu corespunde căutării/filtrelor în acest tab."
              : tab === "eligible" ? "Niciun proprietar eligibil acum." : tab === "blocked" ? "Niciun proprietar blocat." : "Niciun proprietar trimis încă."}</p>
            {filterActive && (
              <Button variant="outline" size="sm" className="min-h-[40px]" onClick={clearFilters}>Șterge filtrele</Button>
            )}
          </div>
        ) : (
          <ul className="space-y-2">{groups[tab].map(renderCard)}</ul>
        )}
      </CardContent>

      <div className="sticky bottom-0 border-t border-border bg-background/95 p-3 backdrop-blur">
        <Button onClick={() => setOpen(true)} disabled={chosen.length === 0} className="min-h-[52px] w-full gap-2 text-base">
          <MessageCircle className="h-5 w-5" />
          {chosen.length ? `Trimite ${chosen.length} proprietari` : "Trimite proprietari"}
        </Button>
      </div>

      <Dialog open={open} onOpenChange={(v) => !sending && setOpen(v)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Trimiți {chosen.length} proprietari către Andrei pe WhatsApp?</DialogTitle>
            <DialogDescription>
              Fiecare proprietar primește un singur mesaj WhatsApp (pasul 1), în limita contorului comun de prim contact
              (maximum 10/zi pe toate căile, 09:00–19:00). Ce depășește capul de azi este sărit, nu trimis.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {chosenKinds.map((kind) => (
              <div key={kind} className="rounded-md border border-border p-2 text-sm">
                <div className="mb-1 font-medium">Textul exact — {kind}:</div>
                <p className="text-muted-foreground">{step1Text(chosen.find((r) => andreiListingKind(r.category) === kind)!)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Zona se completează din anunțul fiecărui proprietar.</p>
              </div>
            ))}
          </div>
          <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-border p-2 text-sm">
            {chosen.map((r) => (
              <li key={r.id} className="flex justify-between gap-3">
                <span className="truncate">{r.contact_name || decodeHtmlEntities(r.title) || "Proprietar"}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{toRoE164(r.phone_normalized || r.contact_phone)}</span>
              </li>
            ))}
          </ul>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={sending} className="min-h-[48px]">Renunță</Button>
            <Button onClick={confirm} disabled={sending || chosen.length === 0} className="min-h-[48px] gap-2">
              {sending && <Loader2 className="h-4 w-4 animate-spin" />} Confirmă trimiterea
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
