import { firecrawlFetch } from "../_shared/firecrawlBudget.ts";
// SEO Competitor Snapshot — uses Firecrawl to scrape competitor URLs,
// extracts title/meta/h1/schema and asks Gemini to surface the gaps vs our page.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { assertSafePublicUrl, isOwnSiteUrl } from "../_shared/ssrfGuard.ts";
import { scrapeDoHtml } from "../_shared/bookingPage.ts";
import { competitorFallbackHtml } from "../_shared/competitorPageFetch.ts";
import { APPROVED_COMPETITOR_HOSTS, isApprovedCompetitorUrl } from "../_shared/competitorHostPolicy.ts";
import { aiChatKey, aiChatModel, aiChatUrl } from "../_shared/freeAi.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const FIRECRAWL_KEY = Deno.env.get("FIRECRAWL_API_KEY");
const LOVABLE_API_KEY = aiChatKey();

interface ExtractedSeo {
  title: string;
  meta: string;
  h1: string;
  schema_types: string[];
  schema_raw: Array<{ index: number; types: string[]; json: any; valid: boolean; error?: string }>;
  word_count: number;
}

function extractFromHtml(html: string): ExtractedSeo {
  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const metaMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i);
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const schemaMatches = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const schemaTypes: string[] = [];
  const schemaRaw: ExtractedSeo["schema_raw"] = [];
  schemaMatches.forEach((m, idx) => {
    const raw = m[1].trim();
    try {
      const obj = JSON.parse(raw);
      const list = Array.isArray(obj) ? obj : [obj];
      const types: string[] = [];
      for (const it of list) {
        const t = it?.["@type"];
        if (Array.isArray(t)) types.push(...t.map(String));
        else if (t) types.push(String(t));
      }
      schemaTypes.push(...types);
      schemaRaw.push({ index: idx, types, json: obj, valid: true });
    } catch (e) {
      schemaRaw.push({ index: idx, types: [], json: raw.slice(0, 4000), valid: false, error: (e as Error).message });
    }
  });
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ");
  const words = text.split(/\s+/).filter(Boolean).length;
  return {
    title: (titleMatch?.[1] || "").trim().slice(0, 300),
    meta: (metaMatch?.[1] || "").trim().slice(0, 500),
    h1: (h1Match?.[1] || "").replace(/<[^>]+>/g, " ").trim().slice(0, 300),
    schema_types: [...new Set(schemaTypes)],
    schema_raw: schemaRaw,
    word_count: words,
  };
}

// Only public http(s) destinations: blocks localhost, private/link-local ranges,
// metadata endpoints and non-standard ports (SSRF guard).
function assertPublicUrl(raw: string): URL {
  const u = new URL(raw);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("URL not allowed");
  if (u.username || u.password) throw new Error("URL not allowed");
  if (u.port && u.port !== "80" && u.port !== "443") throw new Error("URL not allowed");
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h.includes(".") || h === "localhost" || /\.(localhost|local|internal|lan|home|corp)$/.test(h)) throw new Error("URL not allowed");
  if (/^[\d.]+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224) throw new Error("URL not allowed");
  }
  if (h.includes(":")) throw new Error("URL not allowed"); // raw IPv6 literals
  return u;
}

async function fetchPage(url: string): Promise<{ html: string; markdown?: string }> {
  url = assertPublicUrl(url).toString();
  url = (await assertSafePublicUrl(url)).toString();
  if (FIRECRAWL_KEY) {
    try {
      const res = await firecrawlFetch("https://api.firecrawl.dev/v2/scrape", {
        method: "POST",
        headers: { Authorization: `Bearer ${FIRECRAWL_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url, formats: ["html", "markdown"], onlyMainContent: false }),
      });
      const data = await res.json();
      const html = data?.data?.html || data?.html || "";
      const markdown = data?.data?.markdown || data?.markdown || "";
      if (html) return { html, markdown };
    } catch (e) {
      console.warn("[competitor] Firecrawl failed, fallback to fetch:", (e as Error).message);
    }
  }
  return { html: await competitorFallbackHtml(url, {
    proxyHtml: (target) => scrapeDoHtml(target, Deno.env.get("SCRAPE_DO_API_KEY")),
  }) };
}

async function aiGaps(ours: ExtractedSeo & { url: string }, competitors: Array<ExtractedSeo & { url: string }>): Promise<{ gaps: any[]; summary: string }> {
  if (!LOVABLE_API_KEY) return { gaps: [], summary: "AI not configured" };
  const prompt = `Ești expert SEO. Compară pagina noastră cu competitorii și identifică 3-7 gap-uri concrete în limba română.
Pagina noastră:
URL: ${ours.url}
Title: ${ours.title}
Meta: ${ours.meta}
H1: ${ours.h1}
Schema types: ${ours.schema_types.join(", ") || "(none)"}
Word count: ${ours.word_count}

Competitori:
${competitors.map((c, i) => `#${i + 1} ${c.url}\nTitle: ${c.title}\nMeta: ${c.meta}\nH1: ${c.h1}\nSchema: ${c.schema_types.join(", ") || "(none)"}\nWords: ${c.word_count}`).join("\n\n")}

Output JSON: {"summary": "1-2 propoziții", "gaps": [{"area": "title|meta|schema|content|h1", "issue": "...", "recommendation": "...", "competitor_url": "..."}]}`;

  const res = await fetch(aiChatUrl(), {
    method: "POST",
    headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: aiChatModel("google/gemini-3.1-flash-lite"),
      messages: [
        { role: "system", content: "Răspunzi DOAR cu JSON valid în limba română." },
        { role: "user", content: prompt },
      ],
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) return { gaps: [], summary: `AI error ${res.status}` };
  const data = await res.json();
  try {
    const obj = JSON.parse(data.choices[0].message.content);
    return { gaps: obj.gaps || [], summary: obj.summary || "" };
  } catch {
    return { gaps: [], summary: "Parse error" };
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const sb = createClient(SUPABASE_URL, SERVICE_KEY);
    const auth = req.headers.get("Authorization") || "";
    const token = auth.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Missing auth" }, 401);
    const { data: u } = await sb.auth.getUser(token);
    if (!u?.user) return json({ error: "Invalid token" }, 401);
    const { data: role } = await sb.from("user_roles").select("role").eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
    if (!role) return json({ error: "Forbidden" }, 403);

    const body = await req.json();
    let { our_url, competitor_urls, our_url_path, competitor_url } = body;

    // Accept single competitor_url (string) or array competitor_urls
    if (!competitor_urls && competitor_url) {
      competitor_urls = Array.isArray(competitor_url) ? competitor_url : [competitor_url];
    }
    // Derive our_url from our_url_path if missing
    if (!our_url && our_url_path) {
      const base = "https://www.realtrust.ro";
      our_url = `${base}${our_url_path.startsWith("/") ? "" : "/"}${our_url_path}`;
    }
    if (!our_url || !Array.isArray(competitor_urls) || competitor_urls.length === 0) {
      return json({ error: "our_url (or our_url_path) and competitor_url(s) required" }, 400);
    }
    if (!isOwnSiteUrl(our_url)) return json({ error: "our_url must be on realtrust.ro" }, 400);
    if (!competitor_urls.every(isApprovedCompetitorUrl)) {
      return json({ error: `Competitor neaprobat. Permise: ${APPROVED_COMPETITOR_HOSTS.join(", ")}` }, 400);
    }
    const ourPage = await fetchPage(our_url);
    const oursSeo = { ...extractFromHtml(ourPage.html), url: our_url };

    const compResults: Array<ExtractedSeo & { url: string; label?: string }> = [];
    for (const cu of competitor_urls.slice(0, 5)) {
      try {
        const p = await fetchPage(cu);
        const seo = extractFromHtml(p.html);
        compResults.push({ ...seo, url: cu });
      } catch (e) {
        console.warn(`[competitor] fail ${cu}:`, (e as Error).message);
      }
    }

    const { gaps, summary } = await aiGaps(oursSeo, compResults);

    const path = our_url_path || new URL(our_url).pathname;
    const inserts = compResults.map((c) => ({
      our_url_path: path,
      competitor_url: c.url,
      competitor_label: new URL(c.url).hostname,
      competitor_title: c.title,
      competitor_meta: c.meta,
      competitor_h1: c.h1,
      competitor_schema_types: c.schema_types,
      competitor_schema_raw: c.schema_raw,
      competitor_word_count: c.word_count,
      ai_gaps: gaps.filter((g: any) => g.competitor_url === c.url),
      ai_summary: summary,
    }));
    if (inserts.length) await sb.from("seo_competitor_snapshots").insert(inserts);

    return json({ ok: true, our: oursSeo, competitors: compResults, ai_gaps: gaps, ai_summary: summary });
  } catch (e) {
    console.error("[competitor]", e);
    return json({ ok: false, error: "internal_error" }, 500);
  }
});
