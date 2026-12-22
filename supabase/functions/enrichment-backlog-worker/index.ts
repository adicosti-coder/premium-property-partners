// Backlog worker — îmbogățește previzualizarea anunțurilor de proprietari
// (titlu/descriere/poze pentru pasul 2 și publicare), cu reluări pe
// „failed” (backoff exponențial) și pe „processing” blocat.
// Invocă enrich-prospect-listing cu webhook secret (service-role).
// Cron: */5 minute. Manual: buton din AutoPublishListingsPanel.
//
// Selecția lotului e politica unică din _shared/enrichmentQueuePolicy.ts
// (diagnostic 19 dec 2026 seara): înainte, „pending” se citea cele mai
// noi întâi (restanța din mai 2026 îmbătrânea la nesfârșit), „failed”
// primea doar locurile rămase (reluările nu ajungeau niciodată în lot),
// „processing” blocat nu era reluat, agențiile cunoscute consumau
// îmbogățiri, iar apelul nu avea timeout.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import {
  AI_QUOTA_ERROR,
  aiQuotaNextRetryAt,
  ENRICHMENT_MAX_ATTEMPTS,
  enrichmentDecision,
  enrichmentRunHasBudget,
  rankEnrichmentCandidates,
} from "../_shared/enrichmentQueuePolicy.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-cron-secret",
};

const BACKOFF_MIN = [15, 60, 240]; // 15min, 1h, 4h

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Cronul trimite x-cron-secret; requireAdmin îl respingea cu 401 și
  // backlog-ul rămânea „pending” cu 0 încercări (diagnostic 19 dec 2026).
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const SB_URL = Deno.env.get("SUPABASE_URL")!;
  const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sb = createClient(SB_URL, SB_KEY);

  let batch = 5;
  try {
    const body = await req.json().catch(() => ({}));
    if (typeof body?.batch_size === "number") batch = Math.min(15, Math.max(1, body.batch_size));
  } catch (_) { /* ignore */ }

  const nowMs = Date.now();

  // Citim larg (pending + failed + processing), ca filtrarea din
  // politică să nu lase lotul gol; rangul decide, nu ordinea citirii.
  const { data, error } = await sb
    .from("prospect_listings")
    .select(
      "id, prospect_type, seller_type, agency_suspicion_score, phone_normalized, contact_phone, lead_score, price, size, rooms, enrichment_status, enrichment_attempts, enrichment_next_retry_at, enrichment_error, created_at, updated_at",
    )
    // Fără filtru pe prospect_type (diagnostic 20 dec 2026): pending-urile
    // active erau toate 'necunoscut', filtrul 'proprietar' alegea 0 la
    // fiecare rulare cron. Agențiile cunoscute ies prin politică.
    .eq("is_active", true)
    .not("source_url", "is", null)
    .or(
      "enrichment_status.is.null,enrichment_status.eq.pending,enrichment_status.eq.failed,enrichment_status.eq.processing,enrichment_error.eq.ai_rewrite_skipped",
    )
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const rows = data ?? [];
  const candidates = rankEnrichmentCandidates(rows, batch, nowMs);
  const skippedKnownAgencies = rows.filter(
    (r) => enrichmentDecision(r, nowMs).reason === "known_agency",
  ).length;
  const selectedByStatus: Record<string, number> = {};
  for (const cand of candidates) {
    const status = cand.enrichment_status ?? "pending";
    selectedByStatus[status] = (selectedByStatus[status] ?? 0) + 1;
  }

  const eligibleCandidates = rows.filter(
    (r) => enrichmentDecision(r, nowMs).eligible,
  ).length;
  const results: { id: string; ok: boolean; error?: string }[] = [];
  let deferredBudget = 0;

  for (const cand of candidates) {
    // Buget de rulare: candidatul nepornit rămâne „pending” neatins,
    // fără încercare arsă, pentru rularea următoare de peste 5 minute.
    if (results.length > 0 && !enrichmentRunHasBudget(nowMs, Date.now())) {
      deferredBudget = candidates.length - results.length;
      break;
    }
    const nextAttempt = (cand.enrichment_attempts ?? 0) + 1;
    // mark processing + increment attempts upfront (so concurrent runs don't double-pick)
    await sb.from("prospect_listings")
      .update({
        enrichment_status: "processing",
        enrichment_attempts: nextAttempt,
        enrichment_error: null,
      })
      .eq("id", cand.id);

    try {
      const resp = await fetch(`${SB_URL}/functions/v1/enrich-prospect-listing`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-secret": SB_KEY,
          "apikey": SB_KEY,
        },
        body: JSON.stringify({ prospect_id: cand.id }),
        // Un apel blocat nu mai ține tot lotul; eroarea intră în
        // backoff și se reia la scadență, ca orice eșec tranzitoriu.
        signal: AbortSignal.timeout(90_000),
      });

      if (!resp.ok) {
        const txt = await resp.text();
        throw new Error(`enrich HTTP ${resp.status}: ${txt.slice(0, 200)}`);
      }
      const out = await resp.json().catch(() => ({}));
      if (out?.quota_exhausted) {
        // Cotă AI epuizată: anunțul rămâne în coadă cu backoff lung,
        // iar lotul se oprește — restul ar eșua identic și ar arde
        // încercări degeaba. Nicio rută plătită.
        await sb.from("prospect_listings").update({
          enrichment_status: "failed",
          enrichment_error: AI_QUOTA_ERROR,
          enrichment_next_retry_at: aiQuotaNextRetryAt(nextAttempt, Date.now()),
        }).eq("id", cand.id);
        results.push({ id: cand.id, ok: false, error: AI_QUOTA_ERROR });
        deferredBudget = candidates.length - results.length;
        break;
      }
      results.push({ id: cand.id, ok: true });
    } catch (e) {
      const msg = (e as Error).message?.slice(0, 400) || "unknown";
      const backoffIdx = Math.min(nextAttempt - 1, BACKOFF_MIN.length - 1);
      const nextRetry = nextAttempt >= ENRICHMENT_MAX_ATTEMPTS
        ? null
        : new Date(Date.now() + BACKOFF_MIN[backoffIdx] * 60_000).toISOString();
      await sb.from("prospect_listings").update({
        enrichment_status: "failed",
        enrichment_error: msg,
        enrichment_next_retry_at: nextRetry,
      }).eq("id", cand.id);
      results.push({ id: cand.id, ok: false, error: msg });
    }
  }

  const ok = results.filter((r) => r.ok).length;
  return new Response(JSON.stringify({
    ok: true,
    picked: candidates.length,
    rows_considered: rows.length,
    eligible_candidates: eligibleCandidates,
    deferred_budget: deferredBudget,
    succeeded: ok,
    failed: results.length - ok,
    skipped_known_agencies: skippedKnownAgencies,
    selected_by_status: selectedByStatus,
    results,
  }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
