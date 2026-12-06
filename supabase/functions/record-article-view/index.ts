import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { articleViewAddress, articleViewKey } from "../_shared/articleViewIdentity.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
const json = (status: number, ok: boolean) => new Response(JSON.stringify({ ok }), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return json(405, false);
  try {
    const { article_id } = await request.json();
    if (typeof article_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(article_id)) return json(400, false);
    const address = articleViewAddress(request.headers);
    const url = Deno.env.get("SUPABASE_URL");
    const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!address || !url || !secret) return json(503, false);
    const db = createClient(url, secret);
    const { error } = await db.rpc("record_verified_article_view", {
      p_article_id: article_id,
      p_view_key: await articleViewKey(address, secret),
    });
    return json(error ? 503 : 200, !error);
  } catch { return json(400, false); }
});