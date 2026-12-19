import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { adminDelete } from "@/lib/adminDelete";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { toast as sonnerToast } from "sonner";
import {
  ArrowLeft, CheckCircle2, XCircle, Pencil, Loader2, Sparkles,
  ShieldCheck, ExternalLink, FileText, Eye, Search, Filter, X, Wand2,
  Keyboard, Building2, Trash2, ChevronLeft, ChevronRight,
} from "lucide-react";
import SEOHead from "@/components/SEOHead";
import OriginalContactReveal from "@/components/admin/OriginalContactReveal";
import MarkAsAgencyButton from "@/components/admin/MarkAsAgencyButton";
import { useAdminRole } from "@/hooks/useAdminRole";
import { notifyIndexNow } from "@/hooks/useIndexNowNotify";
import { markAsAgency } from "@/lib/markAsAgency";
import { useConfirmAction } from "@/components/admin/shared/useConfirmAction";


import type { User } from "@supabase/supabase-js";

type DraftProperty = {
  id: string;
  name: string;
  slug: string | null;
  location: string | null;
  description_ro: string | null;
  long_description_ro: string | null;
  images: string[] | null;
  original_description_raw: string | null;
  original_source_url: string | null;
  sanitization_log: any;
  imported_at: string | null;
  import_source: string | null;
  listing_type: string | null;
  property_subtype: string | null;
  base_price_per_night: number | null;
  capital_necesar: number | null;
  size: number | null;
  rooms: number | null;
  images_processing_status: string | null;
  images_processed_at: string | null;
};

const PHONE_RE = /(?:\+?40[\s.\-]?|0)(?:7\d{2}|2\d{2}|3\d{2})[\s.\-]?\d{3}[\s.\-]?\d{3}/g;
const INTL_PHONE_RE = /\+\d{1,3}[\s.\-]?\d{2,4}[\s.\-]?\d{3,4}[\s.\-]?\d{3,4}/g;
const EMAIL_RE = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
const ADDRESS_RE =
  /\b(?:Str\.?|Strada|Bd\.?|Bdul\.?|Bulevardul|Calea|Aleea|Splaiul|Piața|Piata|Intrarea|Șos\.?|Soseaua|Drumul)\s+[A-ZȘȚĂÂÎ][\wșțăâîȘȚĂÂÎ.\-]+(?:\s+[A-ZȘȚĂÂÎa-zșțăâî.\-]+){0,4}(?:\s*(?:nr\.?|no\.?)?\s*\d+[A-Za-z]?(?:\s*[-/]\s*\d+)?)?/gi;

const AI_KEYWORDS = [
  "RealTrust", "investiție", "investitie", "randament", "ROI", "regim hotelier",
  "premium", "renovat", "complet mobilat", "oportunitate", "rentabil",
  "centrul", "central", "zonă", "zona", "modernă", "modernizat", "exclusivist",
];

function escRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlightRaw(text: string, removedPhrases: string[]): string {
  if (!text) return "";
  let html = text
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const wrap = (re: RegExp, label: string) =>
    html.replace(re, (m) => `<mark class="bg-destructive/20 text-destructive rounded px-0.5" title="${label}">${m}</mark>`);

  html = wrap(EMAIL_RE, "email eliminat");
  html = wrap(PHONE_RE, "telefon eliminat");
  html = wrap(INTL_PHONE_RE, "telefon internațional");
  html = wrap(ADDRESS_RE, "adresă exactă");

  for (const p of removedPhrases || []) {
    if (!p) continue;
    try {
      const re = new RegExp(`\\b${escRe(p)}\\b`, "gi");
      html = html.replace(re, (m) =>
        `<mark class="bg-destructive/20 text-destructive rounded px-0.5" title="frază interzisă">${m}</mark>`);
    } catch { /* noop */ }
  }
  return html.replace(/\n/g, "<br/>");
}

function highlightSanitized(text: string): string {
  if (!text) return "";
  let html = text
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  for (const kw of AI_KEYWORDS) {
    const re = new RegExp(`\\b(${escRe(kw)})\\b`, "gi");
    html = html.replace(re, `<mark class="bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 rounded px-0.5">$1</mark>`);
  }
  // Bracket replacements added by sanitizer
  html = html.replace(/\[contact prin RealTrust\]/g,
    `<mark class="bg-primary/20 text-primary rounded px-1 font-medium">[contact prin RealTrust]</mark>`);
  html = html.replace(/zonă centrală/gi,
    `<mark class="bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 rounded px-0.5">zonă centrală</mark>`);
  return html.replace(/\n/g, "<br/>");
}

export default function FastReview() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const { isAdmin, isLoading: roleLoading } = useAdminRole(user);

  const [rows, setRows] = useState<DraftProperty[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [actingId, setActingId] = useState<string | null>(null);
  const [batchRunning, setBatchRunning] = useState(false);
  const [editTarget, setEditTarget] = useState<DraftProperty | null>(null);
  const [editShort, setEditShort] = useState("");
  const [editLong, setEditLong] = useState("");
  const [editName, setEditName] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const confirm = useConfirmAction();

  // Filters
  const [search, setSearch] = useState("");
  const [filterPropType, setFilterPropType] = useState<string>("all");
  const [filterListingType, setFilterListingType] = useState<string>("all");
  const [filterZone, setFilterZone] = useState<string>("all");
  const [priceMin, setPriceMin] = useState<string>("");
  const [priceMax, setPriceMax] = useState<string>("");



  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      setAuthChecked(true);
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("properties")
      .select("id,name,slug,location,description_ro,long_description_ro,images,original_description_raw,original_source_url,sanitization_log,imported_at,import_source,listing_type,property_subtype,base_price_per_night,capital_necesar,size,rooms,images_processing_status,images_processed_at")
      .eq("needs_review", true)
      .order("imported_at", { ascending: false })
      .limit(200);
    if (error) {
      toast({ title: "Eroare", description: error.message, variant: "destructive" });
    } else {
      setRows((data as DraftProperty[]) ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  // Derived: known zones + property subtypes from current rows
  const knownZones = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => { if (r.location) set.add(r.location.trim()); });
    return Array.from(set).sort();
  }, [rows]);
  const knownSubtypes = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => { if (r.property_subtype) set.add(r.property_subtype); });
    return Array.from(set).sort();
  }, [rows]);
  const knownListingTypes = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => { if (r.listing_type) set.add(r.listing_type); });
    return Array.from(set).sort();
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const min = priceMin ? Number(priceMin) : null;
    const max = priceMax ? Number(priceMax) : null;
    return rows.filter((r) => {
      if (filterPropType !== "all" && r.property_subtype !== filterPropType) return false;
      if (filterListingType !== "all" && r.listing_type !== filterListingType) return false;
      if (filterZone !== "all" && (r.location || "").trim() !== filterZone) return false;
      const price = r.listing_type === "vanzare" ? r.capital_necesar : r.base_price_per_night;
      if (min !== null && (price ?? 0) < min) return false;
      if (max !== null && (price ?? Number.POSITIVE_INFINITY) > max) return false;
      if (q) {
        const hay = `${r.name ?? ""} ${r.description_ro ?? ""} ${r.long_description_ro ?? ""} ${r.location ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, filterPropType, filterListingType, filterZone, priceMin, priceMax]);

  const visibleIds = useMemo(() => new Set(filtered.map((r) => r.id)), [filtered]);
  const visibleSelectedCount = useMemo(
    () => Array.from(selected).filter((id) => visibleIds.has(id)).length,
    [selected, visibleIds],
  );

  const clearFilters = () => {
    setSearch(""); setFilterPropType("all"); setFilterListingType("all");
    setFilterZone("all"); setPriceMin(""); setPriceMax("");
  };
  const hasActiveFilters = !!search || filterPropType !== "all" || filterListingType !== "all"
    || filterZone !== "all" || !!priceMin || !!priceMax;


  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };
  const toggleAll = () => {
    // Toggle only currently visible (filtered) rows
    const allVisibleSelected = filtered.length > 0 && filtered.every((r) => selected.has(r.id));
    setSelected((prev) => {
      const n = new Set(prev);
      if (allVisibleSelected) filtered.forEach((r) => n.delete(r.id));
      else filtered.forEach((r) => n.add(r.id));
      return n;
    });
  };

  // Fire-and-forget: feed the learning loop (never blocks UI)
  const recordLearn = useCallback(async (payload: {
    property_id: string;
    action: "approve" | "edit" | "reject";
    ai_title?: string;
    ai_description?: string;
    final_title?: string;
    final_description?: string;
    reason?: string;
  }) => {
    try {
      await supabase.functions.invoke("listing-import-learn", { body: payload });
    } catch (err) {
      console.warn("learn call failed (non-fatal):", err);
    }
  }, []);

  const approve = async (id: string) => {
    setActingId(id);
    const { error } = await supabase
      .from("properties")
      .update({ is_active: true, needs_review: false, review_action: "approve", reviewed_at: new Date().toISOString() })
      .eq("id", id);
    setActingId(null);
    if (error) return toast({ title: "Eroare", description: error.message, variant: "destructive" });
    toast({ title: "Publicat", description: "Anunțul este acum activ pe site." });
    void recordLearn({ property_id: id, action: "approve" });
    // Instant IndexNow ping → Bing/Yandex/Seznam pick it up in minutes
    const row = rows.find((r) => r.id === id);
    if (row?.slug) void notifyIndexNow([`/proprietate/${row.slug}`], "fast_review_approve");
    setRows((p) => p.filter((r) => r.id !== id));
    setSelected((p) => { const n = new Set(p); n.delete(id); return n; });
  };


  const reject = async (row: DraftProperty) => {
    setActingId(row.id);
    const log = { ...(row.sanitization_log || {}), review_status: "rejected", rejected_at: new Date().toISOString() };
    const { error } = await supabase
      .from("properties")
      .update({ is_active: false, needs_review: false, review_action: "reject", reviewed_at: new Date().toISOString(), sanitization_log: log })
      .eq("id", row.id);
    setActingId(null);
    if (error) return toast({ title: "Eroare", description: error.message, variant: "destructive" });
    toast({ title: "Respins", description: "Anunțul a fost marcat ca invalid (istoric păstrat)." });
    void recordLearn({
      property_id: row.id,
      action: "reject",
      ai_title: row.name || "",
      ai_description: row.long_description_ro || row.description_ro || "",
      reason: "Respins manual din FastReview",
    });
    setRows((p) => p.filter((r) => r.id !== row.id));
    setSelected((p) => { const n = new Set(p); n.delete(row.id); return n; });
  };

  const openEdit = (row: DraftProperty) => {
    setEditTarget(row);
    setEditName(row.name || "");
    setEditShort(row.description_ro || "");
    setEditLong(row.long_description_ro || "");
  };
  const saveEdit = async () => {
    if (!editTarget) return;
    setSavingEdit(true);
    const originalName = editTarget.name || "";
    const originalLong = editTarget.long_description_ro || "";
    const { error } = await supabase
      .from("properties")
      .update({ name: editName, description_ro: editShort, long_description_ro: editLong })
      .eq("id", editTarget.id);
    setSavingEdit(false);
    if (error) return toast({ title: "Eroare", description: error.message, variant: "destructive" });
    toast({ title: "Salvat", description: "Modificările sunt aplicate. Poți acum aproba." });
    void recordLearn({
      property_id: editTarget.id,
      action: "edit",
      ai_title: originalName,
      ai_description: originalLong,
      final_title: editName,
      final_description: editLong,
    });
    setRows((p) => p.map((r) => r.id === editTarget.id
      ? { ...r, name: editName, description_ro: editShort, long_description_ro: editLong }
      : r));
    setEditTarget(null);
  };

  const approveBatch = async () => {
    const ids = Array.from(selected).filter((id) => visibleIds.has(id));
    if (ids.length === 0) return;
    setBatchRunning(true);
    const { error } = await supabase
      .from("properties")
      .update({ is_active: true, needs_review: false, review_action: "approve", reviewed_at: new Date().toISOString() })
      .in("id", ids);
    setBatchRunning(false);
    if (error) return toast({ title: "Eroare batch", description: error.message, variant: "destructive" });
    toast({ title: `${ids.length} anunțuri publicate`, description: "Toate cele vizibile selectate sunt acum active." });
    ids.forEach((id) => void recordLearn({ property_id: id, action: "approve" }));
    // Batch IndexNow ping
    const slugs = rows.filter((r) => ids.includes(r.id) && r.slug).map((r) => `/proprietate/${r.slug}`);
    if (slugs.length) void notifyIndexNow(slugs, "fast_review_batch_approve");
    const idSet = new Set(ids);
    setRows((p) => p.filter((r) => !idSet.has(r.id)));
    setSelected((p) => { const n = new Set(p); ids.forEach((id) => n.delete(id)); return n; });
  };

  const rejectBatch = async (confirmed = false) => {
    const ids = Array.from(selected).filter((id) => visibleIds.has(id));
    if (ids.length === 0) return;
    if (!confirmed) {
      confirm.ask({
        title: `Respingi ${ids.length} anunțuri selectate?`,
        description: "Anunțurile selectate sunt dezactivate și ies din coada de revizuire. Le poți restaura din mesajul de anulare de după respingere.",
        confirmLabel: "Respinge anunțurile",
        destructive: true,
        onConfirm: () => { void rejectBatch(true); },
      });
      return;
    }
    const snapshot = rows.filter((r) => ids.includes(r.id));
    setBatchRunning(true);
    const { error } = await supabase
      .from("properties")
      .update({ is_active: false, needs_review: false, review_action: "reject", reviewed_at: new Date().toISOString() })
      .in("id", ids);
    setBatchRunning(false);
    if (error) return toast({ title: "Eroare batch", description: error.message, variant: "destructive" });
    ids.forEach((id) => void recordLearn({ property_id: id, action: "reject", reason: "Batch reject FastReview" }));
    const idSet = new Set(ids);
    setRows((p) => p.filter((r) => !idSet.has(r.id)));
    setSelected((p) => { const n = new Set(p); ids.forEach((id) => n.delete(id)); return n; });

    sonnerToast.success(`${ids.length} anunțuri respinse`, {
      duration: 12000,
      action: {
        label: "Anulează",
        onClick: async () => {
          const { error: undoErr } = await supabase
            .from("properties")
            .update({ needs_review: true, review_action: null, reviewed_at: null })
            .in("id", ids);
          if (undoErr) {
            sonnerToast.error(`Eroare la anulare: ${undoErr.message}`);
            return;
          }
          setRows((p) => {
            const have = new Set(p.map((r) => r.id));
            const restored = snapshot.filter((r) => !have.has(r.id));
            return [...restored, ...p];
          });
          sonnerToast.success(`${ids.length} anunțuri restaurate în coadă`);
        },
      },
    });
  };

  const aiCleanBatch = async (confirmed = false) => {
    const targets = filtered.filter((r) => selected.has(r.id) && (r.images?.length ?? 0) > 0);
    if (targets.length === 0) {
      toast({ title: "Niciun anunț valid", description: "Selectează anunțuri vizibile care au imagini.", variant: "destructive" });
      return;
    }
    if (!confirmed) {
      confirm.ask({
        title: `Rulezi Dewatermark AI pe ${targets.length} anunțuri?`,
        description: "Procesarea AI consumă credite API pentru fiecare imagine și înlocuiește imaginile anunțurilor selectate.",
        confirmLabel: "Rulează Dewatermark AI",
        onConfirm: () => { void aiCleanBatch(true); },
      });
      return;
    }
    setBatchRunning(true);
    let ok = 0, fail = 0;
    for (const r of targets) {
      try {
        const { error } = await supabase.functions.invoke("process-listing-images", {
          body: { property_id: r.id, force_ai: true },
        });
        if (error) throw error;
        ok++;
      } catch {
        fail++;
      }
    }
    setBatchRunning(false);
    toast({
      title: "Curățare AI batch finalizată",
      description: `${ok} reușite · ${fail} eșuate (vor folosi fallback crop).`,
      variant: fail > 0 ? "destructive" : "default",
    });
  };

  const markAgencyBatch = async (confirmed = false) => {
    const targets = filtered.filter((r) => selected.has(r.id));
    if (targets.length === 0) return;
    if (!confirmed) {
      confirm.ask({
        title: `Marchezi ${targets.length} anunțuri ca agenție?`,
        description: "Telefoanele și domeniile lor intră în blocklist, anunțurile ies din fluxul proprietarilor și nu primesc mesaje. Agențiile nu intră în catalog.",
        confirmLabel: "Marchează ca agenție",
        destructive: true,
        onConfirm: () => { void markAgencyBatch(true); },
      });
      return;
    }
    const batchToken = `undo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const batchStartIso = new Date().toISOString();
    setBatchRunning(true);
    let ok = 0, fail = 0;
    const removedIds: string[] = [];
    const snapshot = targets.map((r) => ({ row: r }));
    const urls: string[] = [];
    for (const r of targets) {
      try {
        let phone: string | null = null;
        let prospectId: string | null = null;
        if (r.original_source_url) {
          const { data } = await supabase
            .from("prospect_listings")
            .select("id, contact_phone, phone_normalized")
            .eq("source_url", r.original_source_url)
            .maybeSingle();
          const d = data as any;
          prospectId = d?.id ?? null;
          phone = d?.phone_normalized || d?.contact_phone || null;
        }
        const res = await markAsAgency({
          id: prospectId ?? undefined,
          source: "prospect_listings",
          phone: phone ?? undefined,
          url: r.original_source_url ?? undefined,
          contextLabel: `FastReview batch ${batchToken} · ${r.name ?? r.id}`,
        });
        if (!res.ok) { fail++; continue; }
        await supabase.from("properties").update({
          is_active: false, needs_review: false,
          review_action: "reject_agency", reviewed_at: new Date().toISOString(),
        }).eq("id", r.id);
        removedIds.push(r.id);
        if (r.original_source_url) urls.push(r.original_source_url);
        ok++;
      } catch {
        fail++;
      }
    }
    setBatchRunning(false);
    if (removedIds.length) {
      const rs = new Set(removedIds);
      setRows((p) => p.filter((r) => !rs.has(r.id)));
      setSelected((p) => { const n = new Set(p); removedIds.forEach((id) => n.delete(id)); return n; });
    }

    const variant = fail > 0 ? sonnerToast.error : sonnerToast.success;
    variant(`Batch agenție: ${ok} marcate · ${fail} eșuate`, {
      duration: 15000,
      action: removedIds.length ? {
        label: "Anulează",
        onClick: async () => {
          try {
            // 1. Remove blocklist entries added by this batch (matched via unique token in notes)
            await adminDelete("agency_blocklist", { label: "listă blocare agenții", silent: true })
              .ilike("notes", `%${batchToken}%`);
            // 2. Restore properties to review queue
            await supabase
              .from("properties")
              .update({ needs_review: true, review_action: null, reviewed_at: null })
              .in("id", removedIds);
            // 3. Restore prospect_listings archived by this batch
            if (urls.length) {
              await supabase
                .from("prospect_listings" as any)
                .update({
                  prospect_type: null,
                  is_active: true,
                  lifecycle_status: "active",
                  auto_blacklisted_at: null,
                  auto_blacklist_reason: null,
                } as any)
                .in("source_url", urls)
                .gte("auto_blacklisted_at", batchStartIso);
              await supabase
                .from("scraper_leads_archive_2026" as any)
                .update({ prospect_category: null, status: "new" } as any)
                .in("url", urls);
            }
            const restored = snapshot
              .filter(({ row }) => removedIds.includes(row.id))
              .map(({ row }) => row);
            setRows((p) => {
              const have = new Set(p.map((r) => r.id));
              return [...restored.filter((r) => !have.has(r.id)), ...p];
            });
            sonnerToast.success(`${removedIds.length} anunțuri restaurate · blocklist curățat`);
          } catch (err: any) {
            sonnerToast.error(`Eroare la anulare: ${err?.message || err}`);
          }
        },
      } : undefined,
    });
  };


  // Keyboard navigation + shortcuts
  const [focusedIdx, setFocusedIdx] = useState<number>(-1);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (focusedIdx >= filtered.length) setFocusedIdx(filtered.length - 1);
    if (focusedIdx < 0 && filtered.length > 0) setFocusedIdx(0);
  }, [filtered.length, focusedIdx]);

  useEffect(() => {
    const row = filtered[focusedIdx];
    if (!row) return;
    const el = cardRefs.current[row.id];
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusedIdx, filtered]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Skip when typing in inputs/textareas or when a dialog is open
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (editTarget) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const row = filtered[focusedIdx];
      switch (e.key.toLowerCase()) {
        case "j":
        case "arrowdown":
          e.preventDefault();
          setFocusedIdx((i) => Math.min(filtered.length - 1, i + 1));
          break;
        case "k":
        case "arrowup":
          e.preventDefault();
          setFocusedIdx((i) => Math.max(0, i - 1));
          break;
        case " ":
          if (row) { e.preventDefault(); toggleSelect(row.id); }
          break;
        case "a":
          if (row && !actingId) { e.preventDefault(); approve(row.id); }
          break;
        case "r":
          if (row && !actingId) { e.preventDefault(); reject(row); }
          break;
        case "e":
          if (row) { e.preventDefault(); openEdit(row); }
          break;
        case "?":
          e.preventDefault();
          toast({
            title: "Scurtături tastatură",
            description: "J/K sau ↓/↑ navigare · Space selectează · A aprobă · R respinge · E editează · ? ajutor",
          });
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, focusedIdx, editTarget, actingId]);

  // Live document title with pending count
  useEffect(() => {
    const original = document.title;
    if (rows.length > 0) document.title = `(${rows.length}) Vedere Rapidă Revizuire`;
    return () => { document.title = original; };
  }, [rows.length]);




  if (!authChecked || roleLoading) {
    return <div className="flex items-center justify-center min-h-screen"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  }
  if (!user) {
    navigate("/auth");
    return null;
  }
  if (!isAdmin) {
    return (
      <div className="container mx-auto py-10">
        <Alert variant="destructive">
          <AlertTitle>Acces interzis</AlertTitle>
          <AlertDescription>Această pagină este rezervată administratorilor.</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {confirm.dialog}
      <SEOHead title="Vedere Rapidă Revizuire — Admin" description="Diff viewer pentru anunțurile auto-importate." />
      <div className="border-b bg-card sticky top-0 z-30">
        <div className="container mx-auto py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" asChild>
              <Link to="/admin"><ArrowLeft className="h-4 w-4 mr-1" />Admin</Link>
            </Button>
            <div>
              <h1 className="text-xl font-bold flex items-center gap-2">
                <Eye className="h-5 w-5 text-primary" />
                Vedere Rapidă Revizuire
              </h1>
              <p className="text-xs text-muted-foreground">
                {filtered.length}/{rows.length} vizibile · {visibleSelectedCount} selectate (din {selected.size} total)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <Button
              variant="ghost"
              size="sm"
              title="J/K navigare · Space selectează · A aprobă · R respinge · E editează · ? ajutor"
              onClick={() => toast({
                title: "Scurtături tastatură",
                description: "J/K sau ↓/↑ navigare · Space selectează · A aprobă · R respinge · E editează",
              })}
            >
              <Keyboard className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={toggleAll} disabled={filtered.length === 0}>
              {filtered.length > 0 && filtered.every((r) => selected.has(r.id))
                ? "Deselectează vizibile"
                : "Selectează vizibile"}
            </Button>
            <Button
              size="sm" variant="outline"
              onClick={() => { void aiCleanBatch(); }}
              disabled={visibleSelectedCount === 0 || batchRunning}
              className="border-indigo-500/40 text-indigo-700 hover:bg-indigo-600 hover:text-white dark:text-indigo-300"
              title="Rulează Dewatermark AI pe toate anunțurile selectate (consumă credite)."
            >
              {batchRunning ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Wand2 className="h-4 w-4 mr-1" />}
              Curăță AI {visibleSelectedCount > 0 ? `(${visibleSelectedCount})` : ""}
            </Button>
            <Button
              size="sm" variant="outline"
              onClick={() => { void markAgencyBatch(); }}
              disabled={visibleSelectedCount === 0 || batchRunning}
              className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"
              title="Marchează ca AGENȚIE toate selectate (blocklist telefon + domeniu)."
            >
              <Building2 className="h-4 w-4 mr-1" />
              Agenție {visibleSelectedCount > 0 ? `(${visibleSelectedCount})` : ""}
            </Button>
            <Button
              size="sm" variant="outline"
              onClick={() => { void rejectBatch(); }}
              disabled={visibleSelectedCount === 0 || batchRunning}
              className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"
            >
              <XCircle className="h-4 w-4 mr-1" />
              Respinge {visibleSelectedCount > 0 ? `(${visibleSelectedCount})` : ""}
            </Button>
            <Button
              size="sm"
              onClick={approveBatch}
              disabled={visibleSelectedCount === 0 || batchRunning}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {batchRunning ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <CheckCircle2 className="h-4 w-4 mr-1" />}
              Aprobă {visibleSelectedCount > 0 ? `(${visibleSelectedCount})` : "în masă"}
            </Button>
          </div>

        </div>
      </div>

      {/* Global filter panel */}
      <div className="border-b bg-muted/30">
        <div className="container mx-auto py-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Căutare full-text în titlu, descriere, zonă…"
                className="pl-8 h-9"
              />
            </div>

            <Select value={filterPropType} onValueChange={setFilterPropType}>
              <SelectTrigger className="h-9 w-[160px]"><SelectValue placeholder="Tip proprietate" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toate tipurile</SelectItem>
                {knownSubtypes.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>

            <Select value={filterListingType} onValueChange={setFilterListingType}>
              <SelectTrigger className="h-9 w-[140px]"><SelectValue placeholder="Tranzacție" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toate</SelectItem>
                {knownListingTypes.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>

            <Select value={filterZone} onValueChange={setFilterZone}>
              <SelectTrigger className="h-9 w-[180px]"><SelectValue placeholder="Zonă" /></SelectTrigger>
              <SelectContent className="max-h-[300px]">
                <SelectItem value="all">Toate zonele</SelectItem>
                {knownZones.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-1">
              <Input
                type="number" inputMode="numeric" placeholder="Preț min €"
                value={priceMin} onChange={(e) => setPriceMin(e.target.value)}
                className="h-9 w-[110px]"
              />
              <span className="text-muted-foreground text-xs">–</span>
              <Input
                type="number" inputMode="numeric" placeholder="Preț max €"
                value={priceMax} onChange={(e) => setPriceMax(e.target.value)}
                className="h-9 w-[110px]"
              />
            </div>

            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
                <X className="h-4 w-4 mr-1" />Resetează
              </Button>
            )}
          </div>
          {hasActiveFilters && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Filter className="h-3 w-3" />
              Filtre active · acțiunile batch operează doar asupra celor {filtered.length} anunțuri vizibile.
            </div>
          )}
        </div>
      </div>


      <div className="container mx-auto py-6 space-y-6">
        {loading ? (
          <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : rows.length === 0 ? (
          <Alert>
            <ShieldCheck className="h-4 w-4" />
            <AlertTitle>Coadă goală</AlertTitle>
            <AlertDescription>
              Nu există anunțuri în așteptare pentru revizuire. Sistemul de auto-publish va popula automat lista la următoarea rulare.
            </AlertDescription>
          </Alert>
        ) : filtered.length === 0 ? (
          <Alert>
            <Filter className="h-4 w-4" />
            <AlertTitle>Niciun rezultat</AlertTitle>
            <AlertDescription>
              Filtrele active nu returnează niciun anunț. Ajustează criteriile sau apasă „Resetează”.
            </AlertDescription>
          </Alert>
        ) : (
          filtered.map((row, idx) => (
            <ReviewCard
              key={row.id}
              row={row}
              focused={idx === focusedIdx}
              registerRef={(el) => { cardRefs.current[row.id] = el; }}
              onFocusCard={() => setFocusedIdx(idx)}
              checked={selected.has(row.id)}
              onToggle={() => toggleSelect(row.id)}
              onApprove={() => approve(row.id)}
              onReject={() => reject(row)}
              onEdit={() => openEdit(row)}
              onMarkedAgency={async () => {
                await supabase
                  .from("properties")
                  .update({
                    is_active: false,
                    needs_review: false,
                    review_action: "reject_agency",
                    reviewed_at: new Date().toISOString(),
                  })
                  .eq("id", row.id);
                setRows((p) => p.filter((r) => r.id !== row.id));
                setSelected((p) => { const n = new Set(p); n.delete(row.id); return n; });
              }}
              acting={actingId === row.id}
            />
          ))
        )}
      </div>

      {/* Quick edit modal */}
      <Dialog open={!!editTarget} onOpenChange={(o) => !o && setEditTarget(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4" />Editează rapid
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground">Titlu</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Descriere scurtă</label>
              <Textarea rows={3} value={editShort} onChange={(e) => setEditShort(e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Descriere completă</label>
              <Textarea rows={10} value={editLong} onChange={(e) => setEditLong(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditTarget(null)}>Anulează</Button>
            <Button onClick={saveEdit} disabled={savingEdit}>
              {savingEdit ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Pencil className="h-4 w-4 mr-1" />}
              Salvează
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ReviewCard({
  row, checked, onToggle, onApprove, onReject, onEdit, onMarkedAgency, acting,
  focused, registerRef, onFocusCard,
}: {
  row: DraftProperty;
  checked: boolean;
  onToggle: () => void;
  onApprove: () => void;
  onReject: () => void;
  onEdit: () => void;
  onMarkedAgency: () => void;
  acting: boolean;
  focused?: boolean;
  registerRef?: (el: HTMLDivElement | null) => void;
  onFocusCard?: () => void;
}) {
  const [prospect, setProspect] = useState<{ id: string | null; phone: string | null } | null>(null);
  const [aiCleaning, setAiCleaning] = useState(false);
  const [images, setImages] = useState<string[]>(row.images ?? []);
  const [deletingIdx, setDeletingIdx] = useState<number | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const confirm = useConfirmAction();


  useEffect(() => { setImages(row.images ?? []); }, [row.images]);

  const deleteImage = useCallback(async (idx: number, confirmed = false) => {
    const url = images[idx];
    if (!url) return;
    if (!confirmed) {
      confirm.ask({
        title: `Ștergi fotografia #${idx + 1} din acest anunț?`,
        description: "Fotografia dispare din anunț. O poți restaura din mesajul de anulare de după ștergere.",
        confirmLabel: "Șterge fotografia",
        destructive: true,
        onConfirm: () => { void deleteImage(idx, true); },
      });
      return;
    }
    setDeletingIdx(idx);
    const next = images.filter((_, i) => i !== idx);
    const { error } = await supabase
      .from("properties")
      .update({ images: next })
      .eq("id", row.id);
    if (error) {
      setDeletingIdx(null);
      toast({ title: "Eroare ștergere", description: error.message, variant: "destructive" });
      return;
    }
    // Best-effort: remove from property_images table if it exists there
    try {
      await adminDelete("property_images").eq("property_id", row.id).eq("image_path", url);
    } catch { /* noop */ }
    setImages(next);
    setDeletingIdx(null);
    sonnerToast.success("Fotografie ștearsă", {
      action: {
        label: "Anulează",
        onClick: async () => {
          const restored = [...next.slice(0, idx), url, ...next.slice(idx)];
          const { error: undoErr } = await supabase
            .from("properties").update({ images: restored }).eq("id", row.id);
          if (undoErr) { sonnerToast.error(undoErr.message); return; }
          setImages(restored);
          sonnerToast.success("Restaurată");
        },
      },
      duration: 8000,
    });
  }, [images, row.id, confirm]);


  const onAiClean = useCallback(async () => {
    if (aiCleaning) return;
    setAiCleaning(true);
    toast({ title: "Procesare AI pornită", description: "Dewatermark rulează pe toate imaginile anunțului…" });
    try {
      const { data, error } = await supabase.functions.invoke("process-listing-images", {
        body: { property_id: row.id, force_ai: true },
      });
      if (error) throw error;
      const status = (data as any)?.status ?? "unknown";
      const processed = (data as any)?.processed ?? 0;
      const total = (data as any)?.total ?? 0;
      const aiFails = (data as any)?.ai_failures ?? 0;

      // Re-fetch updated images from DB and force browser cache-bust so
      // the gallery shows the cleaned versions instead of the stale URLs.
      const { data: fresh, error: fetchErr } = await supabase
        .from("properties")
        .select("images")
        .eq("id", row.id)
        .single();
      if (!fetchErr && Array.isArray(fresh?.images)) {
        const bust = Date.now();
        const refreshed = (fresh.images as string[]).map((u) =>
          typeof u === "string" && u.length > 0
            ? `${u}${u.includes("?") ? "&" : "?"}v=${bust}`
            : u,
        );
        setImages(refreshed);
      }

      toast({
        title: status === "completed" ? "Imagini curățate cu AI" : `Procesare finalizată (${status})`,
        description: `${processed}/${total} imagini reușite${aiFails ? ` · ${aiFails} eșecuri AI (fallback crop aplicat)` : ""}.`,
        variant: status === "failed" ? "destructive" : "default",
      });
    } catch (e: any) {
      toast({ title: "Eroare AI", description: e?.message || "Apel eșuat către process-listing-images.", variant: "destructive" });
    } finally {
      setAiCleaning(false);
    }
  }, [row.id, aiCleaning]);


  useEffect(() => {
    let cancel = false;
    if (!row.original_source_url) { setProspect({ id: null, phone: null }); return; }
    supabase
      .from("prospect_listings")
      .select("id, contact_phone, phone_normalized")
      .eq("source_url", row.original_source_url)
      .maybeSingle()
      .then(({ data }) => {
        if (cancel) return;
        const d = data as any;
        setProspect({
          id: d?.id ?? null,
          phone: d?.phone_normalized || d?.contact_phone || null,
        });
      });
    return () => { cancel = true; };
  }, [row.original_source_url]);

  const log = row.sanitization_log || {};
  const removedPhrases: string[] = Array.isArray(log.removed_phrases) ? log.removed_phrases : [];
  const rawHtml = useMemo(
    () => highlightRaw(row.original_description_raw || "(fără text original)", removedPhrases),
    [row.original_description_raw, removedPhrases],
  );
  const sanitizedHtml = useMemo(
    () => highlightSanitized(row.long_description_ro || row.description_ro || ""),
    [row.long_description_ro, row.description_ro],
  );
  const price = row.listing_type === "vanzare" ? row.capital_necesar : row.base_price_per_night;
  const priceSuffix = row.listing_type === "inchiriere" ? "/lună"
    : row.listing_type === "cazare" ? "/noapte" : "";

  return (
    <div ref={registerRef} onClick={onFocusCard}>
    {confirm.dialog}
    <Card className={`border-2 transition-all ${focused ? "ring-2 ring-primary/60 ring-offset-2 ring-offset-background" : ""} ${checked ? "border-emerald-500/50 bg-emerald-50/30 dark:bg-emerald-950/10" : "border-border"}`}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <Checkbox checked={checked} onCheckedChange={onToggle} className="mt-1" />
            <div className="min-w-0">
              <CardTitle className="text-base truncate">{row.name}</CardTitle>
              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted-foreground">
                <span>{row.location}</span>
                {row.listing_type && <Badge variant="outline" className="text-xs">{row.listing_type}</Badge>}
                {price ? <span>{price.toLocaleString("ro-RO")} €{priceSuffix}</span> : null}
                {row.rooms ? <span>· {row.rooms} cam</span> : null}
                {row.size ? <span>· {row.size} m²</span> : null}
                {row.import_source ? <Badge variant="secondary" className="text-xs">{row.import_source}</Badge> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                {log.removed_phones > 0 && (
                  <Badge variant="destructive" className="text-xs">📞 {log.removed_phones} telefoane</Badge>
                )}
                {log.removed_emails > 0 && (
                  <Badge variant="destructive" className="text-xs">✉️ {log.removed_emails} emailuri</Badge>
                )}
                {log.removed_addresses > 0 && (
                  <Badge variant="destructive" className="text-xs">📍 {log.removed_addresses} adrese</Badge>
                )}
                {removedPhrases.length > 0 && (
                  <Badge variant="destructive" className="text-xs">🚫 {removedPhrases.length} fraze</Badge>
                )}
                {log.ai_rewritten && (
                  <Badge className="text-xs bg-emerald-600 text-white"><Sparkles className="h-3 w-3 mr-1" />AI rescris</Badge>
                )}
                {row.images_processing_status === "completed" && (
                  <Badge className="text-xs bg-indigo-600 text-white">🖼️ Imagini Sanitizate AI</Badge>
                )}
                {row.images_processing_status === "processing" && (
                  <Badge variant="outline" className="text-xs">⏳ Procesare imagini…</Badge>
                )}
                {row.images_processing_status === "fallback_failed" && (
                  <Badge
                    className="text-xs bg-orange-600 text-white animate-pulse"
                    title="Inpainting AI a eșuat (timeout / eroare API). Imaginile afișate sunt originalele și conțin watermark-ul portalului sursă."
                  >
                    ⚠️ Alertă: Watermark Neprocesat - API Timeout
                  </Badge>
                )}
                {row.images_processing_status === "failed" && (
                  <Badge variant="destructive" className="text-xs">⚠️ Imagini neprocesate</Badge>
                )}
              </div>
            </div>
          </div>
          {row.original_source_url && (
            <Button variant="ghost" size="sm" asChild>
              <a href={row.original_source_url} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <OriginalContactReveal sourceUrl={row.original_source_url} />

        {/* Split-screen diff */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="flex items-center gap-2 mb-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              <FileText className="h-3 w-3" />Original (raw)
            </div>
            <div
              className="prose prose-sm max-w-none text-sm leading-relaxed max-h-80 overflow-y-auto whitespace-pre-wrap"
              dangerouslySetInnerHTML={{ __html: rawHtml }}
            />
          </div>
          <div className="rounded-lg border bg-emerald-50/30 dark:bg-emerald-950/10 p-3">
            <div className="flex items-center gap-2 mb-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
              <Sparkles className="h-3 w-3" />Sanitizat + AI
            </div>
            <div className="text-sm font-semibold mb-1">{row.name}</div>
            {row.description_ro && (
              <div className="text-xs italic text-muted-foreground mb-2">{row.description_ro}</div>
            )}
            <div
              className="prose prose-sm max-w-none text-sm leading-relaxed max-h-72 overflow-y-auto whitespace-pre-wrap"
              dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
            />
            {images.length > 0 && (
              <div className="grid grid-cols-4 gap-1 mt-3">
                {images.slice(0, 8).map((src, i) => (
                  <div key={`${src}-${i}`} className="relative group aspect-square">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setLightboxIdx(i); }}
                      className="block w-full h-full rounded border overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary"
                      title="Click pentru a vizualiza"
                      aria-label={`Vizualizează fotografia ${i + 1}`}
                    >
                      <img
                        src={src}
                        alt={`${row.name} ${i + 1}`}
                        className="w-full h-full object-cover transition-transform group-hover:scale-105"
                        loading="lazy"
                      />
                    </button>
                    {i === 7 && images.length > 8 && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/55 text-white text-sm font-semibold rounded">
                        +{images.length - 8}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); deleteImage(i); }}
                      disabled={deletingIdx === i}
                      title="Șterge această fotografie"
                      aria-label={`Șterge fotografia ${i + 1}`}
                      className="absolute top-1 right-1 p-1 rounded-full bg-destructive text-destructive-foreground opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shadow-md hover:scale-110 disabled:opacity-60"
                    >
                      {deletingIdx === i
                        ? <Loader2 className="h-3 w-3 animate-spin" />
                        : <Trash2 className="h-3 w-3" />}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {lightboxIdx !== null && images[lightboxIdx] && (
              <div
                className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center p-4"
                onClick={() => setLightboxIdx(null)}
                role="dialog"
                aria-modal="true"
              >
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setLightboxIdx(null); }}
                  className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
                  aria-label="Închide"
                >
                  <X className="h-6 w-6" />
                </button>
                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setLightboxIdx((idx) => (idx! - 1 + images.length) % images.length); }}
                      className="absolute left-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
                      aria-label="Anterioară"
                    >
                      <ChevronLeft className="h-7 w-7" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setLightboxIdx((idx) => (idx! + 1) % images.length); }}
                      className="absolute right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
                      aria-label="Următoarea"
                    >
                      <ChevronRight className="h-7 w-7" />
                    </button>
                  </>
                )}
                <div className="max-w-6xl w-full" onClick={(e) => e.stopPropagation()}>
                  <img
                    src={images[lightboxIdx]}
                    alt={`${row.name} ${lightboxIdx + 1}`}
                    className="w-full max-h-[85vh] object-contain rounded-lg"
                  />
                  <div className="text-center mt-3 text-white/80 text-sm">
                    {lightboxIdx + 1} / {images.length}
                  </div>
                </div>
              </div>
            )}


          </div>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t">
          <Button
            size="lg"
            onClick={onApprove}
            disabled={acting}
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {acting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <CheckCircle2 className="h-5 w-5 mr-2" />}
            Aprobă & Publică
          </Button>
          <Button size="lg" variant="outline" onClick={onEdit} disabled={acting}>
            <Pencil className="h-5 w-5 mr-2" />
            Editează Rapid
          </Button>
          <Button
            size="lg"
            variant="outline"
            onClick={onReject}
            disabled={acting}
            className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"
          >
            <XCircle className="h-5 w-5 mr-2" />
            Respinge
          </Button>
        </div>

        {/* Mark as agency + AI watermark cleanup */}
        <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-muted-foreground">
            {prospect?.phone
              ? <>Telefon implicit: <span className="font-mono font-medium text-foreground">{prospect.phone}</span></>
              : "Telefon implicit indisponibil — se va bloca doar domeniul."}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onAiClean}
              disabled={acting || aiCleaning || !row.images?.length}
              title="Rulează Dewatermark AI peste toate imaginile acestui anunț (folosește credite API)."
              className="border-indigo-500/40 text-indigo-700 hover:bg-indigo-600 hover:text-white dark:text-indigo-300"
            >
              {aiCleaning ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Wand2 className="h-4 w-4 mr-1.5" />}
              Curăță cu AI (Dewatermark)
            </Button>
            <MarkAsAgencyButton
              id={prospect?.id ?? undefined}
              source="prospect_listings"
              phone={prospect?.phone ?? undefined}
              url={row.original_source_url ?? undefined}
              contextLabel={`FastReview · ${row.name ?? row.id}`}
              label="Marchează ca Agenție"
              onMarked={onMarkedAgency}
              disabled={acting}
            />
          </div>
        </div>

      </CardContent>
    </Card>
    </div>
  );
}
