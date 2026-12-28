// pynbooking-departures-sync — sincronizarea zilnică a plecărilor din
// Pynbooking (PMS, Open API Premier) în baza site-ului (pg_cron, de două
// ori pe zi, înaintea rulărilor cererii de recenzie Google).
//
// Citește rezervările care se suprapun cu fereastra din jurul plecărilor
// de azi/ieri (Europe/Bucharest) prin POST /reservation/search/ și le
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
import { bucharestDate, reviewWindow } from "../_shared/googleReviewRequest.ts";
import {
  isConfirmedStatus,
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
  if (!tokenRes.ok) throw new Error(`pynbooking token ${tokenRes.status}`);
  const tokenBody = await tokenRes.json().catch(() => null);
  const accessToken = tokenBody?.data?.accessToken;
  if (!accessToken) throw new Error("pynbooking token missing");

  // /reservation/search/ întoarce rezervările care se suprapun cu
  // intervalul; cerem o fereastră mai largă și filtrăm local plecările
  // din fereastra azi/ieri, ca semantica suprapunerii să nu piardă nimic.
  const start = bucharestDate(new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000));
  const searchRes = await fetch(SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ date: start, days: 5 }),
  });
  if (!searchRes.ok) throw new Error(`pynbooking search ${searchRes.status}`);
  const searchBody = await searchRes.json().catch(() => null);
  const reservations: PynbookingReservation[] = Array.isArray(searchBody?.data)
    ? searchBody.data
    : [];

  const { from, to } = reviewWindow(now);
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
    return json({ error: error instanceof Error ? error.message : "pynbooking fetch failed" }, 502);
  }

  const summary = {
    window: reviewWindow(now),
    departures: rows.length,
    google_eligible: rows.filter((r) => r.google_review_eligible).length,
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
