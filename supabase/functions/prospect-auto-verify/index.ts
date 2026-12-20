// Verificare automată în fundal pentru anunțurile noi de proprietari:
//   1. scor AI (prospect-ai-scorer) — ieftin, înaintea telefonului
//   2. telefon (prospect-listings-fetch-phone)
//   3. analiză poze (property-vision-score)
//
// Rulează din cron sau imediat după o căutare în Admin ("verificare în fundal"),
// cu lot limitat, lease single-flight, marcare idempotentă și circuit breaker.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import {
  AUTO_VERIFY_PLATFORM_PATTERNS,
  AUTO_VERIFY_WINDOW_DAYS,
  needsAiScore,
  needsOwnerRescore,
  rankAutoVerifyCandidates,
} from "../_shared/verificationQueuePolicy.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Fragmente potrivite cu valorile stocate la ingest („Publi24”, „OLX”, …);
// „publi24.ro”/„olx.ro” nu se potriveau niciodată și blocau coada.
const PLATFORMS = AUTO_VERIFY_PLATFORM_PATTERNS;
const RETRY_AFTER_MIN = 20;
const LEASE_MINUTES = 5;
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

  try {
    const body = await req.json().catch(() => ({} as Record<string, unknown>));
    const ids = Array.isArray(body.prospect_ids) ? (body.prospect_ids as string[]).slice(0, 25) : null;
    const urls = Array.isArray(body.source_urls) ? (body.source_urls as string[]).slice(0, 40) : null;
    let limit = Math.max(1, Math.min(10, Number(body.limit) || 3));
    const resume = body.resume === true;

    // ── circuit breaker + single-flight lease ───────────────────────────────
    const { data: state } = await supabase
      .from("prospect_auto_verify_state")
      .select("paused, pause_reason, lease_until, updated_at")
      .eq("id", 1)
      .maybeSingle();

    // Scorul rulează pe Ember (17 dec 2026), fără cota gratuită Gemini.
    // Pauza se ridică explicit cu resume=true (sau manual din Admin);
    // hard-errors (402/403) rămân singurul motiv de oprire ca siguranță.
    if (resume) {
      await supabase.from("prospect_auto_verify_state")
        .update({ paused: false, pause_reason: null, updated_at: new Date().toISOString() }).eq("id", 1);
    } else if (state?.paused) {
      return json({ skipped: "paused", reason: state.pause_reason });
    }

    const now = Date.now();
    if (state?.lease_until && new Date(state.lease_until).getTime() > now) {
      return json({ skipped: "already_running", lease_until: state.lease_until });
    }
    await supabase.from("prospect_auto_verify_state").update({
      lease_until: new Date(now + LEASE_MINUTES * 60_000).toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", 1);

    const releaseLease = () =>
      supabase.from("prospect_auto_verify_state")
        .update({ lease_until: null, last_run_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", 1);

    // ── candidați ──────────────────────────────────────────────────────────
    const targeted = !!(ids?.length || urls?.length);
    let q = supabase
      .from("prospect_listings")
      .select("id, source_url, source_platform, phone_normalized, contact_phone, ai_scored_at, lead_score, quality_score, images, auto_verify_attempts, seller_type, agency_suspicion_score, created_at")
      .eq("is_active", true)
      .not("source_url", "is", null)
      // Fără filtru pe încercări aici: plafonul îl aplică politica
      // unică, cu excepția rescorării proprietarilor cu scor vechi
      // ≤60 (20 dec 2026: 8 din 23 aveau încercările epuizate).
      // Cronul golește restanța de la cele mai vechi; țintit, ordinea nu contează.
      .order("created_at", { ascending: !targeted })
      // Citim larg (500), nu doar cele mai vechi 60: la diagnosticul din
      // 19 dec 2026, 19 din 33 de nescorate rămâneau dincolo de fereastra
      // citită și nu intrau niciodată în lot. Rangarea pe nevoie
      // (nescorate primele) se face în politica unică.
      .limit(targeted ? limit : 500);

    if (ids?.length) {
      q = q.in("id", ids);
    } else if (urls?.length) {
      q = q.in("source_url", urls);
    } else {
      const platformFilter = PLATFORMS.map((p) => `source_platform.ilike.%${p}%`).join(",");
      q = q
        .or(platformFilter)
        .gte("created_at", new Date(now - AUTO_VERIFY_WINDOW_DAYS * 86_400_000).toISOString())
        .or(`auto_verify_last_at.is.null,auto_verify_last_at.lt.${new Date(now - RETRY_AFTER_MIN * 60_000).toISOString()}`);
    }

    const { data: candidates, error: candErr } = await q;
    if (candErr) throw candErr;

    // Agențiile cunoscute nu mai consumă încercări de verificare;
    // nescoratele trec primele (vezi rankAutoVerifyCandidates).
    const pending = rankAutoVerifyCandidates(candidates ?? [], limit);
    const selectedByNeed = {
      unscored: pending.filter((r) => !r.ai_scored_at).length,
      rescore: pending.filter((r) => needsOwnerRescore(r)).length,
      phone_only: pending.filter(
        (r) =>
          r.ai_scored_at &&
          !needsOwnerRescore(r) &&
          !r.phone_normalized &&
          !r.contact_phone,
      ).length,
      photos_only: pending.filter(
        (r) =>
          r.ai_scored_at &&
          !needsOwnerRescore(r) &&
          (r.phone_normalized || r.contact_phone),
      ).length,
    };
    if (pending.length === 0) {
      await releaseLease();
      return json({ success: true, processed: 0, note: "nothing_to_verify" });
    }

    // Buget total sub limita platformei; fiecare apel are propriul plafon.
    const deadline = now + 110_000;
    const callFn = async (name: string, payload: unknown) => {
      const remaining = deadline - Date.now() - 5_000;
      if (remaining < 5_000) return { status: 0, ok: false, data: { timeout: true } as any };
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.min(45_000, remaining));
      try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SERVICE_KEY}`,
            "x-webhook-secret": SERVICE_KEY,
          },
          body: JSON.stringify(payload),
          signal: ctrl.signal,
        });
        const text = await res.text();
        let parsed: any = {};
        try { parsed = JSON.parse(text); } catch { /* text simplu */ }
        return { status: res.status, ok: res.ok, data: parsed };
      } catch {
        // Timeout propriu: tratat ca „reîncercare mai târziu".
        return { status: 504, ok: false, data: { timeout: true } };
      } finally {
        clearTimeout(timer);
      }
    };

    const results: Array<Record<string, unknown>> = [];
    let paused: string | null = null;

    for (const row of pending) {
      if (Date.now() > deadline - 15_000) break;
      // Marcăm încercarea înainte de apeluri, ca un anunț lent să nu fie reluat la nesfârșit.
      await supabase.from("prospect_listings").update({
        auto_verify_attempts: (row.auto_verify_attempts ?? 0) + 1,
        auto_verify_last_at: new Date().toISOString(),
      }).eq("id", row.id);
      const steps: Record<string, string> = {};

      if (needsAiScore(row)) {
        const rescore = needsOwnerRescore(row);
        // Scorerul sare peste anunțurile deja scorate fără `force`
        // („already scored”, răspuns 200): rescorarea selecta
        // candidații, dar scorul proaspăt nu se scria niciodată
        // (20 dec 2026: 6 selectați la 12:25 EET, ai_scored_at
        // neschimbat, pasul raportat totuși „rescored”).
        const r = await callFn("prospect-ai-scorer", {
          prospect_id: row.id,
          force: rescore,
        });
        if (r.status === 402 || r.status === 403 || r.data?.code === "ember_billing_or_key" || r.data?.code === "ember_key_missing") {
          paused = r.data?.error || `scoring_blocked_${r.status}`;
          steps.score = "blocked";
        } else if (r.status === 429 || r.status >= 500 || r.data?.skipped) {
          // „serviciu supraaglomerat" sau scorerul a sărit peste
          // anunț: nu blocăm anunțul și nu raportăm un scor care
          // nu s-a scris — se reia la următoarea rulare.
          steps.score = "retry_later";
        } else {
          steps.score = r.ok
            ? rescore
              ? "rescored"
              : "scored"
            : `error_${r.status}`;
        }
      } else {
        steps.score = "existing";
      }

      // Telefonul după scor: căutarea lui e pasul scump (până la 45 s)
      // și nu mai are voie să consume bugetul rulării înainte ca scorul
      // Ember (ieftin, secunde) să fie scris — altfel încercarea se arde
      // fără scor (diagnostic 19 dec 2026: 33 nescorate, 6 atinse/zi).
      if (!paused && !row.phone_normalized && !row.contact_phone) {
        const r = await callFn("prospect-listings-fetch-phone", { prospect_id: row.id });
        steps.phone = r.data?.found ? "found" : r.ok ? "not_found" : `error_${r.status}`;
      } else {
        steps.phone = row.phone_normalized || row.contact_phone ? "existing" : "skipped";
      }

      if (row.quality_score === null && Array.isArray(row.images) && row.images.length > 0 && !paused) {
        const r = await callFn("property-vision-score", { prospect_id: row.id });
        if (r.status === 402 || r.status === 403) {
          // Analiza pozelor rămâne pe Gemini; cota ei epuizată nu mai
          // oprește verificarea proprietarilor (scorul e pe Ember).
          steps.photos = "retry_later";
        } else {
          steps.photos = r.ok ? "analyzed" : r.status === 429 || r.status >= 500 ? "retry_later" : `error_${r.status}`;
        }
      } else {
        steps.photos = row.quality_score !== null ? "existing" : "no_images";
      }

      const retryLater = Object.values(steps).includes("retry_later");
      await supabase.from("prospect_listings").update({
        auto_verify_status: paused ? "blocat" : retryLater ? "reîncercare" : "verificat",
      }).eq("id", row.id);

      results.push({ id: row.id, ...steps });
      if (paused) break;
    }

    if (paused) {
      await supabase.from("prospect_auto_verify_state").update({
        paused: true,
        pause_reason: String(paused).slice(0, 500),
        updated_at: new Date().toISOString(),
      }).eq("id", 1);
    }
    await releaseLease();

    return json({ success: true, processed: results.length, paused, selected_by_need: selectedByNeed, results });
  } catch (e) {
    await supabase.from("prospect_auto_verify_state")
      .update({ lease_until: null, updated_at: new Date().toISOString() }).eq("id", 1);
    console.error("prospect-auto-verify error:", e);
    return json({ error: (e as Error).message }, 500);
  }
});

