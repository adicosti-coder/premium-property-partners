// Trimite spre aprobare Meta șablonul primului mesaj către proprietari (3 butoane).
// Doar admin / apel intern. Cu { update: true } trimite la Meta textul nou al corpului
// pentru același șablon (același nume, aceleași 3 butoane și subsol) — reintră în verificare.
// Cu { templates: "preluare" } creează/verifică șabloanele noi de preluare
// (vânzare + închiriere, forma aprobată de Adrian, 17 dec 2026) fără să
// schimbe trimiterea: comutarea se face separat, după status APPROVED la Meta.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { WA_BUSINESS_ACCOUNT_ID, WA_API_VERSION, waToken } from "../_shared/waConfig.ts";
import { WA_OWNER_OUTREACH_TEMPLATE, WA_OWNER_OUTREACH_LANGUAGE, WA_OWNER_OUTREACH_COMPONENTS, WA_OWNER_OUTREACH_BODY, WA_OWNER_TAKEOVER_TEMPLATES } from "../_shared/waOwnerOutreachTemplate.ts";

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
    if (reqBody.templates === "preluare") {
      const base = `https://graph.facebook.com/${WA_API_VERSION}/${WA_BUSINESS_ACCOUNT_ID}/message_templates`;
      const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
      const results: Record<string, unknown>[] = [];
      for (const tpl of WA_OWNER_TAKEOVER_TEMPLATES) {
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
    const base = `https://graph.facebook.com/${WA_API_VERSION}/${WA_BUSINESS_ACCOUNT_ID}/message_templates`;
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const check = await fetch(`${base}?fields=id,name,status,language,category,components,rejected_reason&limit=100&name=${WA_OWNER_OUTREACH_TEMPLATE}`, { headers });
    if (!check.ok) {
      const details = await check.text();
      console.error("Owner outreach template check failed", check.status, details);
      return json({ error: "Meta request failed", status: check.status, details }, check.status);
    }
    const existing = (await check.json()).data?.find((t: { name?: string; language?: string }) =>
      t.name === WA_OWNER_OUTREACH_TEMPLATE && t.language === WA_OWNER_OUTREACH_LANGUAGE);
    if (existing) {
      const currentBody = (existing.components ?? []).find((c: { type?: string }) => c.type === "BODY")?.text ?? null;
      const bodyMatches = currentBody === WA_OWNER_OUTREACH_BODY;
      if (!reqBody.update || bodyMatches) {
        return json({ ok: true, existing: true, template: existing.name, status: existing.status, body_matches: bodyMatches, rejected_reason: existing.rejected_reason ?? null });
      }
      // Editare la Meta: păstrează numele, categoria, subsolul și butoanele; schimbă doar textul.
      const edit = await fetch(`https://graph.facebook.com/${WA_API_VERSION}/${existing.id}`, {
        method: "POST", headers, body: JSON.stringify({ components: WA_OWNER_OUTREACH_COMPONENTS }),
      });
      const details = await edit.text();
      if (!edit.ok) {
        console.error("Owner outreach template edit failed", edit.status, details);
        return json({ error: "Meta request failed", status: edit.status, details }, edit.status);
      }
      return json({ ok: true, updated: true, template: existing.name, previous_status: existing.status, meta: details.slice(0, 300) });
    }
    const response = await fetch(base, { method: "POST", headers, body: JSON.stringify({
      name: WA_OWNER_OUTREACH_TEMPLATE, language: WA_OWNER_OUTREACH_LANGUAGE,
      category: "MARKETING", components: WA_OWNER_OUTREACH_COMPONENTS,
    }) });
    if (!response.ok) {
      const details = await response.text();
      console.error("Owner outreach template creation failed", response.status, details);
      return json({ error: "Meta request failed", status: response.status, details }, response.status);
    }
    const result = await response.json();
    return json({ ok: true, template: WA_OWNER_OUTREACH_TEMPLATE, status: result.status ?? "PENDING", id: result.id ?? null });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Meta request failed" }, 502);
  }
});
