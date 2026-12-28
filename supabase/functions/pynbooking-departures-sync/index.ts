// pynbooking-departures-sync — sincronizarea zilnică a plecărilor din
// Pynbooking (PMS, Open API Premier) în baza site-ului (pg_cron, de două
// ori pe zi, înaintea rulărilor cererii de recenzie Google).
//
// Citește rezervările care se suprapun cu fereastra de azi înainte
// (Europe/Bucharest; trecutul e respins cu 400) prin POST
// /reservation/search/ și scrie plecările ieri..mâine în
// scrie în pms_departures cu sursa rezervării. Filtrarea pe surse e în
// _shared/pynbookingDepartures.ts: direct sau Booking cu email personal
// real din check-in = eligibil Google (Booking trimis a doua zi); aliasul
// @guest.booking.com respins, Airbnb/Expedia/necunoscut blocate, iar
// emailul neeligibililor nici nu se stochează.
//
// Credențialele vin doar din secretele serverului, generate de Adrian în
// contul Pynbooking (Subscription Payment → AddOn → OpenAPI → API Keys):
//   PYNBOOKING_CLIENT_ID, PYNBOOKING_CLIENT_SECRET
// Fără ele funcția răspunde 503 { configured: false } și nu scrie nimic.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { bucharestDate } from "../_shared/googleReviewRequest.ts";
import {
  departureSearchRequest,
  isConfirmedStatus,
  sanitizePynbookingError,
  sourceLabels,
  syncWindow,
  toDepartureRow,
  type PynbookingReservation,
} from "../_shared/pynbookingDepartures.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const TOKEN_URL = "https://api-access-service.pynbooking.com/access-token/generate";
const SEARCH_URL = "https://api.pynbooking.com/reservation/search/";

async function fetchDepartures(clientId: string, clientSecret: string, now: Date) {
  const tokenRes = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!tokenRes.ok) throw new Error(`token ${sanitizePynbookingError(tokenRes.status, await tokenRes.text())}`);
  const tokenBody = await tokenRes.json().catch(() => null);
  const accessToken = tokenBody?.data?.accessToken;
  if (!accessToken) throw new Error("pynbooking token missing");

  // /reservation/search/ e privire înainte: o dată de început în trecut
  // e respinsă cu 400 (verificat live 28 Dec 2026). Căutăm de azi pe
  // 3 zile și scriem plecările ieri..mâine; cele de ieri au fost deja
  // prinse de sincronizarea de ieri, când erau azi/mâine.
  const today = bucharestDate(now);
  const searchRes = await fetch(SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(departureSearchRequest(today)),
  });
  if (!searchRes.ok) throw new Error(`search ${sanitizePynbookingError(searchRes.status, await searchRes.text())}`);
  const searchBody = await searchRes.json().catch(() => null);
  const reservations: PynbookingReservation[] = Array.isArray(searchBody?.data)
    ? searchBody.data
    : [];

  const { from, to } = syncWindow(today);
  return reservations
    .filter((r) => isConfirmedStatus(r.status))
    .map(toDepartureRow)
    .filter((row) => row !== null && row.check_out >= from && row.check_out <= to);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const dryRun = body?.dry_run === true;

  const clientId = Deno.env.get("PYNBOOKING_CLIENT_ID");
  const clientSecret = Deno.env.get("PYNBOOKING_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    return json({ configured: false, error: "PYNBOOKING_CLIENT_ID/SECRET lipsesc din secrete" }, 503);
  }

  const now = new Date();
  let rows;
  try {
    rows = await fetchDepartures(clientId, clientSecret, now);
  } catch (error) {
    const message = error instanceof Error ? error.message : "pynbooking fetch failed";
    console.error("pynbooking-departures-sync:", message);
    return json({ error: message }, 502);
  }

  const summary = {
    window: syncWindow(bucharestDate(now)),
    departures: rows.length,
    google_eligible: rows.filter((r) => r.google_review_eligible).length,
    // Doar etichete de sursă, fără nume/emailuri: verifică lista
    // fail-closed pe etichetele reale din cont (dry_run).
    sources: sourceLabels(rows),
  };
  if (dryRun) return json({ dry_run: true, ...summary });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
  // Upsert pe id-ul PMS: rulările repetate actualizează sursa/datele fără
  // duplicate și fără să atingă google_review_request_sent_at (coloana nu
  // e în payload, deci marcarea trimiterii rămâne neatinsă).
  const { error } = await supabase
    .from("pms_departures")
    .upsert(
      rows.map((row) => ({ ...row, synced_at: now.toISOString() })),
      { onConflict: "pynbooking_reservation_id" },
    );
  if (error) return json({ error: "pms_departures upsert failed" }, 500);

  return json({ ...summary, synced: rows.length });
});
