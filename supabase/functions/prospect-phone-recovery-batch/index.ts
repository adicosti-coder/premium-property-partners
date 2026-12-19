// Recuperare automată a telefonului pentru anunțurile noi fără număr, toate
// portalurile colectate. Rulează din cron; apelează
// prospect-listings-fetch-phone (calea puternică: 3 reluări, rotație UA,
// proxy stealth) pentru
// anunțurile individuale neîncercate sau scadente la reluare (eroare
// tranzitorie după 6h, „niciun telefon” după 48h, cel mult 3 încercări —
// vezi verificationQueuePolicy). Telefonul găsit pornește automat
// inspecția (trigger DB).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import {
  PHONE_RECOVERY_WINDOW_DAYS,
  isIndividualListingUrl,
  isKnownAgency,
  phoneRecoveryDecision,
  phoneRecoveryPortalKey,
  rankPhoneRecoveryCandidates,
} from "../_shared/verificationQueuePolicy.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-cron-secret",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const BATCH = 8;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sb = createClient(url, key);

  const now = Date.now();
  const since = new Date(now - PHONE_RECOVERY_WINDOW_DAYS * 864e5).toISOString();
  const { data, error } = await sb
    .from("prospect_listings")
    .select(
      "id, source_url, source_platform, admin_notes, seller_type, agency_suspicion_score, price, size, rooms, lead_score, created_at",
    )
    .eq("is_active", true)
    .is("phone_normalized", null)
    .gte("created_at", since)
    // Cele mai vechi întâi: restanța se golește, nu îmbătrânește sub
    // fereastră. Citim larg, ca rândurile epuizate să nu blocheze lotul.
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) return json({ error: error.message }, 500);

  // Lotul mic (8 apeluri scumpe): clasificare înaintea recuperării
  // (neclasificatele doar umplu locurile rămase) și rezervă de lot pe
  // portal, ca Publi24 să nu înfometeze imobiliare.ro/OLX. Agențiile
  // cunoscute nu mai consumă recuperări deloc.
  const individual = (data ?? []).filter((p) =>
    isIndividualListingUrl(p.source_url)
  );
  const skippedAgencies = individual.filter((p) => isKnownAgency(p)).length;
  const eligibleRows = individual.filter(
    (p) => !isKnownAgency(p) && phoneRecoveryDecision(p.admin_notes, now).eligible,
  );
  const todo = rankPhoneRecoveryCandidates(individual, BATCH, now);
  const todoIds = new Set(todo.map((p) => p.id));
  const deferredUnclassified = eligibleRows.filter(
    (p) => p.agency_suspicion_score == null && !todoIds.has(p.id),
  ).length;
  const selectedByPortal: Record<string, number> = {};
  for (const p of todo) {
    const portal = phoneRecoveryPortalKey(p);
    selectedByPortal[portal] = (selectedByPortal[portal] ?? 0) + 1;
  }

  const results: Array<{ id: string; found: boolean; error?: string }> = [];
  for (const p of todo) {
    try {
      const r = await fetch(`${url}/functions/v1/prospect-listings-fetch-phone`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-webhook-secret": key },
        body: JSON.stringify({ prospect_id: p.id, max_attempts: 3 }),
        // 3 reluări x 45s + pauze; un apel blocat nu ține tot lotul.
        signal: AbortSignal.timeout(170_000),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j?.success === false) {
        // Marchează încercarea ca să nu reluăm la nesfârșit același anunț.
        const note = `[recover-phone ${new Date().toISOString().slice(0, 16)}] eroare: ${String(j?.error ?? r.status).slice(0, 120)}`;
        await sb.from("prospect_listings").update({ admin_notes: [p.admin_notes, note].filter(Boolean).join("\n") }).eq("id", p.id);
        results.push({ id: p.id, found: false, error: String(j?.error ?? r.status) });
      } else {
        results.push({ id: p.id, found: !!j?.found });
      }
    } catch (e) {
      // Eroarea de rețea/timeout se marchează ca încercare, altfel același
      // anunț era reluat la fiecare rulare, fără plafon și fără pauză.
      const note = `[recover-phone ${new Date().toISOString().slice(0, 16)}] eroare: ${String(e).slice(0, 120)}`;
      await sb.from("prospect_listings").update({ admin_notes: [p.admin_notes, note].filter(Boolean).join("\n") }).eq("id", p.id);
      results.push({ id: p.id, found: false, error: String(e) });
    }
  }
  return json({
    checked: todo.length,
    recovered: results.filter((r) => r.found).length,
    skipped_known_agencies: skippedAgencies,
    eligible: eligibleRows.length,
    deferred_unclassified: deferredUnclassified,
    selected_by_portal: selectedByPortal,
    results,
  });
});

