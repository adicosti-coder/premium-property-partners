import { Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { getAdminTabComponent, prefetchAdminTab } from "./adminTabLoaders";
import { findTab } from "./adminNavConfig";

/** Pagină combinată: afișează mai multe pagini Admin existente ca taburi (?view=). */
export function AdminHub({ title, description, views }: { title: string; description: string; views: string[] }) {
  const [params, setParams] = useSearchParams();
  const raw = params.get("view");
  const active = raw && views.includes(raw) ? raw : views[0];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold text-foreground">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Tabs
        value={active}
        onValueChange={(v) => {
          const next = new URLSearchParams(params);
          next.set("view", v);
          setParams(next, { replace: true });
        }}
      >
        <TabsList className="flex flex-wrap h-auto justify-start gap-1">
          {views.map((v) => (
            <TabsTrigger key={v} value={v} onMouseEnter={() => prefetchAdminTab(v)}>
              {findTab(v)?.label ?? v}
            </TabsTrigger>
          ))}
        </TabsList>
        {views.map((v) => {
          if (v !== active) return null;
          const C = getAdminTabComponent(v);
          return (
            <TabsContent key={v} value={v} className="mt-4">
              <Suspense fallback={<Skeleton className="h-64 w-full" />}>{C ? <C /> : null}</Suspense>
            </TabsContent>
          );
        })}
      </Tabs>
    </div>
  );
}

export const HUBS: Record<string, { title: string; description: string; views: string[] }> = {
  "hub-wa-conversations": {
    title: "Conversații WhatsApp",
    description: "Toate discuțiile cu clienții și proprietarii, într-un singur loc.",
    views: ["whatsapp-andrei", "whatsapp-live", "whatsapp-chat", "whatsapp-threads"],
  },
  "hub-wa-sending": {
    title: "Trimiteri WhatsApp",
    description: "Coada de mesaje, istoricul trimiterilor, testele și rezumatele pe e-mail.",
    views: ["whatsapp-queue", "whatsapp-history", "whatsapp-test", "whatsapp-zone-replies", "whatsapp-daily-emails"],
  },
  "hub-wa-reports": {
    title: "Rapoarte WhatsApp",
    description: "Eficiența mesajelor, activitatea zilnică, surse, oferte și tranzacții.",
    views: [
      "whatsapp-andrei-log", "whatsapp-client-calls", "whatsapp-client-viewings", "whatsapp-funnel", "whatsapp-template-efficiency", "whatsapp-zone-report", "whatsapp-activity-report", "whatsapp-daily-report",
      "whatsapp-dashboard", "whatsapp-live-dashboard", "whatsapp-analytics",
      "whatsapp-sources", "whatsapp-offers", "whatsapp-transactions",
    ],
  },
  "hub-make": {
    title: "Make și automatizări",
    description: "Coada Make, starea scenariului, leadurile venite prin Make și automatizările interne.",
    views: ["make-queue", "make-status", "make-leads", "automation"],
  },
  "hub-distributie": {
    title: "Canale și cataloage",
    description: "Anunțurile pe canalele de vânzare/închiriere și cataloagele PDF.",
    views: ["channel-listings", "catalogs"],
  },
  "hub-seo": {
    title: "SEO și conținut AI",
    description: "Optimizarea SEO, generarea de ghiduri și centrul de auto-îmbunătățire a conținutului.",
    views: ["seo-optimizer", "seo-guide-generator", "content-improvement"],
  },
  "hub-colectare": {
    title: "Colectare și preluare",
    description: "Fluxul de colectare, anunțurile publicate pe realtrust.ro, preluările cu acord și editarea din WhatsApp.",
    views: ["unified-pipeline", "publicate-realtrust", "anunturi-preluate", "whatsapp-edit-listing"],
  },
  "hub-analize": {
    title: "Analize și prețuri",
    description: "Analiza unui anunț, rapoartele PDF descărcate, harta prețurilor pe cartiere și analiza de investiții.",
    views: ["analize-anunturi", "rapoarte-pdf-analize", "harta-preturi", "investment-analysis"],
  },
  "hub-continut": {
    title: "Conținut site și oaspeți",
    description: "Comunitate, portalul oaspeților, sfaturi locale, testimoniale video, video și text principal, locuri de interes.",
    views: ["community", "guest-guides", "local-tips", "video-testimonials", "hero-video", "poi"],
  },
  "hub-market-listings": {
    title: "Piața anunțurilor",
    description: "Anunțuri salvate, publicate extern, expirate, scăderi și evoluția prețurilor.",
    views: ["saved-listings", "external-published", "price-drops", "daily-price-trends", "platform-daily", "expired-listings"],
  },
  "hub-bookings": {
    title: "Rezervări",
    description: "Rezervări, cereri de pe site și sincronizarea calendarelor.",
    views: ["bookings", "booking-requests", "ical-sync"],
  },
  "hub-reviews": {
    title: "Recenzii",
    description: "Recenzii apartamente, Booking.com și Ghidul local, plus moderarea lor.",
    views: ["reviews", "booking-reviews", "booking-scrape", "poi-reviews", "poi-review-notifications"],
  },
  "hub-conversions": {
    title: "Conversii și parcurs",
    description: "De unde vin cererile și câte vizite devin contact.",
    views: ["conversion-report", "listing-conversions", "leads-analytics", "funnel-analytics", "cta-analytics", "property-views", "evaluare-engagement", "organic-traffic", "site-traffic"],
  },
  "hub-tracking": {
    title: "Urmărire conversii",
    description: "Verificarea măsurătorilor GA4/Meta și alertele de scădere.",
    views: ["tracking-qa", "tracking-alerts"],
  },
  "hub-leads": {
    title: "Lead-uri",
    description: "CRM-ul canonic, recepția Meta, discuțiile din chat și ofertele WhatsApp.",
    views: ["leads", "meta-receipt", "chat-inbox", "wa-offers"],
  },
  "hub-properties": {
    title: "Proprietăți",
    description: "Un singur editor: proprietăți, cazare, investiții premium, coperți și studio foto.",
    views: ["properties", "cazare", "investitii-premium", "cover-rotation", "photo-studio"],
  },
  "hub-social": {
    title: "Rețele sociale",
    description: "Motorul unic pentru rețele sociale: programare, ciorne, postări publicate și clipuri scurte.",
    views: ["social-engine", "social-drafts", "social-posts", "reel-studio"],
  },
  "hub-email": {
    title: "E-mail și urmărire",
    description: "Urmărire clienți, campanii e-mail, buletin informativ și testele A/B.",
    views: ["followup-stats", "email-campaigns", "newsletter", "ab-testing"],
  },
  "hub-blog": {
    title: "Blog",
    description: "Articole, articole automate, test A/B butoane, clickuri pagini și jurnalul de publicare automată.",
    views: ["blog", "blog-autopilot", "blog-cta-ab", "blog-hub-clicks", "auto-publish-logs"],
  },
  "hub-security": {
    title: "Securitate",
    description: "Lista de verificări de securitate și scanarea AI.",
    views: ["security", "ai-security"],
  },
  "hub-system-health": {
    title: "Stare sistem",
    description: "Monitorizarea sistemului, verificarea anti-robot, e-mail, erori de interfață, 404 și istoricul analizelor AI.",
    views: ["system-health", "captcha", "email-health", "blog-error-feed", "not-found-logs", "property-analyses"],
  },
};

export function makeHub(key: string) {
  const h = HUBS[key];
  return function Hub() {
    return <AdminHub {...h} />;
  };
}
