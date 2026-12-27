import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";
import { Activity, Users, Building, Zap, Flame } from "lucide-react";
import { ConnectionHealthPill } from "./ConnectionHealth";
import {
  currentAdminVersion,
  currentAdminVersionShort,
  extractServiceWorkerStamp,
} from "@/lib/adminVersion";

interface Props {
  newLeads: number;
  newScraper: number;
  hotProspects: number;
  onJump: (tab: string, route?: string) => void;
}

export function AdminStatusBar({ newLeads, newScraper, hotProspects, onJump }: Props) {
  const { data: activeProperties = 0 } = useQuery({
    queryKey: ["admin-status:active-properties"],
    queryFn: async () => {
      const { count } = await supabase
        .from("properties")
        .select("*", { count: "exact", head: true })
        .eq("is_active", true);
      return count ?? 0;
    },
    staleTime: 60_000,
  });

  const { data: bookingsToday = 0 } = useQuery({
    queryKey: ["admin-status:bookings-today"],
    queryFn: async () => {
      const today = new Date().toISOString().slice(0, 10);
      const { count } = await supabase
        .from("bookings")
        .select("*", { count: "exact", head: true })
        .gte("created_at", `${today}T00:00:00Z`);
      return count ?? 0;
    },
    staleTime: 60_000,
  });

  // Stampul SW servit acum de domeniu, lângă commitul bundle-ului care
  // rulează pe dispozitiv: diferența domeniu/telefon se vede dintr-o
  // captură (26.12.2026). Citire no-store prin bypass-ul build-check din
  // pwa-sw.js, ca răspunsul să fie fișierul servit acum, nu unul din cache;
  // recitit și la revenirea tabului în prim-plan, după un publish. Eșecul
  // se arată ca „SW ?", niciodată ca stamp inventat.
  const [swStamp, setSwStamp] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    const readServedStamp = async () => {
      try {
        const response = await fetch(`/pwa-sw.js?build-check=${Date.now()}`, {
          cache: "no-store",
        });
        const stamp = response.ok
          ? extractServiceWorkerStamp(await response.text())
          : "";
        if (!cancelled) setSwStamp(stamp || null);
      } catch {
        if (!cancelled) setSwStamp(null);
      }
    };
    void readServedStamp();
    const onVisible = () => {
      if (document.visibilityState === "visible") void readServedStamp();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const items = [
    {
      icon: Users,
      label: "Lead-uri noi",
      value: newLeads,
      color: newLeads > 0 ? "text-red-500" : "text-muted-foreground",
      onClick: () => onJump("leads"),
    },
    {
      icon: Flame,
      label: "Hot prospects",
      value: hotProspects,
      color: hotProspects > 0 ? "text-orange-500" : "text-muted-foreground",
      onClick: () => onJump("prospect-listings", "/admin/prospect-listings"),
    },
    {
      icon: Zap,
      label: "Scraper noi",
      value: newScraper,
      color: newScraper > 0 ? "text-amber-500" : "text-muted-foreground",
      onClick: () => onJump("scraper-leads", "/scraper-leads"),
    },
    {
      icon: Building,
      label: "Properties active",
      value: activeProperties,
      color: "text-emerald-600",
      onClick: () => onJump("properties"),
    },
    {
      icon: Activity,
      label: "Booking-uri azi",
      value: bookingsToday,
      color: "text-blue-500",
      onClick: () => onJump("bookings"),
    },
  ];

  return (
    <div className="sticky bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
      <div className="flex items-center gap-1 px-3 py-1.5 text-xs">
        {/* Doar contoarele derulează orizontal pe mobil. Marcajul de versiune
            stă în afara zonei derulabile, fixat la dreapta, ca să se vadă în
            orice captură fără scroll (25.12.2026: era la capătul rândului
            derulabil, după contoare, și lipsea din captura de pe telefon). */}
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          <ConnectionHealthPill />
          <div className="h-4 w-px shrink-0 bg-border" aria-hidden />
          {items.map((it, i) => {
            const Icon = it.icon;
            return (
              <button
                key={i}
                type="button"
                onClick={it.onClick}
                className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 transition hover:bg-muted"
                title={it.label}
              >
                <Icon className={`h-3.5 w-3.5 ${it.color}`} />
                <span className="text-muted-foreground hidden sm:inline">{it.label}:</span>
                <span className={`font-semibold ${it.color}`}>{it.value}</span>
              </button>
            );
          })}
        </div>
        <span
          data-admin-version
          className="shrink-0 whitespace-nowrap text-[10px] text-muted-foreground"
          title="Versiunea bundle-ului care rulează pe acest dispozitiv · SW = stampul service worker-ului servit acum de domeniu"
        >
          <span className="sm:hidden">{currentAdminVersionShort(swStamp)}</span>
          <span className="hidden sm:inline">{currentAdminVersion(swStamp)}</span>
        </span>
        <div className="hidden shrink-0 text-[10px] text-muted-foreground md:block">
          ⌘K pentru căutare rapidă
        </div>
      </div>
    </div>
  );
}
