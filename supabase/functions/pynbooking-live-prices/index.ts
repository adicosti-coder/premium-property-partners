// pynbooking-live-prices — preț + disponibilitate live din OpenAPI
// Pynbooking (POST /be/hotel/info/ cu date = preț real pe perioadă),
// pentru lista de cazări și pagina proprietății. Înlocuiește scrapingul
// fragil pentru perioada aleasă de oaspete; fără perioadă, fără mapare
// sau la orice eroare, frontendul păstrează prețul din catalog
// (fallback sigur, niciodată preț inventat, niciodată pagină ruptă).
//
// Public, doar citire: primește { slugs, checkin, checkout, language? },
// întoarce per slug { status: priced|unavailable|unknown, totalPrice,
// mediumPrice, nights, roomName, planName } în lei (RON: cerut explicit
// și verificat pe HotelCurrency; API-ul ignoră moneda cerută și dă
// moneda hotelului, audit 28 dec 2026). Cheile rămân doar
// în secretele serverului: PYNBOOKING_CLIENT_ID / PYNBOOKING_CLIENT_SECRET.
// Fără ele răspunde 503 { configured: false }.
//
// Audit mapare (doar autentificat intern/admin): { discover: true,
// checkin, checkout } întoarce numele/adresa PMS și roomId/planId reale
// per slug, ca maparea slug->hotelId să fie verificată după deploy.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { sanitizePynbookingError } from "../_shared/pynbookingDepartures.ts";
import {
  parseHotelInfoLivePrice,
  PYNBOOKING_HOTEL_BY_SLUG,
  summarizeHotelInfo,
  validateStayDates,
  type LivePrice,
} from "../_shared/pynbookingLivePrices.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const TOKEN_URL = "https://api-access-service.pynbooking.com/access-token/generate";
const HOTEL_INFO_URL = "https://api.pynbooking.com/be/hotel/info/";

// Cache scurt în memorie: tokenul ține 1h (limită 10 generări/oră),
// prețurile 5 minute per hotel+perioadă, ca lista să nu lovească API-ul
// la fiecare vizitator.
let cachedToken: { value: string; expiresAt: number } | null = null;
const priceCache = new Map<string, { at: number; body: unknown }>();
const PRICE_CACHE_MS = 5 * 60_000;

async function getToken(clientId: string, clientSecret: string): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!res.ok) throw new Error(`token ${sanitizePynbookingError(res.status, await res.text())}`);
  const body = await res.json().catch(() => null);
  const accessToken = body?.data?.accessToken;
  if (!accessToken) throw new Error("pynbooking token missing");
  const expiresAt = Date.parse(body?.data?.expiresAt ?? "");
  cachedToken = {
    value: accessToken,
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + 50 * 60_000,
  };
  return accessToken;
}

async function fetchHotelInfoOnce(
  token: string,
  hotelId: number,
  checkin: string,
  checkout: string,
  language: string,
): Promise<unknown> {
  const res = await fetch(HOTEL_INFO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ hotelId, language, checkin, checkout, currency: "RON" }),
  });
  if (!res.ok) throw new Error(`hotel/info ${sanitizePynbookingError(res.status, await res.text())}`);
  return await res.json().catch(() => null);
}

async function fetchHotelInfo(
  token: string,
  hotelId: number,
  checkin: string,
  checkout: string,
  language: string,
): Promise<unknown> {
  const key = `${hotelId}|${checkin}|${checkout}|${language}`;
  const hit = priceCache.get(key);
  if (hit && Date.now() - hit.at < PRICE_CACHE_MS) return hit.body;
  let body = await fetchHotelInfoOnce(token, hotelId, checkin, checkout, language);
  // Diagnostic 28 dec 2026, după #251: cererea RON e corectă (discover:
  // HotelCurrency RON, camere returnate, prețuri priced), dar imediat
  // după deploy toate prețurile au ieșit o dată "unknown" și au revenit
  // singure în câteva minute. Un răspuns tranzitoriu gol/neutilizabil
  // nu trebuie să otrăvească cache-ul 5 minute: reîncercăm o dată pe
  // loc și punem în cache doar răspunsuri utilizabile (priced sau
  // unavailable, adică camere prezente cu monedă RON verificată).
  if (parseHotelInfoLivePrice(body, hotelId).status === "unknown") {
    body = await fetchHotelInfoOnce(token, hotelId, checkin, checkout, language);
  }
  if (parseHotelInfoLivePrice(body, hotelId).status !== "unknown") {
    priceCache.set(key, { at: Date.now(), body });
  }
  return body;
}

const UNKNOWN_PRICE: LivePrice = {
  status: "unknown",
  totalPrice: null,
  mediumPrice: null,
  nights: null,
  roomId: null,
  roomName: null,
  planId: null,
  planName: null,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const body = await req.json().catch(() => ({}));
  const dates = validateStayDates(body?.checkin, body?.checkout);
  if (!dates) return json({ error: "checkin/checkout invalide (YYYY-MM-DD, 1-31 nopți)" }, 400);
  const language = body?.language === "EN" ? "EN" : "RO";

  const clientId = Deno.env.get("PYNBOOKING_CLIENT_ID");
  const clientSecret = Deno.env.get("PYNBOOKING_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    return json({ configured: false, error: "PYNBOOKING_CLIENT_ID/SECRET lipsesc din secrete" }, 503);
  }

  let token: string;
  try {
    token = await getToken(clientId, clientSecret);
  } catch (error) {
    const message = error instanceof Error ? error.message : "pynbooking token failed";
    console.error("pynbooking-live-prices:", message);
    return json({ error: message }, 502);
  }

  // Audit mapare: doar intern/admin, arată identificatorii reali.
  if (body?.discover === true) {
    const denied = await requireInternalOrAdmin(req, corsHeaders);
    if (denied) return denied;
    const entries = await Promise.all(
      Object.entries(PYNBOOKING_HOTEL_BY_SLUG).map(async ([slug, mapping]) => {
        try {
          const info = await fetchHotelInfo(token, mapping.hotelId, dates.checkin, dates.checkout, language);
          return { slug, pmsName: mapping.pmsName, ...summarizeHotelInfo(info, mapping.hotelId), live: parseHotelInfoLivePrice(info, mapping.hotelId) };
        } catch (error) {
          return { slug, pmsName: mapping.pmsName, hotelId: mapping.hotelId, error: error instanceof Error ? error.message : "fetch failed" };
        }
      }),
    );
    return json({ discover: true, checkin: dates.checkin, checkout: dates.checkout, entries });
  }

  const requested: string[] = Array.isArray(body?.slugs)
    ? body.slugs.filter((s: unknown): s is string => typeof s === "string").slice(0, 20)
    : [];
  const prices: Record<string, LivePrice> = {};
  await Promise.all(
    requested.map(async (slug) => {
      const mapping = PYNBOOKING_HOTEL_BY_SLUG[slug];
      if (!mapping) {
        prices[slug] = { ...UNKNOWN_PRICE };
        return;
      }
      try {
        const info = await fetchHotelInfo(token, mapping.hotelId, dates.checkin, dates.checkout, language);
        prices[slug] = parseHotelInfoLivePrice(info, mapping.hotelId);
      } catch (error) {
        console.error("pynbooking-live-prices:", slug, error instanceof Error ? error.message : error);
        prices[slug] = { ...UNKNOWN_PRICE };
      }
    }),
  );
  return json({ checkin: dates.checkin, checkout: dates.checkout, nights: dates.nights, currency: "RON", prices });
});
