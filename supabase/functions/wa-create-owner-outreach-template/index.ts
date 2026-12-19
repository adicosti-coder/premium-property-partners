// Creează/verifică la Meta șabloanele de proprietari. Doar admin / apel intern.
// Cu { templates: "doi_pasi" } creează/verifică șablonul pasului 1 din
// abordarea în 2 pași (Adrian, 19 dec 2026); worker-ul îl asigură oricum
// automat înainte de prima trimitere și amână coada până la APPROVED.
// Vechiul șablon v1 e retras: nu se mai creează sau actualizează.
// Cu { templates: "preluare" } creează/verifică șabloanele noi de preluare
// (vânzare + închiriere, forma aprobată de Adrian, 17 dec 2026) fără să
// schimbe trimiterea: comutarea se face separat, după status APPROVED la Meta.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { WA_BUSINESS_ACCOUNT_ID, WA_API_VERSION, waToken } from "../_shared/waConfig.ts";
import {
  WA_OWNER_OUTREACH_LANGUAGE, WA_OWNER_TAKEOVER_TEMPLATES,
  WA_OWNER_TWO_STEP_BODY, WA_OWNER_TWO_STEP_COMPONENTS, WA_OWNER_TWO_STEP_TEMPLATE,
} from "../_shared/waOwnerOutreachTemplate.ts";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const gate = await requireInternalOrAdmin(req, corsHeaders);
  if (gate) return gate;
  let reqBody: { update?: boolean; templates?: string } = {};
  try { reqBody = await req.json(); } catch { /* fără corp */ }
  const token = waToken();
  if (!token) return json({ error: "missing_credentials" }, 500);
  try {
    if (reqBody.templates === "preluare" || reqBody.templates === "doi_pasi") {
      const templates = reqBody.templates === "doi_pasi"
        ? [{ name: WA_OWNER_TWO_STEP_TEMPLATE, body: WA_OWNER_TWO_STEP_BODY, components: WA_OWNER_TWO_STEP_COMPONENTS }]
        : WA_OWNER_TAKEOVER_TEMPLATES;
      const base = `https://graph.facebook.com/${WA_API_VERSION}/${WA_BUSINESS_ACCOUNT_ID}/message_templates`;
      const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
      const results: Record<string, unknown>[] = [];
      for (const tpl of templates) {
        const check = await fetch(`${base}?fields=id,name,status,language,category,components,rejected_reason&limit=100&name=${tpl.name}`, { headers });
        if (!check.ok) {
          const details = await check.text();
          console.error("Takeover template check failed", tpl.name, check.status, details);
          return json({ error: "Meta request failed", template: tpl.name, status: check.status, details }, check.status);
        }
        const existing = (await check.json()).data?.find((t: { name?: string; language?: string }) =>
          t.name === tpl.name && t.language === WA_OWNER_OUTREACH_LANGUAGE);
        if (existing) {
          const currentBody = (existing.components ?? []).find((c: { type?: string }) => c.type === "BODY")?.text ?? null;
          const currentButtons = ((existing.components ?? []).find((c: { type?: string }) => c.type === "BUTTONS")?.buttons ?? [])
            .map((b: { type?: string; text?: string }) => `${b.type}:${b.text}`);
          const expectedButtons = (tpl.components.find((c) => c.type === "BUTTONS")?.buttons ?? [])
            .map((b) => `${b.type}:${b.text}`);
          results.push({ template: tpl.name, existing: true, status: existing.status, body_matches: currentBody === tpl.body, buttons: currentButtons, buttons_match: JSON.stringify(currentButtons) === JSON.stringify(expectedButtons), rejected_reason: existing.rejected_reason ?? null });
          continue;
        }
        const response = await fetch(base, { method: "POST", headers, body: JSON.stringify({
          name: tpl.name, language: WA_OWNER_OUTREACH_LANGUAGE,
          category: "MARKETING", components: tpl.components,
        }) });
        if (!response.ok) {
          const details = await response.text();
          console.error("Takeover template creation failed", tpl.name, response.status, details);
          return json({ error: "Meta request failed", template: tpl.name, status: response.status, details }, response.status);
        }
        const result = await response.json();
        results.push({ template: tpl.name, created: true, status: result.status ?? "PENDING", id: result.id ?? null });
      }
      return json({ ok: true, templates: results });
    }
    // v1 nu se mai creează/actualizează: corpul vechi promitea clienți existenți.
    return json({ error: "template_retired", detail: "Folosiți { templates: \"doi_pasi\" } sau { templates: \"preluare\" }." }, 410);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Meta request failed" }, 502);
  }
});
