// moderation-digest — one summary e-mail of listings that entered the moderation queue since the
// previous digest (pg_cron, every 3h between 08:00 and 20:00 Europe/Bucharest). Sends nothing when empty.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { isDigestHour, moderationDigestEmail, MODERATION_DIGEST_SETTING } from "../_shared/moderationDigest.ts";
import { notifyOwnerTeam } from "../_shared/ownerTeamNotifications.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const dryRun = body?.dry_run === true;
  const now = new Date();
  if (!dryRun && !isDigestHour(now)) return json({ skipped: "outside_schedule" });

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: setting } = await supabase.from("app_settings").select("value").eq("key", MODERATION_DIGEST_SETTING).maybeSingle();
  const since = setting?.value && !Number.isNaN(Date.parse(setting.value)) ? setting.value : null;
  if (!since) return json({ error: "digest watermark missing" }, 500);
  const until = now.toISOString();

  const QUEUE = ["to_review", "new"];
  const [{ data: rows, error }, { count }] = await Promise.all([
    supabase.from("prospect_listings").select("source_platform, price, size, zone, phone_normalized, contact_phone")
      .in("lifecycle_status", QUEUE).gt("created_at", since).lte("created_at", until).limit(2000),
    supabase.from("prospect_listings").select("id", { count: "exact", head: true }).in("lifecycle_status", QUEUE),
  ]);
  if (error) return json({ error: "queue read failed" }, 500);

  const mail = moderationDigestEmail({ since, until, rows: rows ?? [], queueTotal: count ?? 0 });
  if (!mail) return json({ skipped: "nothing_new", since });
  const { total, complete, incomplete, sources, ...email } = mail;
  const summary = { since, until, total, complete, incomplete, sources, queue_total: count ?? 0 };
  if (dryRun) return json({ dry_run: true, ...summary });

  // Compare-and-set on the watermark: a parallel or repeated run cannot send the same window twice.
  const { data: claimed } = await supabase.from("app_settings").update({ value: until, updated_at: until })
    .eq("key", MODERATION_DIGEST_SETTING).eq("value", since).select("key");
  if (!claimed?.length) return json({ skipped: "already_sent" });
  const sent = await notifyOwnerTeam(supabase, email);
  return json({ sent: sent.sent === true, ...summary });
});
