import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export interface PynbookingLivePrice {
  status: "priced" | "unavailable" | "unknown";
  totalPrice: number | null;
  mediumPrice: number | null;
  nights: number | null;
  roomName: string | null;
  planName: string | null;
}

/**
 * Preț live în lei (RON) din API-ul Pynbooking pentru perioada aleasă.
 * Fail-safe: la eroare, slug nemapat sau monedă diferită de RON întoarce
 * {} și pagina păstrează prețul din catalog — niciodată preț inventat,
 * niciodată lei etichetați ca euro.
 */
export function usePynbookingLivePrices(
  slugs: string[],
  checkIn: string,
  checkOut: string,
  language: string,
): Record<string, PynbookingLivePrice> {
  const [prices, setPrices] = useState<Record<string, PynbookingLivePrice>>({});
  const slugsKey = slugs.join(",");

  useEffect(() => {
    if (!checkIn || !checkOut || slugs.length === 0) {
      setPrices({});
      return;
    }
    let cancelled = false;
    supabase.functions
      .invoke("pynbooking-live-prices", {
        body: {
          slugs: slugsKey.split(","),
          checkin: checkIn,
          checkout: checkOut,
          language: language === "en" ? "EN" : "RO",
        },
      })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data?.prices || data.currency !== "RON") {
          setPrices({});
          return;
        }
        setPrices(data.prices as Record<string, PynbookingLivePrice>);
      })
      .catch(() => {
        if (!cancelled) setPrices({});
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slugsKey, checkIn, checkOut, language]);

  return prices;
}
