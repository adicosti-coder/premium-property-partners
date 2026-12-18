// Cron edge function: reconstruiește Knowledge Base pe regula de benchmark
// (decizie Adrian, 18 dec 2026) în voice_agent_knowledge_chunks.
// Mediana colectată doar cu minimum 10 anunțuri curate, zonă și camere
// exacte, agențiile excluse; altfel indicele extern cu sursa numită; fără
// indice, niciun chunk (null). Aceleași chunk-uri alimentează vocea,
// WhatsApp și mesajul personalizat (`_shared/knowledgeBaseBenchmark.ts`).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { buildBenchmarkChunks, type KbChunk } from "../_shared/knowledgeBaseBenchmark.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const gate = await requireInternalOrAdmin(req, corsHeaders);
  if (gate) return gate;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const startedAt = Date.now();
  const chunks: KbChunk[] = [];

  // ── 1. Benchmark de piață: anunțuri curate + indice extern ──
  const since = new Date(Date.now() - 180 * 24 * 3600 * 1000).toISOString();
  const { data: leads, error: leadsErr } = await supabase
    .from("prospect_listings")
    .select("zone, category, price, rooms, size, is_active, duplicate_of, seller_type, agency_suspicion_score, private_confirmed_at")
    .gte("created_at", since)
    .not("zone", "is", null)
    .order("created_at", { ascending: false })
    .limit(5000);
  if (leadsErr) console.error("[sync-knowledge] leads err:", leadsErr.message);

  const { data: indices, error: idxErr } = await supabase
    .from("timisoara_market_indices")
    .select("zone_key, rooms, sale_eur_sqm, rent_eur_month, source")
    .limit(500);
  if (idxErr) console.error("[sync-knowledge] indices err:", idxErr.message);

  const benchmarkChunks = buildBenchmarkChunks(leads || [], indices || []);
  chunks.push(...benchmarkChunks);
  const listingsTier = benchmarkChunks.filter((c) => c.metadata.tier === "listings").length;
  const indexTier = benchmarkChunks.filter((c) => c.metadata.tier === "index").length;

  // ── 2. Portofoliul RealTrust, pe locație (date proprii, nu mediană de piață) ──
  const { data: props } = await supabase
    .from("properties")
    .select("location, name, base_price_per_night, capacity, bedrooms")
    .eq("is_active", true)
    .not("location", "is", null)
    .limit(500);

  const propGroups = new Map<string, { zone: string; prices: number[]; names: string[] }>();
  for (const p of props || []) {
    const zone = ((p as any).location as string || "").toString().trim().toLowerCase().replace(/\s+/g, "-");
    const price = Number((p as any).base_price_per_night || 0);
    if (!zone || price <= 0) continue;
    if (!propGroups.has(zone)) propGroups.set(zone, { zone, prices: [], names: [] });
    const g = propGroups.get(zone)!;
    g.prices.push(price);
    if (g.names.length < 3 && (p as any).name) g.names.push((p as any).name);
  }

  for (const [, g] of propGroups) {
    const avg = Math.round(g.prices.reduce((s, v) => s + v, 0) / g.prices.length);
    chunks.push({
      content: `Portofoliul RealTrust ApArt Hotel în ${g.zone}: ${g.prices.length} apartamente administrate în regim hotelier, tarif mediu ${avg} EUR/noapte. Exemple: ${g.names.join(", ")}.`,
      metadata: {
        zone_slug: g.zone,
        portfolio_size: g.prices.length,
        avg_nightly_eur: avg,
        sample_names: g.names,
      },
      tags: ["portfolio", g.zone, "regim_hotelier", "realtrust"],
      zone: g.zone,
      listing_type: "regim_hotelier",
      source: "properties_aggregate",
      confidence: 1,
    });
  }

  // ── 3. Context general, doar cifre aprobate (fără mediană amestecată) ──
  chunks.push({
    content: "Context general Timișoara: randament regim hotelier estimat până la 9,4% net (interval istoric 6,5–9,4%), ocupare 65–75%, administrare RealTrust 15–25% + TVA după pachet. Cifrele de piață pe zonă și camere vin doar din benchmark: mediană colectată cu minimum 10 anunțuri curate sau indice extern numit; fără ele, nu se spune nicio cifră de piață.",
    metadata: { scope: "timisoara_general" },
    tags: ["general", "timisoara", "fallback"],
    zone: null,
    listing_type: null,
    source: "general_market",
    confidence: 0.9,
  });

  // ── 4. Înlocuire atomică a Knowledge Base ──
  const { error: delErr } = await supabase
    .from("voice_agent_knowledge_chunks")
    .delete()
    .in("source", ["scraper_leads_aggregate", "benchmark_index", "properties_aggregate", "general_market"]);
  if (delErr) console.error("[sync-knowledge] delete err:", delErr.message);

  let inserted = 0;
  if (chunks.length) {
    const { error: insErr, count } = await supabase
      .from("voice_agent_knowledge_chunks")
      .insert(chunks, { count: "exact" });
    if (insErr) console.error("[sync-knowledge] insert err:", insErr.message);
    else inserted = count || chunks.length;
  }

  const ms = Date.now() - startedAt;
  console.log(`[sync-knowledge] done in ${ms}ms — ${inserted} chunks (${listingsTier} mediane colectate, ${indexTier} indice extern, ${propGroups.size} portofoliu)`);

  return new Response(
    JSON.stringify({ ok: true, inserted, listings_tier: listingsTier, index_tier: indexTier, portfolio_zones: propGroups.size, ms }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
