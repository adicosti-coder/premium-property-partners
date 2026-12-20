// Firecrawl = doar rezervă secundară, limitată la planul lunar real (Hobby 5.000 credite, reconciliat cu soldul API).
// La primul 402 apelurile intră pe pauză până la miezul nopții (Europe/Bucharest) sau la o verificare reușită a soldului.
// `firecrawlFetch` înlocuiește `fetch` pentru apelurile Firecrawl: rezervă creditele estimate
// atomic în DB, iar când rezervarea e refuzată întoarce un răspuns 402 sintetic, fără apel
// extern, cu cauza reală numită (pauză 402 de la furnizor / cotă lunară / plafon zilnic
// intern, vezi classifyFirecrawlReserveRefusal) — apelanții tratează deja `!resp.ok` ca eșec.
// `directScrape` este scraperul intern (fără credite) folosit înainte de Firecrawl.
import { createClient } from "npm:@supabase/supabase-js@2";
import { parseCreditUsage, isFirecrawlCreditFailure, classifyFirecrawlReserveRefusal, type FirecrawlPurpose } from "./firecrawlBalance.ts";
export { parseCreditUsage };

// deno-lint-ignore no-explicit-any
let sbClient: any = null;
const sb = (): any => sbClient ??= createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

export function estimateFirecrawlCredits(path: string, body: Record<string, unknown>): number {
  if (/\/search$/.test(path)) {
    const limit = Number(body.limit) || 5;
    const scrapes = body.scrapeOptions ? limit : 0;
    return Math.ceil(limit / 10) * 2 + scrapes;
  }
  if (/\/map$/.test(path)) return 1;
  let c = 1;
  if (body.proxy === "stealth") c += 4;
  const formats = Array.isArray(body.formats) ? body.formats : [];
  if (body.jsonOptions || formats.some((f) => f === "json" || (f as { type?: string })?.type === "json")) c += 4;
  return c;
}

const budgetResponse = (reason: string, reasonKind?: string) =>
  new Response(JSON.stringify({ success: false, error: reason, budget_exhausted: true, ...(reasonKind ? { reason_kind: reasonKind } : {}) }), {
    status: 402, headers: { "Content-Type": "application/json" },
  });

/** Drop-in pentru fetch către api.firecrawl.dev; respectă bugetul lunar și modul gateway.
 *  `purpose: "phone_recovery"` poate folosi felia zilnică rezervată recuperării
 *  telefoanelor; celelalte apeluri (colectare, SEO) o ating abia după 21:00. */
export async function firecrawlFetch(
  url: string,
  init: RequestInit = {},
  options: { purpose?: FirecrawlPurpose } = {},
): Promise<Response> {
  const purpose: FirecrawlPurpose = options.purpose ?? "other";
  const path = new URL(url).pathname;
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(String(init.body ?? "{}")); } catch { /* ignore */ }
  const est = estimateFirecrawlCredits(path, body);

  try {
    const { data: ok, error } = await sb().rpc("firecrawl_reserve_credits", { _credits: est, _purpose: purpose });
    if (error) {
      console.warn(JSON.stringify({ kind: "firecrawl_budget_rpc_error", message: error.message }));
      return budgetResponse("Bugetul Firecrawl nu a putut fi verificat; apelul nu a fost făcut.");
    }
    else if (!ok) {
      // RPC-ul răspunde doar boolean; citim contorul ca nota să numească cauza
      // reală: pauză 402 de la furnizor, cotă lunară sau plafon zilnic intern.
      const now = new Date();
      const month = new Intl.DateTimeFormat("sv", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit" }).format(now);
      const today = new Intl.DateTimeFormat("sv", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
      const { data: usage } = await sb().from("firecrawl_usage")
        .select("paused_until, credits_used, credit_limit, day, day_used, daily_limit")
        .eq("month", month).maybeSingle();
      const bucharestHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Bucharest", hour: "2-digit", hour12: false }).format(now)) % 24;
      const refusal = classifyFirecrawlReserveRefusal(usage, est, now, today, purpose, bucharestHour);
      console.warn(JSON.stringify({ kind: "firecrawl_budget_exhausted", path, est, purpose, reason_kind: refusal.kind }));
      return budgetResponse(refusal.message, refusal.kind);
    }
  } catch (e) {
    console.warn(JSON.stringify({ kind: "firecrawl_budget_error", message: (e as Error).message }));
    return budgetResponse("Bugetul Firecrawl nu a putut fi verificat; apelul nu a fost făcut.");
  }

  // Cheile lovc_ merg prin gateway; cheile fc- direct.
  const key = Deno.env.get("FIRECRAWL_API_KEY") || "";
  const headers = new Headers(init.headers);
  let target = url;
  if (key.startsWith("lovc_")) {
    target = url.replace("https://api.firecrawl.dev", "https://connector-gateway.lovable.dev/firecrawl");
    headers.set("Authorization", `Bearer ${Deno.env.get("LOVABLE_API_KEY") ?? ""}`);
    headers.set("X-Connection-Api-Key", key);
  }

  let resp: Response;
  try {
    resp = await fetch(target, { ...init, headers });
  } catch (e) {
    await sb().rpc("firecrawl_adjust_credits", { _delta: -est, _exhausted: false }).then(() => {}, () => {});
    throw e;
  }
  if (isFirecrawlCreditFailure(resp.status, resp.status === 403 ? await resp.clone().text().catch(() => "") : "")) {
    await sb().rpc("firecrawl_adjust_credits", { _delta: -est, _exhausted: true }).then(() => {}, () => {});
    return budgetResponse(`Firecrawl a răspuns ${resp.status} (credite epuizate la furnizor) — apelurile intră pe pauză până la miezul nopții (Europe/Bucharest); se folosesc doar Apify și scraperul intern.`, "paused_402");
  }
  if (!resp.ok) {
    await sb().rpc("firecrawl_adjust_credits", { _delta: -est, _exhausted: false }).then(() => {}, () => {});
    return resp;
  }
  // Corectează cu creditele reale raportate de Firecrawl, când există.
  await resp.clone().json().then(async (j) => {
    const actual = Number(j?.creditsUsed ?? j?.data?.metadata?.creditsUsed);
    if (Number.isFinite(actual) && actual !== est) {
      await sb().rpc("firecrawl_adjust_credits", { _delta: actual - est, _exhausted: false });
    }
  }).catch(() => {});
  return resp;
}

/** Reads the real balance (no credit cost) and records it; lifts the 402 pause when credits exist. */
export async function checkFirecrawlBalance(force = false): Promise<Record<string, unknown> | null> {
  if (!force) {
    const month = new Intl.DateTimeFormat('sv', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit' }).format(new Date());
    const { data } = await sb().from('firecrawl_usage').select('real_remaining, real_plan_credits, real_period_end, real_checked_at, balance_source').eq('month', month).maybeSingle();
    if (data?.real_checked_at && Date.now() - Date.parse(data.real_checked_at) < 4 * 3600000) {
      return { ok: true, cached: true, remaining: data.real_remaining, plan: data.real_plan_credits, periodEnd: data.real_period_end, checkedAt: data.real_checked_at, source: data.balance_source };
    }
  }
  const key = Deno.env.get("FIRECRAWL_API_KEY") || "";
  if (!key) return null;
  const gateway = key.startsWith("lovc_");
  const url = gateway ? "https://connector-gateway.lovable.dev/firecrawl/v2/team/credit-usage" : "https://api.firecrawl.dev/v2/team/credit-usage";
  const headers: Record<string, string> = gateway
    ? { Authorization: `Bearer ${Deno.env.get("LOVABLE_API_KEY") ?? ""}`, "X-Connection-Api-Key": key }
    : { Authorization: `Bearer ${key}` };
  const resp = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  const text = await resp.text();
  if (!resp.ok) {
    console.warn(JSON.stringify({ kind: "firecrawl_balance_failed", status: resp.status, body: text.slice(0, 200) }));
    return { ok: false, status: resp.status };
  }
  let parsed: ReturnType<typeof parseCreditUsage> = null;
  try { parsed = parseCreditUsage(JSON.parse(text)); } catch { /* ignore */ }
  if (!parsed) return { ok: false, status: resp.status, error: "unparsed" };
  const { data, error } = await sb().rpc("firecrawl_record_balance", {
    _remaining: Math.floor(parsed.remaining), _plan: parsed.plan ? Math.floor(parsed.plan) : null,
    _period_end: parsed.periodEnd, _source: "firecrawl_api:/v2/team/credit-usage",
  });
  if (error) console.warn(JSON.stringify({ kind: "firecrawl_balance_record_error", message: error.message }));
  return { ok: true, ...parsed, recorded: data ?? null };
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

function htmlToMarkdownLite(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, "")
    .replace(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi, "\n![]($1)\n")
    .replace(/<\/(p|div|li|h[1-6]|br|section)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
}

/**
 * Scraper intern (gratuit): citește direct pagina și întoarce un răspuns în formatul Firecrawl
 * ({ data: { markdown, html, rawHtml, links, metadata } }) sau null dacă pagina e blocată/goală.
 */
export async function directScrape(url: string, timeoutMs = 12000): Promise<Record<string, unknown> | null> {
  try {
    const resp = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,*/*;q=0.8", "Accept-Language": "ro-RO,ro;q=0.9,en;q=0.8" },
    });
    if (!resp.ok) return null;
    const html = await resp.text();
    if (html.length < 2000 || /captcha|cf-challenge|Access Denied/i.test(html.slice(0, 5000))) return null;
    const meta = (p: string) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]+content=["']([^"']*)`, "i"))?.[1];
    const links = [...new Set([...html.matchAll(/(?:href|src)=["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]))];
    return {
      success: true,
      via: "direct",
      data: {
        html, rawHtml: html, markdown: htmlToMarkdownLite(html), links,
        metadata: {
          title: html.match(/<title[^>]*>([^<]*)/i)?.[1]?.trim(),
          description: meta("description") ?? meta("og:description"),
          ogImage: meta("og:image"), ogTitle: meta("og:title"), sourceURL: url, statusCode: 200,
        },
      },
    };
  } catch {
    return null;
  }
}
