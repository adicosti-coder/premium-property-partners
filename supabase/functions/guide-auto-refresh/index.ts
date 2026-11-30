// Ghid Turistic Timișoara — actualizare automată lunară din surse oficiale.
// Rulat de automation-orchestrator (job `content.tourist_guide_refresh`, lunar).
// Citește direct paginile oficiale (fără Firecrawl), cere AI-ului să revizuiască
// textul RO/EN păstrând structura și imaginile, aplică verificări deterministe
// și publică doar dacă trec; versiunea anterioară e păstrată în config.backup.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { AIError, callAI, MODELS } from "../_shared/aiClient.ts";
import { checkGuideRevision } from "./checks.ts";

const JOB_KEY = "content.tourist_guide_refresh";
const SLUG = "ghid-turistic-timisoara-atractii-activitati";
const SOURCES = [
  "https://www.timisoara-info.ro/ro/",
  "https://www.primariatm.ro/",
  "https://www.stpt.ro/",
  "https://www.muzeulbanatului.ro/",
  "https://www.ort.ro/",
];

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ").trim().slice(0, 6000);
}

async function readSource(url: string): Promise<{ url: string; text: string } | null> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": "RealTrust guide refresher" }, signal: AbortSignal.timeout(12_000) });
    if (!r.ok) return null;
    const text = htmlToText(await r.text());
    return text.length > 200 ? { url, text } : null;
  } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: jobRow } = await sb.from("automation_jobs").select("config").eq("job_key", JOB_KEY).maybeSingle();
  const cfg = (jobRow?.config ?? {}) as Record<string, unknown>;
  const body = await req.json().catch(() => ({})) as { manual?: boolean };
  if (cfg.paused && !body.manual) return json({ paused: true, reason: cfg.paused_reason ?? null });

  const { data: art, error } = await sb.from("blog_articles").select("id, content, content_en").eq("slug", SLUG).maybeSingle();
  if (error || !art) return json({ error: "Ghidul nu a fost găsit" }, 404);

  const sources = (await Promise.all(SOURCES.map(readSource))).filter(Boolean) as { url: string; text: string }[];
  if (sources.length < 2) return json({ skipped: true, reason: `Doar ${sources.length} surse oficiale accesibile` });

  const today = new Date().toISOString().slice(0, 10);
  const sys = `Ești editorul ghidului turistic al realtrust.ro despre Timișoara (jud. Timiș). Primești ghidul actual (RO și EN, Markdown) și textul curent al unor site-uri oficiale.
Reguli stricte:
- Păstrează structura, titlurile, imaginile, creditele foto și linkurile existente.
- Modifică DOAR informații practice contrazise sau completate clar de sursele oficiale (program, tarife, evenimente, transport). Nu inventa nimic; dacă sursele nu spun, lași textul cum e.
- Nu menționa București sau alte orașe ca bază. Nu adăuga cifre comerciale RealTrust.
- Actualizează data de verificare la ${today} în ambele limbi.
- Versiunea EN trebuie să reflecte aceleași schimbări.
Răspunde JSON: content_ro, content_en, changes (listă scurtă în română; goală dacă nimic de schimbat).`;
  const user = `GHID RO:\n${art.content}\n\nGHID EN:\n${art.content_en ?? ""}\n\nSURSE OFICIALE:\n${sources.map((s) => `### ${s.url}\n${s.text}`).join("\n\n")}`;

  let out: { content_ro: string; content_en: string; changes: string[] };
  try {
    const r = await callAI({
      model: MODELS.text, fallbackModel: MODELS.fallback, label: "guide-refresh", timeoutMs: 90_000,
      messages: [{ role: "system", content: sys }, { role: "user", content: user }],
      schema: { name: "guide_revision", schema: {
        type: "object", additionalProperties: false, required: ["content_ro", "content_en", "changes"],
        properties: { content_ro: { type: "string" }, content_en: { type: "string" }, changes: { type: "array", items: { type: "string" } } },
      } },
    });
    out = r.content;
  } catch (e) {
    const status = e instanceof AIError ? e.status : 500;
    const msg = e instanceof Error ? e.message : String(e);
    if (status === 402 || status === 403) {
      await sb.from("automation_jobs").update({ config: { ...cfg, paused: true, paused_reason: `AI ${status}: ${msg}` } }).eq("job_key", JOB_KEY);
      return json({ paused: true, reason: msg });
    }
    return json({ error: msg }, 502);
  }

  const ro = checkGuideRevision(art.content ?? "", out.content_ro);
  const en = checkGuideRevision(art.content_en ?? "", out.content_en);
  if (!ro.ok || !en.ok) return json({ skipped: true, reason: "Verificări eșuate", ro: ro.reasons, en: en.reasons });
  if (!out.changes?.length) return json({ ok: true, changed: false });

  const { error: upErr } = await sb.from("blog_articles")
    .update({ content: out.content_ro, content_en: out.content_en, updated_at: new Date().toISOString() }).eq("id", art.id);
  if (upErr) return json({ error: upErr.message }, 500);
  await sb.from("automation_jobs").update({ config: { ...cfg, paused: false, paused_reason: null,
    backup: { at: new Date().toISOString(), content: art.content, content_en: art.content_en },
    last_changes: out.changes, last_sources: sources.map((s) => s.url) } }).eq("job_key", JOB_KEY);
  return json({ ok: true, changed: true, changes: out.changes });
});
