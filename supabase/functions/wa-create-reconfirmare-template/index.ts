// Trimite la aprobare Meta șablonul de reconfirmare a publicării pentru
// proprietarii care și-au dat deja acordul (text aprobat de Adrian, 23 dec 2026).
// Internal/admin only. Idempotent: dacă șablonul există, raportează starea lui
// fără să creeze altul. Nu trimite niciun mesaj către proprietari.
import { WA_BUSINESS_ACCOUNT_ID, WA_API_VERSION, waToken } from "../_shared/waConfig.ts";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-cron-secret",
};
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const NAME = "reconfirmare_publicare_v1";
const LANGUAGE = "ro";
// {{1}} luna acordului, {{2}} închiriere/vânzare, {{3}} zona, {{4}} prețul
const BODY = "Bună ziua! Sunt Andrei de la RealTrust. În {{1}} ne-ați dat acordul să publicăm pe realtrust.ro anunțul dumneavoastră de {{2}} din zona {{3}}, la {{4}}. Anunțul nu mai apare pe portalul de unde l-am preluat, așa că voiam să reconfirmăm înainte să-l afișăm: mai este valabil, la același preț? Răspundeți DA dacă îl publicăm așa, sau spuneți-ne prețul actual. Dacă nu mai este valabil, răspundeți NU și îl retragem definitiv.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const gate = await requireInternalOrAdmin(req, corsHeaders);
  if (gate) return gate;
  const token = waToken();
  if (!token) return json({ error: "missing_credentials" }, 500);
  const base = `https://graph.facebook.com/${WA_API_VERSION}/${WA_BUSINESS_ACCOUNT_ID}/message_templates`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const check = await fetch(`${base}?fields=id,name,status,language,category,rejected_reason&limit=100&name=${NAME}`, { headers });
  if (!check.ok) return json({ ok: false, step: "check", status: check.status, meta: await check.text().then((t) => t.slice(0, 500)) }, 200);
  const existing = ((await check.json()).data ?? []).find(
    (t: { name?: string; language?: string }) => t.name === NAME && t.language === LANGUAGE,
  );
  if (existing) {
    return json({ ok: true, existing: true, template: existing.name, status: existing.status, category: existing.category, rejected_reason: existing.rejected_reason ?? null });
  }
  const r = await fetch(base, {
    method: "POST", headers,
    body: JSON.stringify({
      name: NAME, category: "UTILITY", language: LANGUAGE,
      components: [{ type: "BODY", text: BODY, example: { body_text: [["octombrie", "închiriere", "Torontalului", "500 €/lună"]] } }],
    }),
  });
  const meta = await r.json().catch(() => ({}));
  return json({ ok: r.ok, status: r.status, template: NAME, template_status: meta?.status ?? null, meta });
});
