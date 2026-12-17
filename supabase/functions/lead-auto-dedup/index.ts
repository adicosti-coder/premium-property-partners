// lead-auto-dedup — deduplicare între surse, reversibilă și cu jurnal.
// Același apartament pe mai multe portaluri apare o singură dată în coadă:
// primarul e anunțul cel mai complet, variantele primesc duplicate_of,
// fiecare schimbare e jurnalizată în prospect_data_cleanup_log (anulare =
// reaplicarea valorilor vechi). Fără ștergeri, fără is_active=false, fără
// mesaje spre proprietari. dry_run raportează grupurile fără scriere.
// Reguli: _shared/crossSourceDedup.ts (testat în src/lib/crossSourceDedup.test.ts).
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import {
  cleanupLogRows, dedupPlan, groupDuplicates, type DedupRow,
} from "../_shared/crossSourceDedup.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const FIELDS =
  "id, source_platform, source_url, duplicate_of, contact_phone, phone_normalized, zone, location, rooms, size, price, images, created_at, last_seen_at, is_active";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const dryRun = body?.dry_run === true;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  const { data, error } = await supabase
    .from("prospect_listings")
    .select(FIELDS)
    .eq("is_active", true)
    .is("duplicate_of", null)
    .in("lifecycle_status", ["to_review", "new"])
    .order("created_at", { ascending: true })
    .limit(2000);
  if (error) return json({ error: error.message, dry_run: dryRun }, 500);

  const rows = (data ?? []) as DedupRow[];
  const groups = groupDuplicates(rows);
  const batch = `cross-source-dedup-${new Date().toISOString().slice(0, 10)}`;
  const plan = dedupPlan(groups, batch);
  const variants = groups.reduce((n, g) => n + g.variants.length, 0);
  const sampleGroups = groups.slice(0, 10).map((g) => ({
    key: g.key,
    primary: g.primary.id,
    duplicates: g.variants.map((v) => v.id),
  }));

  if (dryRun || plan.length === 0) {
    return json({
      dry_run: dryRun, batch, scanned: rows.length,
      duplicate_groups: groups.length, would_mark_duplicates: variants,
      planned_changes: plan.length, sample_groups: sampleGroups,
    });
  }

  // Jurnalul întâi: dacă scrierea eșuează, nicio schimbare nu rămâne fără urmă.
  const { error: logError } = await supabase
    .from("prospect_data_cleanup_log")
    .insert(cleanupLogRows(plan));
  if (logError) return json({ error: `journal: ${logError.message}`, dry_run: false }, 500);

  let applied = 0;
  const failures: string[] = [];
  for (const entry of plan) {
    const { error: updateError } = await supabase
      .from("prospect_listings")
      .update({ [entry.field]: entry.new_value })
      .eq("id", entry.listing_id);
    if (updateError) failures.push(`${entry.listing_id}:${entry.field}`);
    else applied++;
  }

  return json({
    dry_run: false, batch, scanned: rows.length,
    duplicate_groups: groups.length, duplicates_marked: variants,
    planned_changes: plan.length, applied, failures,
    sample_groups: sampleGroups,
  }, failures.length ? 500 : 200);
});
