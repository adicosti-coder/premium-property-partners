import { SourceLink } from "@/components/admin/shared/SourceLink";
import { GoogleMapButton } from "@/components/maps/GoogleMapEmbed";
import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, RefreshCw, CheckCircle2, AlertTriangle, ExternalLink, CalendarX } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchOwnerNeedsPhone, fetchOwnerReview, fetchOwnerToClassify, OWNER_FLOW_QUERY_KEY } from "@/lib/ownerFlowData";
import { detectListingTransaction, isWhatsappCapable, normalizeRoPhone } from "@/lib/ownerOutreachTemplates";
import { MarkAsAgencyButton } from "@/components/admin/MarkAsAgencyButton";
import OwnerQueueViews from "@/components/admin/OwnerQueueViews";
import { useConfirmAction } from "@/components/admin/shared/useConfirmAction";
import {
  confirmProspectPrivate, dismissProspect, isAgencyOverrideError,
  restoreProspect, undoConfirmProspectPrivate, updateProspectPhone,
} from "@/lib/prospectDecision";

interface QualityAnalysis {
  quality_score?: number;
  condition?: string;
  finishes?: string;
  furnishing?: string;
  hotel_readiness?: number;
  renovation_needed?: boolean;
  estimated_refresh_cost_eur?: number | null;
  highlights?: string[];
  red_flags?: string[];
  reasoning?: string;
}

interface TriageRow {
  id: string;
  title: string | null;
  source_url: string | null;
  source_platform: string | null;
  zone: string | null;
  location: string | null;
  price: number | null;
  contact_phone: string | null;
  phone_normalized: string | null;
  prospect_type: string | null;
  lifecycle_status: string | null;
  rejection_reason: string | null;
  score: number | null;
  lead_score: number | null;
  images: string[] | null;
  quality_score: number | null;
  quality_analysis: QualityAnalysis | null;
  quality_analyzed_at: string | null;
  scraped_at: string | null;
  created_at: string;
  description: string | null;
  category: string | null;
  currency: string | null;
  ai_score_breakdown: unknown;
  review_block_code?: string | null;
  review_block_label?: string | null;
}

export default function ProspectTriageQueue({ filter }: { filter?: "needs-phone" | "to-classify" } = {}) {
  const needsPhone = filter === "needs-phone";
  const toClassify = filter === "to-classify";
  const queueKey = needsPhone ? "needs-phone" : toClassify ? "to-classify" : "review";
  const queryClient = useQueryClient();
  const reviewQuery = useQuery({
    queryKey: [...OWNER_FLOW_QUERY_KEY, queueKey],
    queryFn: async () => (await (needsPhone ? fetchOwnerNeedsPhone() : toClassify ? fetchOwnerToClassify() : fetchOwnerReview())) as unknown as TriageRow[],
    staleTime: 30_000,
  });
  const rows = reviewQuery.data ?? [];
  const loading = reviewQuery.isFetching;
  const loadError = reviewQuery.error ? (reviewQuery.error instanceof Error ? reviewQuery.error.message : String(reviewQuery.error)) : null;
  const setRows = (update: (prev: TriageRow[]) => TriageRow[]) =>
    queryClient.setQueryData<TriageRow[]>([...OWNER_FLOW_QUERY_KEY, queueKey], (prev) => update(prev ?? []));
  const load = () => { void reviewQuery.refetch(); };
  const [actingId, setActingId] = useState<string | null>(null);
  const [visionId, setVisionId] = useState<string | null>(null);
  const [manualPhone, setManualPhone] = useState<Record<string, string>>({});
  const [savingPhoneId, setSavingPhoneId] = useState<string | null>(null);
  const confirm = useConfirmAction();

  /** Telefon adăugat manual — deblochează pasul 3 (Contactează) pentru anunțurile fără număr. */
  const saveManualPhone = async (row: TriageRow) => {
    const raw = (manualPhone[row.id] || "").trim();
    const normalized = normalizeRoPhone(raw);
    if (!normalized || !isWhatsappCapable(normalized)) {
      toast({
        title: "Număr invalid",
        description: "Scrie un număr de mobil românesc, ex: 0722 123 456. Fixul nu poate primi mesajul WhatsApp.",
        variant: "destructive",
      });
      return;
    }
    setSavingPhoneId(row.id);
    try {
      // Calea unică: RPC-ul auditat din Triere anulează trimiterile către
      // vechiul număr și reevaluează eligibilitatea, fără trimitere automată.
      const r = await updateProspectPhone(row.id, normalized);
      const cancelled = Number(r.cancelled_wa ?? 0) + Number(r.cancelled_owner_outreach ?? 0)
        + Number(r.cancelled_calls ?? 0);
      setRows(prev => needsPhone
        ? prev.filter(r => r.id !== row.id)
        : prev.map(r => (r.id === row.id
          ? { ...r, contact_phone: normalized, phone_normalized: normalized }
          : r)));
      setManualPhone(prev => ({ ...prev, [row.id]: "" }));
      queryClient.invalidateQueries({ queryKey: OWNER_FLOW_QUERY_KEY });
      toast({
        title: "Telefon salvat",
        description: `${normalized} — anunțul poate fi contactat.${cancelled ? ` Am anulat ${cancelled} ${cancelled === 1 ? "programare" : "programări"} către vechiul număr.` : ""} Nu s-a trimis niciun mesaj automat.`,
      });
    } catch (e: any) {
      toast({ title: "Eroare salvare telefon", description: e.message ?? String(e), variant: "destructive" });
    } finally {
      setSavingPhoneId(null);
    }
  };

  const runVision = async (row: TriageRow) => {
    setVisionId(row.id);
    try {
      const { data, error } = await supabase.functions.invoke("property-vision-score", {
        body: { prospect_id: row.id, force: true },
      });
      if (error) throw error;
      const res = data as { quality_score?: number; analysis?: QualityAnalysis; error?: string };
      if (res?.error) {
        toast({
          title: "Analiza pozelor nu a reușit",
          description: res.error === "no_usable_images"
            ? "Anunțul nu are poze salvate."
            : res.error,
          variant: "destructive",
        });
        return;
      }
      setRows((prev) => prev.map((r) => r.id === row.id
        ? {
            ...r,
            quality_score: res?.quality_score ?? r.quality_score,
            quality_analysis: res?.analysis ?? r.quality_analysis,
            quality_analyzed_at: new Date().toISOString(),
          }
        : r));
      toast({ title: "Poze analizate", description: `Scor calitate: ${res?.quality_score ?? "—"}/100` });
    } catch (e: any) {
      toast({ title: "Eroare analiză poze", description: e.message ?? String(e), variant: "destructive" });
    } finally {
      setVisionId(null);
    }
  };

  /**
   * Confirmarea proprietarului trece DOAR prin RPC-ul auditat din Triere
   * (calea unică, 18 decembrie 2026): audit, undo exact, curățarea listei de
   * agenții și a marcajului de agenție. Confirmarea nu trimite nimic singură;
   * primul mesaj pleacă prin automatizare, în regulile aprobate
   * (proprietar verificat, complet, scor peste 60, cap 10/zi pe toate
   * căile, 09:00–19:00, o dată per proprietar).
   */
  const approve = async (row: TriageRow, overrideAgency = false) => {
    setActingId(row.id);
    try {
      const r = await confirmProspectPrivate(row.id, overrideAgency);
      queryClient.invalidateQueries({ queryKey: OWNER_FLOW_QUERY_KEY });
      const unblocked = Number(r.siblings_unblocked ?? 0);
      toast({
        title: "Proprietar confirmat",
        description: [
          (row.lead_score ?? 0) > 60
            ? "Primul mesaj poate pleca automat în fereastra 09:00–19:00, în capul comun de 10/zi, dacă anunțul e complet și numărul n-a mai fost contactat."
            : "Scor de 60 sau mai mic: nu pleacă mesaj automat.",
          r.blocklist_removed ? "Numărul a fost scos din lista de agenții." : "",
          unblocked > 0 ? `Am deblocat încă ${unblocked} ${unblocked === 1 ? "anunț" : "anunțuri"} cu același număr.` : "",
        ].filter(Boolean).join(" "),
        action: (
          <ToastAction altText="Anulează confirmarea" onClick={() => { void undoApprove(row); }}>
            Anulează
          </ToastAction>
        ),
        duration: 10000,
      });
      setRows(prev => prev.filter(r2 => r2.id !== row.id));
    } catch (e: any) {
      // Marcaj de agenție: confirmarea separată, ca în Triere. Refuzul pentru
      // cuvinte de agenție în titlu/nume rămâne definitiv (fără override).
      if (!overrideAgency && isAgencyOverrideError(e?.message)) {
        setActingId(null);
        confirm.ask({
          title: "Anunțul e marcat ca agenție",
          description: "Confirmi separat că ai verificat că e proprietarul? Dacă e agenție, nu trebuie să primească niciodată mesaje; confirmarea scoate numărul din lista de agenții.",
          confirmLabel: "Am verificat, e proprietarul",
          onConfirm: () => { void approve(row, true); },
        });
        return;
      }
      toast({ title: "Eroare aprobare", description: e.message, variant: "destructive" });
    } finally {
      setActingId(null);
    }
  };

  const undoApprove = async (row: TriageRow) => {
    try {
      await undoConfirmProspectPrivate(row.id);
      toast({ title: "Confirmarea a fost anulată", description: "Anunțul și numărul au revenit exact cum erau." });
      queryClient.invalidateQueries({ queryKey: OWNER_FLOW_QUERY_KEY });
      void load();
    } catch (e: any) {
      toast({ title: "Confirmarea nu a putut fi anulată", description: e.message, variant: "destructive" });
    }
  };

  const undoExpire = async (row: TriageRow) => {
    try {
      await restoreProspect(row.id);
      toast({ title: "Marcajul de expirat a fost anulat", description: "Anunțul a revenit în coada de verificare, exact cum era." });
      queryClient.invalidateQueries({ queryKey: OWNER_FLOW_QUERY_KEY });
      void load();
    } catch (e: any) {
      toast({ title: "Marcajul nu a putut fi anulat", description: e.message, variant: "destructive" });
    }
  };

  /**
   * „Marchează expirat” pentru anunțurile vechi/inactive din coada de
   * verificare (cererea Adrian, 22 decembrie 2026): aceeași cale auditată
   * ca în Triere — anunțul devine inactiv + expirat, trimiterile programate
   * se anulează, starea anterioară se păstrează pentru undo, nimic nu se
   * șterge definitiv.
   */
  const expire = (row: TriageRow) => {
    confirm.ask({
      title: "Marchezi anunțul ca expirat?",
      description: "Anunțul devine inactiv, iese din coada de verificare, trimiterile programate se anulează și nu primește mesaje. Nu se șterge nimic definitiv: se poate anula din mesaj sau din Triere anunțuri.",
      confirmLabel: "Marchează expirat",
      onConfirm: () => { void doExpire(row); },
    });
  };

  const doExpire = async (row: TriageRow) => {
    setActingId(row.id);
    try {
      const r = await dismissProspect(row.id, "expired");
      const cancelled = Number(r.cancelled_wa ?? 0) + Number(r.cancelled_owner_outreach ?? 0)
        + Number(r.cancelled_calls ?? 0);
      queryClient.invalidateQueries({ queryKey: OWNER_FLOW_QUERY_KEY });
      toast({
        title: "Marcat ca expirat",
        description: cancelled
          ? `Am anulat ${cancelled} ${cancelled === 1 ? "trimitere programată" : "trimiteri programate"}.`
          : "Nu avea trimiteri programate.",
        action: (
          <ToastAction altText="Anulează marcajul de expirat" onClick={() => { void undoExpire(row); }}>
            Anulează
          </ToastAction>
        ),
        duration: 10000,
      });
      setRows(prev => prev.filter(r2 => r2.id !== row.id));
    } catch (e: any) {
      toast({ title: "Anunțul nu a fost marcat ca expirat", description: e.message, variant: "destructive" });
    } finally {
      setActingId(null);
    }
  };

  return (
    <section className="space-y-3">
      {confirm.dialog}
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-primary" />
            {needsPhone ? "Necesită telefon" : toClassify ? "De clasificat" : "Proprietari de verificat"}
            <Badge variant="outline" className="ml-1">{reviewQuery.isPending ? "…" : rows.length}</Badge>
          </CardTitle>
          <CardDescription>
            {needsPhone
              ? "Fără telefon valid, ≤ 30 de zile, ordonate după scor — adaugă numărul manual"
              : toClassify
                ? "Noi, cu telefon, încă neclasificate — clasificarea automată rulează la 20 de minute"
                : `${rows.filter(r => !r.review_block_code).length} decizii reale · ${rows.filter(r => r.review_block_code).length} blocate (motivul afișat pe anunț)`}
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading} className="min-h-12 min-w-12 border-foreground/30 bg-secondary" aria-label={needsPhone ? "Reîncarcă lista fără telefon" : toClassify ? "Reîncarcă lista de clasificat" : "Reîncarcă proprietarii de verificat"}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </Button>
      </CardHeader>
      <div className="px-6 pb-2"><OwnerQueueViews active="verify" /></div>
      <CardContent>
        {reviewQuery.isPending ? (
          <div className="text-sm text-muted-foreground py-8 text-center">Se încarcă…</div>
        ) : loadError ? (<div role="alert" className="text-sm text-destructive py-6">Lista nu a putut fi încărcată: {loadError}</div>) : rows.length === 0 ? (
          <div className="text-sm text-muted-foreground py-8 text-center">
            {needsPhone ? "Niciun anunț fără telefon în ultimele 30 de zile." : toClassify ? "Niciun anunț nou, cu telefon, în așteptarea clasificării." : "Niciun proprietar în așteptarea verificării."}
          </div>
        ) : (
          <div>
            <div className="space-y-2">
              {rows.slice(0, 50).map(row => (
                <div key={row.id} className="border rounded-lg p-3 bg-card hover:bg-accent/30 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <SourceLink url={row.source_url} platform={row.source_platform} />
                        {row.prospect_type && (
                          <Badge variant="outline" className="text-[10px]">{row.prospect_type}</Badge>
                        )}
                        {row.lead_score != null && (
                          <Badge variant="outline" className="text-[10px]">scor {row.lead_score}</Badge>
                        )}
                        <span className="text-xs text-muted-foreground">
                          {Math.max(0, Math.floor((Date.now() - new Date(row.created_at).getTime()) / 86400000))} zile
                        </span>
                        {row.rejection_reason && (
                          <Badge variant="destructive" className="text-[10px]">{row.rejection_reason}</Badge>
                        )}
                        {row.review_block_label && (
                          <Badge variant="destructive" className="text-[10px]">{row.review_block_label}</Badge>
                        )}
                        {row.zone && <span className="text-xs text-muted-foreground">📍 {row.zone}</span>}
                        <GoogleMapButton query={row.location || row.zone} title={row.title || "Locație prospect"} />
                        {row.price != null && <span className="text-xs font-medium">{row.price.toLocaleString("ro-RO")} {row.currency === "RON" ? "lei" : "€"}{detectListingTransaction(row) === "inchiriere" ? " / lună" : ""}</span>}
                      </div>
                      <div className="text-sm font-medium line-clamp-2">{row.title || "(fără titlu)"}</div>
                      {Array.isArray(row.images) && row.images.length > 0 && (
                        <div className="flex gap-1.5 mt-2 overflow-x-auto">
                          {row.images.slice(0, 6).map((src, i) => (
                            <img
                              key={`${row.id}-img-${i}`}
                              src={src}
                              alt={`Fotografie ${i + 1} — ${row.title || "anunț"}`}
                              loading="lazy"
                              className="h-16 w-20 object-cover rounded-md border shrink-0 bg-muted"
                            />
                          ))}
                          {row.images.length > 6 && (
                            <div className="h-16 w-20 shrink-0 rounded-md border flex items-center justify-center text-xs text-muted-foreground">
                              +{row.images.length - 6}
                            </div>
                          )}
                        </div>
                      )}
                      {(row.quality_score !== null || row.quality_analysis) && (
                        <div className="mt-2 rounded-md border bg-muted/40 p-2 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap text-xs">
                            <Badge variant="outline" className="text-[10px]">
                              Calitate foto: {row.quality_score ?? "—"}/100
                            </Badge>
                            {row.quality_analysis?.condition && (
                              <span className="text-muted-foreground">stare: {row.quality_analysis.condition}</span>
                            )}
                            {typeof row.quality_analysis?.hotel_readiness === "number" && (
                              <span className="text-muted-foreground">regim hotelier: {row.quality_analysis.hotel_readiness}/100</span>
                            )}
                          </div>
                          {row.quality_analysis?.highlights?.length ? (
                            <div className="text-xs text-muted-foreground line-clamp-2">
                              ✓ {row.quality_analysis.highlights.slice(0, 3).join(" · ")}
                            </div>
                          ) : null}
                          {row.quality_analysis?.red_flags?.length ? (
                            <div className="text-xs text-destructive line-clamp-2">
                              ⚠ {row.quality_analysis.red_flags.slice(0, 3).join(" · ")}
                            </div>
                          ) : null}
                        </div>
                      )}
                      <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                        {row.contact_phone && <span>📞 {row.contact_phone}</span>}
                        {row.source_url && <SourceLink url={row.source_url} platform={row.source_platform} compact />}
                      </div>
                      {!row.review_block_code && !isWhatsappCapable(normalizeRoPhone(row.phone_normalized || row.contact_phone)) && (
                        <div className="mt-2 rounded-md border border-dashed p-2">
                          <label
                            htmlFor={`manual-phone-${row.id}`}
                            className="text-xs text-muted-foreground"
                          >
                            {row.contact_phone ? `Telefonul salvat (${row.contact_phone}) nu e mobil valid — înlocuiește-l manual` : "Anunțul nu are telefon — adaugă-l manual ca să poți trimite mesajul"}
                          </label>
                          <div className="flex gap-2 mt-1">
                            <Input
                              id={`manual-phone-${row.id}`}
                              inputMode="tel"
                              placeholder="ex: 0722 123 456"
                              value={manualPhone[row.id] || ""}
                              onChange={e => setManualPhone(prev => ({ ...prev, [row.id]: e.target.value }))}
                              onKeyDown={e => { if (e.key === "Enter") void saveManualPhone(row); }}
                              className="min-h-12"
                            />
                            <Button
                              size="sm"
                              variant="secondary"
                              className="min-h-12"
                              onClick={() => saveManualPhone(row)}
                              disabled={savingPhoneId === row.id}
                              aria-label="Salvează telefonul adăugat manual"
                            >
                              {savingPhoneId === row.id
                                ? <Loader2 className="h-4 w-4 animate-spin" />
                                : "Salvează"}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-2 w-full sm:w-auto sm:shrink-0 [&>button]:w-full [&>button]:min-h-12">
                      <Button
                        size="sm"
                        className="min-h-12"
                        onClick={() => approve(row)}
                        disabled={actingId !== null || !!row.review_block_code}
                      >
                        {actingId === row.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3 mr-1" />}
                        {row.review_block_code ? "Blocat — nu se confirmă" : "Confirmă proprietarul"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => runVision(row)}
                        disabled={visionId === row.id}
                        aria-label="Analizează pozele anunțului"
                      >
                        {visionId === row.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <>📷 Analizează pozele</>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => expire(row)}
                        disabled={actingId !== null}
                        aria-label="Marchează anunțul ca expirat"
                      >
                        {actingId === row.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <CalendarX className="h-3 w-3 mr-1" />}
                        Marchează expirat
                      </Button>
                      <MarkAsAgencyButton
                        id={row.id}
                        source="prospect_listings"
                        rawPhone={row.contact_phone}
                        phone={row.phone_normalized}
                        url={row.source_url}
                        contextLabel={`Triage · ${row.title?.slice(0, 60) || row.id}`}
                        onMarked={() => { setRows((prev) => prev.filter((r) => r.id !== row.id)); queryClient.invalidateQueries({ queryKey: OWNER_FLOW_QUERY_KEY }); }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {rows.length > 50 && (
              <p className="mt-2 text-xs text-muted-foreground">
                Primele 50 din {rows.length}, ordonate după scor — restul apar pe măsură ce rezolvi din listă.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </section>
  );
}
