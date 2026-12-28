// Preț + disponibilitate live din OpenAPI Pynbooking (Booking Engine).
// Documentație publică api.pynbooking.direct/doc: POST /be/hotel/info/
// cu hotelId + language + checkin/checkout + currency întoarce camerele
// și planurile cu StandardPrices (TotalPrice/MediumPrice pe perioadă);
// fără date întoarce doar conținut static. Calendarul lunar e
// POST /be/hotel/room_availability/ (hotelId, roomId, planId, month, year).
//
// hotelId = codul proprietății din PMS (lista Multiproperties verificată
// 28 dec 2026; același cod apare ca hotelId în URL-urile CDN ale pozelor
// din catalog). Maparea de mai jos e pe slug-ul site-ului. Cross Square
// House (fullview-studio-deluxe) lipsește intenționat: unitatea PMS
// corespunzătoare nu e confirmată (motorul cross-square-house e azi al
// Dorobanților), deci rămâne pe prețul din catalog, niciodată preț ghicit.
// PRIME (7961 M9) și Sky Terrace (7960 Lazar) sunt mapate, dar oferta nu
// e vandabilă încă: API-ul nu va da preț valid și frontendul cade sigur
// pe prețul actual din catalog.
//
// MONEDĂ (audit 28 dec 2026): API-ul ignoră currency cerut și dă
// prețurile în moneda hotelului (RON la noi; ex. Avenue 720 total /
// 360 pe noapte pentru 2 nopți). Cerem explicit RON, verificăm
// Details.HotelCurrency === "RON" și afișăm în lei, fără conversie;
// orice altă monedă = "unknown" (fail-closed, preț din catalog).
//
// Verificare după deploy: funcția pynbooking-live-prices cu
// { "discover": true } și autentificare internă întoarce, per slug,
// numele/adresa din PMS și camerele/planurile reale (roomId/planId),
// ca maparea să fie auditată înainte de a avea încredere în prețuri.

export interface PynbookingHotelMapping {
  hotelId: number;
  pmsName: string;
}

export const PYNBOOKING_HOTEL_BY_SLUG: Record<string, PynbookingHotelMapping> = {
  "avenue-of-mara-apart-hotel": { hotelId: 7373, pmsName: "7373 - M8" },
  "sunset-da-ra-studio-deluxe": { hotelId: 7388, pmsName: "7388 - M11" },
  "fructus-plaza-ultracentral-apart-hotel": { hotelId: 7390, pmsName: "7390 - Fructus Plaza" },
  "helios-apart-hotel": { hotelId: 7391, pmsName: "7391 - Helios" },
  "ateneo-apart-hotel-studio-deluxe": { hotelId: 7393, pmsName: "7393 - Ateneo 1" },
  "ateneo-trevi-2-deluxe-terrace-apart-hotel": { hotelId: 7394, pmsName: "7394 - Ateneo 2" },
  "lirei-deluxe-central-residence-apart-hotel": { hotelId: 7395, pmsName: "7395 - Lirei" },
  "modern-studio-apart-hotel": { hotelId: 7396, pmsName: "7396 - Modern" },
  "xcity-3-apart-hotel": { hotelId: 7718, pmsName: "7718 - XCity 3" },
  "dorobantilor-residence-apart-hotel": { hotelId: 7773, pmsName: "7773 - Dorobantilor" },
  "ring-residence-apart-hotel": { hotelId: 7778, pmsName: "7778 - Ring" },
  "moonlight-emerald-suite": { hotelId: 7799, pmsName: "7799 - Prezan" },
  "ateneo-trevi-2-apart-hotel": { hotelId: 7802, pmsName: "7802 - Apicultorilor" },
  "morning-sun-deluxe-apart-hotel": { hotelId: 7804, pmsName: "7804 - Silistra" },
  "central-modern-sky-terrace-apart-hotel": { hotelId: 7960, pmsName: "7960 - Lazar" },
  "prime-city-of-mara-deluxe-apartment": { hotelId: 7961, pmsName: "7961 - M9 Ap.28" },
};

export const LIVE_PRICE_CURRENCY = "RON";
/** Gardă plauzibilitate în lei/noapte pentru Timișoara (audit: 275–700). */
export const LIVE_PRICE_MIN_LEI_PER_NIGHT = 50;
export const LIVE_PRICE_MAX_LEI_PER_NIGHT = 2500;

export type LivePriceStatus = "priced" | "unavailable" | "unknown";

export interface LivePrice {
  status: LivePriceStatus;
  /** Total pe perioada cerută, în lei (RON verificat). */
  totalPrice: number | null;
  /** Preț mediu pe noapte pe perioada cerută. */
  mediumPrice: number | null;
  nights: number | null;
  roomId: string | null;
  roomName: string | null;
  planId: string | null;
  planName: string | null;
}

const UNKNOWN: LivePrice = {
  status: "unknown",
  totalPrice: null,
  mediumPrice: null,
  nights: null,
  roomId: null,
  roomName: null,
  planId: null,
  planName: null,
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asNumber(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/**
 * Extrage cel mai ieftin plan valid cu preț dintr-un răspuns
 * /be/hotel/info/. Fail-closed: fără hotel/camere = "unknown" (frontendul
 * păstrează prețul din catalog); camere prezente dar niciun plan valid cu
 * preț = "unavailable" pentru perioada cerută. Monedă diferită de RON
 * sau lipsă = "unknown". Prețuri în afara intervalului plauzibil în
 * lei/noapte sunt respinse, niciodată afișate.
 */
export function parseHotelInfoLivePrice(body: unknown, hotelId: number): LivePrice {
  const data = asRecord(asRecord(body)?.data);
  const hotel = asRecord(data?.hotel);
  const property = asRecord(hotel?.[String(hotelId)]);
  const rooms = asRecord(property?.Rooms);
  if (!rooms || Object.keys(rooms).length === 0) return { ...UNKNOWN };
  const details = asRecord(property?.Details);
  if (details?.HotelCurrency !== LIVE_PRICE_CURRENCY) return { ...UNKNOWN };

  let best: LivePrice | null = null;
  for (const [roomKey, roomValue] of Object.entries(rooms)) {
    const room = asRecord(roomValue);
    const plans = asRecord(room?.Plans);
    if (!plans) continue;
    for (const [planKey, planValue] of Object.entries(plans)) {
      const plan = asRecord(planValue);
      if (!plan) continue;
      if (asNumber(plan.Valid) !== 1 || asNumber(plan.HavePrice) !== 1) continue;
      const standard = asRecord(plan.StandardPrices);
      const total = asNumber(standard?.TotalPrice);
      const medium = asNumber(standard?.MediumPrice);
      const nights = asNumber(standard?.Nights);
      if (
        total === null || medium === null || total <= 0 ||
        medium < LIVE_PRICE_MIN_LEI_PER_NIGHT || medium > LIVE_PRICE_MAX_LEI_PER_NIGHT
      ) continue;
      if (!best || total < (best.totalPrice ?? Infinity)) {
        best = {
          status: "priced",
          totalPrice: total,
          mediumPrice: medium,
          nights,
          roomId: String(room?.ID ?? roomKey),
          roomName: typeof room?.Name === "string" ? room.Name : null,
          planId: String(plan.ID ?? planKey),
          planName: typeof plan.Name === "string" ? plan.Name : null,
        };
      }
    }
  }
  if (best) return best;
  return { ...UNKNOWN, status: "unavailable" };
}

/** Rezumat pentru discover (audit mapare), fără date personale/secrete. */
export function summarizeHotelInfo(body: unknown, hotelId: number) {
  const data = asRecord(asRecord(body)?.data);
  const hotel = asRecord(data?.hotel);
  const property = asRecord(hotel?.[String(hotelId)]);
  const details = asRecord(property?.Details);
  const rooms = asRecord(property?.Rooms);
  return {
    hotelId,
    name: typeof details?.Name === "string" ? details.Name : null,
    address: typeof details?.Address === "string" ? details.Address : null,
    currency: typeof details?.HotelCurrency === "string" ? details.HotelCurrency : null,
    rooms: rooms
      ? Object.entries(rooms).map(([roomKey, roomValue]) => {
          const room = asRecord(roomValue);
          const plans = asRecord(room?.Plans);
          return {
            roomId: String(room?.ID ?? roomKey),
            roomName: typeof room?.Name === "string" ? room.Name : null,
            plans: plans
              ? Object.entries(plans).map(([planKey, planValue]) => {
                  const plan = asRecord(planValue);
                  const standard = asRecord(plan?.StandardPrices);
                  return {
                    planId: String(plan?.ID ?? planKey),
                    planName: typeof plan?.Name === "string" ? plan.Name : null,
                    valid: asNumber(plan?.Valid),
                    havePrice: asNumber(plan?.HavePrice),
                    totalPrice: asNumber(standard?.TotalPrice),
                    mediumPrice: asNumber(standard?.MediumPrice),
                  };
                })
              : [],
          };
        })
      : [],
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validează perioada: format ISO, checkout după checkin, max 31 nopți. */
export function validateStayDates(checkin: unknown, checkout: unknown): { checkin: string; checkout: string; nights: number } | null {
  if (typeof checkin !== "string" || typeof checkout !== "string") return null;
  if (!DATE_RE.test(checkin) || !DATE_RE.test(checkout)) return null;
  const start = Date.parse(`${checkin}T00:00:00Z`);
  const end = Date.parse(`${checkout}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const nights = Math.round((end - start) / 86_400_000);
  if (nights < 1 || nights > 31) return null;
  return { checkin, checkout, nights };
}
