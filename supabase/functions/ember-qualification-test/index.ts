// TEMPORARY TEST FUNCTION (2026-12-15) — Muse Ember qualification benchmark.
// Internal/admin only, anonymized batches in, structured predictions out.
// No database access and no production writes. Delete after the verdict.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import {
  buildEmberPrompt,
  EMBER_SYSTEM_PROMPT,
  parseEmberResults,
  sanitizeItems,
  type EmberStage,
} from "./emberTestPolicy.ts";

const MODEL = "muse-ember-1.1"; // Standard mode; never a Contributor variant.
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const apiKey = Deno.env.get("MODEL_API_KEY");
  if (!apiKey) return json({ error: "MODEL_API_KEY missing" }, 500);

  const body = await req.json().catch(() => ({}));
  const stage: EmberStage = body?.stage === "B" ? "B" : "A";
  const items = sanitizeItems(body?.items, stage);
  if (!items.length) return json({ error: "items required (anonymized T001-style ids)" }, 400);

  const started = Date.now();
  const resp = await fetch("https://api.meta.ai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: EMBER_SYSTEM_PROMPT },
        { role: "user", content: buildEmberPrompt(items, stage) },
      ],
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const durationMs = Date.now() - started;
  const raw = await resp.text();
  if (!resp.ok) {
    return json({ error: `Meta Model API ${resp.status}`, detail: raw.slice(0, 500), duration_ms: durationMs }, 502);
  }
  let data: any;
  try { data = JSON.parse(raw); } catch { return json({ error: "invalid_api_json", duration_ms: durationMs }, 502); }
  const content = data?.choices?.[0]?.message?.content ?? "";
  try {
    const { predictions, missingIds, formatErrors } = parseEmberResults(content, items, stage);
    return json({
      temporary_test: true,
      model: MODEL,
      stage,
      requested: items.length,
      predictions,
      missing_ids: missingIds,
      format_errors: formatErrors,
      usage: data?.usage ?? null,
      duration_ms: durationMs,
    });
  } catch {
    return json({ error: "invalid_model_json", duration_ms: durationMs, usage: data?.usage ?? null }, 502);
  }
});
