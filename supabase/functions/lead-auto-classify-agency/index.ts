import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { AGENCY_BLOCK_THRESHOLD, autoFirstMessageSkip, isAgencyProspect, NEEDS_PHONE_TAG } from "../_shared/ownerOutreachEligibility.ts";
import { checkAgencyClassification } from "../_shared/liteOutputChecks.ts";
import {
  CLASSIFY_WINDOW_DAYS,
  mergeClassifyCandidatesWithReserve,
  shouldCreateBlacklistApproval,
} from "../_shared/verificationQueuePolicy.ts";
import {
  agencyClassifierAttempts,
  buildEmberAgencyItems,
  buildEmberAgencyPrompt,
  EMBER_AGENCY_MODEL,
  EMBER_AGENCY_SYSTEM_PROMPT,
  markAgencyReason,
  parseEmberAgencyResults,
  runAgencyClassification,
  type AgencyClassifierAttempt,
} from "../_shared/emberAgencyPolicy.ts";
import { GEMINI_FREE_ENDPOINT, GEMINI_FREE_MODEL } from "../_shared/aiCostPolicy.ts";
import { isAiQuotaError } from "../_shared/enrichmentQueuePolicy.ts";
// Lead Auto-Classify Agency — rulat de orchestrator la 20 de minute (job `lead.auto_classify_agency`).
// 1. Anunțurile fără telefon primesc eticheta „necesita-telefon”, dar sunt
//    clasificate și ele (intrarea Ember e anonimizată, fără număr): agențiile
//    ies din coadă la scor ≥85, proprietarii devin „privat” abia când apare
//    numărul (trigger). Fără număr nu se creează propunere de blacklist.
// 2. Până la 40 de anunțuri (≤ 30 de zile, nefinalizate, inclusiv parcate)
//    fără clasificare, cele cu telefon primele:
//    filtrul de cuvinte (cu „fără agenții” și „Imobiliare” din titlu excluse) marchează agențiile fără AI,
//    restul primesc scor Muse Ember direct (secret MODEL_API_KEY, mod Standard, intrare
//    anonimizată ca în testul din 2026-12-15: fără telefon/URL/nume, titlu 120, descriere 240);
//    triggerele din baza de date setează seller_type și blocked_agency.
//    Ember e principalul; Gemini gratuit direct (GEMINI_API_KEY, fără gateway
//    Lovable) intră doar ca rezervă la eroare de furnizor Ember (decizie
//    Adrian, 22 dec 2026, după 402 billing_not_configured), cu aceeași
//    intrare/prompt/schemă și același prag 85. Rezultatul și motivul stocat
//    poartă modelul care a clasificat. Fără nicio cheie sau cu ambii
//    furnizori refuzați, rularea se oprește curat cu eroare, fără scoruri
//    aplicate și fără credite Lovable. Sub pragul de 85 mesajele nu se blochează și anunțul nu e
//    marcat agenție pentru fluxul de mesaje; de la 85 în sus, blacklistul e doar propunere
//    spre aprobare, niciodată automat (decizie Adrian, 16 dec 2026).
//    Un rezultat AI suspect nu primește scor → rămâne „de verificat” + propunere de verificare.
// 3. Cel mult 5 particulari proaspăt clasificați și eligibili sunt trimiși la `outreach-dispatch` (auto),
//    care aplică intervalul 09:00–19:30, limita de 30 de zile pe număr și dezabonările.
// dry_run: citește și clasifică, fără nicio scriere și fără trimitere.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const MODEL = EMBER_AGENCY_MODEL;
const BATCH = 40;
const MAX_BATCH = 40; // tested Ember batch size
const NEEDS_PHONE_BATCH = 500;
const MAX_DISPATCH = 5;
const CLOSED = "(expired,rejected,failed,posted)";
// Semnele deterministe de agenție (nume/titlu/etichete) blochează la prag, fără AI
// și fără propunere de blacklist; scorul AI sub prag nu blochează nimic.
const KEYWORD_AGENCY_SCORE = AGENCY_BLOCK_THRESHOLD;
const APPROVAL_THRESHOLD = AGENCY_BLOCK_THRESHOLD;

type Listing = {
  id: string;
  title: string | null;
  description: string | null;
  contact_name: string | null;
  source_platform: string;
  source_url: string;
  tags: string[] | null;
  seller_type: string | null;
  prospect_type: string | null;
  owner_sentiment: string | null;
  agency_suspicion_score: number | null;
  phone_normalized: string | null;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function classifyBatchWith(
  attempt: AgencyClassifierAttempt,
  batch: ReturnType<typeof buildEmberAgencyItems>,
  apiKey: string,
): Promise<Array<{ id: string; score: number; reason: string }>> {
  const isEmber = attempt.provider === "ember";
  const resp = await fetch(
    isEmber ? "https://api.meta.ai/v1/chat/completions" : GEMINI_FREE_ENDPOINT,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: attempt.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: EMBER_AGENCY_SYSTEM_PROMPT },
          { role: "user", content: buildEmberAgencyPrompt(batch) },
        ],
      }),
      signal: AbortSignal.timeout(120_000),
    },
  );
  if (!resp.ok) {
    // Eroare de furnizor: niciun scor din lot nu se aplică de pe această
    // încercare; rezerva (sau rularea următoare) preia anunțurile.
    throw new Error(
      `${isEmber ? "Meta Model API" : "Gemini direct"} ${resp.status}: ${(await resp.text()).slice(0, 300)}`,
    );
  }
  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content ?? "";
  const { results, missingIds, formatErrors } = parseEmberAgencyResults(content, batch);
  if (formatErrors > 0) {
    console.warn(
      `${attempt.provider} classification format_errors=${formatErrors} missing=${missingIds.length}/${batch.length}`,
    );
  }
  return results;
}

async function classifyBatch(
  items: Listing[],
  keys: { modelApiKey?: string | null; geminiApiKey?: string | null },
) {
  const batch = buildEmberAgencyItems(items);
  const attempts = agencyClassifierAttempts({ ...keys, geminiModel: GEMINI_FREE_MODEL });
  return runAgencyClassification(attempts, (attempt) =>
    classifyBatchWith(
      attempt,
      batch,
      (attempt.provider === "ember" ? keys.modelApiKey : keys.geminiApiKey) ?? "",
    ));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const modelApiKey = Deno.env.get("MODEL_API_KEY");
  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
  if (!modelApiKey && !geminiApiKey) {
    return json({ error: "MODEL_API_KEY și GEMINI_API_KEY lipsesc", step: "config" }, 500);
  }

  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const dryRun = body?.dry_run === true;
  const limit = Math.max(1, Math.min(MAX_BATCH, Number(body?.limit) || BATCH));

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const since = new Date(Date.now() - CLASSIFY_WINDOW_DAYS * 86400_000).toISOString();

  // 1. Fără număr valid → etichetă clară; clasificarea de mai jos le include.
  let needsPhoneTagged = 0;
  {
    const { data: noPhone, error } = await supabase.from("prospect_listings")
      .select("id, tags")
      .is("phone_normalized", null)
      .not("lifecycle_status", "in", CLOSED)
      .or(`tags.is.null,tags.not.cs.{${NEEDS_PHONE_TAG}}`)
      .limit(NEEDS_PHONE_BATCH);
    if (error) return json({ error: error.message, step: "needs_phone", dry_run: dryRun }, 500);
    for (const row of noPhone ?? []) {
      if (!dryRun) {
        const { error: upErr } = await supabase.from("prospect_listings")
          .update({ tags: Array.from(new Set([...(row.tags ?? []), NEEDS_PHONE_TAG])) }).eq("id", row.id);
        if (upErr) continue;
      }
      needsPhoneTagged++;
    }
  }

  // 2. Anunțuri neclasificate (vânzare și închiriere, inclusiv parcate):
  //    cu telefon primele (contactabile), fără telefon umplu lotul, cele
  //    mai vechi întâi, ca restanța să se golească în loc să îmbătrânească.
  const classifySelect =
    "id, title, description, contact_name, source_platform, source_url, tags, seller_type, prospect_type, owner_sentiment, agency_suspicion_score, phone_normalized";
  const { data: withPhone, error } = await supabase
    .from("prospect_listings")
    .select(classifySelect)
    .is("agency_classified_at", null)
    .not("phone_normalized", "is", null)
    .not("lifecycle_status", "in", CLOSED)
    .or("seller_type.is.null,seller_type.neq.agentie")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return json({ error: error.message, dry_run: dryRun }, 500);
  // Citim ambele părți până la lot întreg: rezerva de o treime pentru
  // anunțurile fără telefon (mergeClassifyCandidatesWithReserve) are
  // nevoie de candidați chiar și când cele cu telefon umplu lotul.
  const { data: noPhoneData, error: noPhoneError } = await supabase
    .from("prospect_listings")
    .select(classifySelect)
    .is("agency_classified_at", null)
    .is("phone_normalized", null)
    .not("lifecycle_status", "in", CLOSED)
    .or("seller_type.is.null,seller_type.neq.agentie")
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (noPhoneError) return json({ error: noPhoneError.message, dry_run: dryRun }, 500);
  const withoutPhone = (noPhoneData ?? []) as Listing[];
  const pending = mergeClassifyCandidatesWithReserve(
    (withPhone ?? []) as Listing[],
    withoutPhone,
    limit,
  );
  if (!pending || pending.length === 0) {
    return json({ classified: 0, message: "no_pending", needs_phone_tagged: needsPhoneTagged, dry_run: dryRun });
  }

  let classified = 0;
  let keywordAgencies = 0;
  let approvalsCreated = 0;
  let flagged = 0;
  const sample: Array<{ id: string; score: number | null; reason: string; would_blacklist: boolean; model: string }> = [];
  const now = new Date().toISOString();

  // Filtrul de cuvinte existent: agențiile evidente nu consumă AI.
  const forAi: Listing[] = [];
  for (const l of pending as Listing[]) {
    if (!isAgencyProspect(l)) { forAi.push(l); continue; }
    keywordAgencies++;
    classified++;
    if (sample.length < 10) sample.push({ id: l.id, score: KEYWORD_AGENCY_SCORE, reason: "Semne de agenție (tip contact, nume, titlu sau etichete)", would_blacklist: false, model: "cuvinte-cheie" });
    if (!dryRun) {
      await supabase.from("prospect_listings").update({
        agency_suspicion_score: Math.max(KEYWORD_AGENCY_SCORE, Number(l.agency_suspicion_score ?? 0)),
        agency_suspicion_reason: "Semne de agenție (tip contact, nume, titlu sau etichete)",
        agency_classified_at: now,
      }).eq("id", l.id);
    }
  }

  const touched: string[] = [];
  let classifier: { provider: string; model: string; fallback: boolean; primary_error: string | null } | null = null;
  try {
    const run = forAi.length ? await classifyBatch(forAi, { modelApiKey, geminiApiKey }) : null;
    const results = run?.value ?? [];
    if (run) {
      classifier = {
        provider: run.attempt.provider,
        model: run.attempt.model,
        fallback: run.fellBack,
        primary_error: run.primaryErrors[0]?.slice(0, 300) ?? null,
      };
      if (run.fellBack) {
        console.warn(`agency classification fell back to ${run.attempt.model}: ${classifier.primary_error}`);
      }
    }
    for (const r of results) {
      const src = forAi.find((p) => p.id === r.id);
      const issues = checkAgencyClassification(src, r, APPROVAL_THRESHOLD);
      if (!src) continue;
      const score = Math.max(0, Math.min(100, Math.round(Number(r.score) || 0)));
      const reason = run ? markAgencyReason(r.reason ?? "", run.attempt, run.fellBack) : (r.reason ?? "").slice(0, 200);
      const suspicious = issues.length > 0;
      const wouldBlacklist = shouldCreateBlacklistApproval({
        score,
        threshold: APPROVAL_THRESHOLD,
        suspicious,
        hasPhone: !!src.phone_normalized,
      });
      const agencySuspect = !suspicious && score >= APPROVAL_THRESHOLD;
      if (sample.length < 10) sample.push({ id: r.id, score: suspicious ? null : score, reason, would_blacklist: wouldBlacklist, model: run?.attempt.model ?? MODEL });

      if (suspicious) {
        flagged++;
        if (!dryRun) {
          await supabase.from("automation_approvals").insert({
            job_key: "lead.auto_classify_agency",
            action_type: "review_ai_output",
            entity_type: "prospect_listing",
            entity_id: r.id,
            severity: "warning",
            proposal: { action: "Verifică manual clasificarea AI (rezultat suspect)", score, reason, issues, listing_url: src.source_url },
            evidence: { model: run?.attempt.model ?? MODEL, classifier_provider: run?.attempt.provider ?? "ember", classifier_fallback: run?.fellBack ?? false, issues, classified_at: now },
          });
        }
      }

      if (!dryRun) {
        // Rezultatul suspect nu se aplică: fără scor, anunțul rămâne „de verificat”.
        const update: Record<string, unknown> = suspicious
          ? { agency_suspicion_score: null, agency_suspicion_reason: `Clasificare AI neconcludentă (${issues.join("; ")}) — verificare manuală`.slice(0, 200), agency_classified_at: now }
          : { agency_suspicion_score: score, agency_suspicion_reason: reason, agency_classified_at: now };
        if (agencySuspect) update.tags = Array.from(new Set([...(src.tags ?? []), "agency-suspect"]));
        const { error: upErr } = await supabase.from("prospect_listings").update(update).eq("id", r.id);
        if (!upErr && !suspicious) touched.push(r.id);
      }
      classified++;

      if (wouldBlacklist) {
        if (!dryRun) {
          await supabase.from("automation_approvals").insert({
            job_key: "lead.auto_classify_agency",
            action_type: "auto_blacklist_agency",
            entity_type: "prospect_listing",
            entity_id: r.id,
            severity: score >= 95 ? "critical" : "warning",
            proposal: {
              action: "Setează do_not_call=true și marchează ca agenție",
              score, reason,
              listing_url: src.source_url,
              contact_name: src.contact_name,
            },
            evidence: { ai_score: score, ai_reason: reason, model: run?.attempt.model ?? MODEL, classifier_provider: run?.attempt.provider ?? "ember", classifier_fallback: run?.fellBack ?? false, classified_at: now },
          });
        }
        approvalsCreated++;
      }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Cotă/facturare la ambii furnizori (Ember 402, Gemini 429): anunțurile
    // rămân neclasificate în coadă și rularea următoare (20 min) reia
    // singură după resetare. Răspuns 200 „deferred”, ca jobul să nu se
    // auto-dezactiveze după 5 eșecuri și să nu mai ridice anomalie
    // critică pentru o stare așteptată; niciun scor nu se aplică.
    const statusMatch = msg.match(/\b(402|429)\b/);
    if (statusMatch || isAiQuotaError(0, msg)) {
      console.warn(`agency classification deferred (quota/billing): ${msg.slice(0, 200)}`);
      return json({
        classified,
        keyword_agencies: keywordAgencies,
        deferred: "ai_quota_or_billing",
        pending_ai: forAi.length,
        dry_run: dryRun,
      });
    }
    return json({ error: msg, classified, keyword_agencies: keywordAgencies, dry_run: dryRun }, 500);
  }

  // 3. Primul mesaj pentru particularii proaspăt confirmați (strict, în loturi mici).
  const dispatch = { sent_or_queued: 0, skipped: 0, failed: 0, eligible: 0 };
  if (!dryRun && touched.length) {
    const { data: rows } = await supabase.from("prospect_listings")
      .select("id, seller_type, lead_score, agency_suspicion_score, owner_sentiment, prospect_type, contact_name, title, tags, outreach_status, phone_normalized, contact_phone, is_active, lifecycle_status, expiry_check_status, do_not_call, auto_blacklisted_at, published_at, created_at")
      .in("id", touched);
    const ready = (rows ?? []).filter((p) => autoFirstMessageSkip(p) === null);
    dispatch.eligible = ready.length;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    for (const p of ready.slice(0, MAX_DISPATCH)) {
      try {
        const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/outreach-dispatch`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}`, "x-webhook-secret": serviceKey },
          body: JSON.stringify({ prospect_id: p.id, auto: true }),
          signal: AbortSignal.timeout(12_000),
        });
        const out = await res.json().catch(() => ({}));
        if (res.ok && out?.ok) dispatch.sent_or_queued++;
        else if (res.ok) dispatch.skipped++;
        else { dispatch.failed++; console.error(`outreach-dispatch [${res.status}]`, JSON.stringify(out).slice(0, 300)); }
      } catch (e) {
        dispatch.failed++;
        console.error("outreach-dispatch error", String(e));
      }
    }
  }

  return json({
    dry_run: dryRun,
    classified: dryRun ? 0 : classified,
    would_classify: dryRun ? classified : undefined,
    keyword_agencies: keywordAgencies,
    approvals_created: dryRun ? 0 : approvalsCreated,
    flagged_suspicious: flagged,
    would_create_approvals: dryRun ? approvalsCreated : undefined,
    needs_phone_tagged: needsPhoneTagged,
    classifier,
    batch_size: pending.length,
    first_messages: dispatch,
    sample,
  });
});

