import {
  LayoutDashboard, Users, Phone, Zap, CalendarDays, Calendar, MessageSquare,
  Building, Hotel, TrendingUp, Building2, FileText, LinkIcon, Key,
  Sparkles, BarChart3, Star,
  Mail, MailCheck, Megaphone, Euro, PenLine, BookOpen, Lightbulb, Play,
  MousePointerClick, Target, Activity, FlaskConical,
  Film, MapPin, Wrench, Shield, ShieldCheck, Brain, Radar, Clock, BadgeCheck,
  type LucideIcon,
} from "lucide-react";

export type AdminBadgeKey =
  | "newLeads" | "newScraper" | "hotProspects" | "prospectPipeline"
  | "repliesExpiring" | "bookingRequestsUnconfirmed";

export interface AdminTab {
  value: string;
  label: string;
  icon: LucideIcon;
  /** Optional external route (uses navigate instead of internal tab content) */
  externalRoute?: string;
  /** Counter key for live badges */
  badgeKey?: AdminBadgeKey;
  /** Mai multe insigne pe aceeași intrare (ex. Flux proprietari: fierbinți + răspunsuri care expiră) */
  badgeKeys?: AdminBadgeKey[];
  /** Keywords for command palette search */
  keywords?: string[];
  /** Optional sub-section label inside the parent group (visual divider only) */
  subgroup?: string;
}

export interface AdminGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  items: AdminTab[];
  /** Ordered list of subgroup labels (for rendering order). Optional. */
  subgroupOrder?: string[];
}

const RAW_GROUPS: AdminGroup[] = [
  {
    id: "flux",
    label: "Flux zilnic",
    icon: Zap,
    items: [
      {
        value: "astazi",
        label: "Astăzi",
        icon: LayoutDashboard,
        keywords: [
          "astazi", "astăzi", "azi", "start", "acum", "prioritati", "priorități",
          "de facut", "de făcut", "centru", "comanda", "comandă", "sumar", "urgent",
        ],
      },
      {
        value: "flux-proprietari",
        label: "Flux proprietari",
        icon: Radar,
        badgeKeys: ["repliesExpiring", "hotProspects"],
        keywords: [
          "flux", "proprietari", "cauta", "caută", "verifica", "verifică", "aproba",
          "contact", "oferta", "ofertă", "whatsapp", "pipeline", "pasi", "pași",
          "anunturi", "anunțuri", "triere", "scadere pret",
        ],
      },
    ],
  },
  {
    id: "operational",
    label: "Operațional",
    icon: Zap,
    items: [
      { value: "dashboard", label: "Panou general", icon: LayoutDashboard, keywords: ["home", "start", "overview"] },
      { value: "meta-receipt", label: "Recepție Meta", icon: MessageSquare, keywords: ["meta", "receptie", "lead", "confirmare", "whatsapp"] },
      { value: "leads", label: "Lead-uri", icon: Users, badgeKey: "newLeads" },
      { value: "chat-inbox", label: "Discuții din chat", icon: MessageSquare, keywords: ["chat", "discutii", "inbox", "andrei", "raspunde", "premium"] },
      { value: "wa-offers", label: "Oferte WhatsApp", icon: MessageSquare, keywords: ["oferte", "whatsapp", "ofertat", "andrei", "pret"] },
      { value: "make-queue", label: "Coadă Make.com", icon: Zap, keywords: ["make", "coada", "webhook", "esuate", "retrimite"] },
      { value: "contracts", label: "Contracte și plăți", icon: FileText, keywords: ["contract", "semnare", "plata", "stripe", "onboarding"] },
      { value: "bookings", label: "Rezervări", icon: CalendarDays },
      { value: "booking-requests", label: "Cereri rezervare", icon: CalendarDays, keywords: ["cereri", "rezervare", "booking requests", "site", "oaspeti"] },
      { value: "ical-sync", label: "Sincronizare iCal", icon: Calendar },
      { value: "reviews", label: "Recenzii", icon: MessageSquare },
      { value: "poi-reviews", label: "Moderare recenzii locuri", icon: MessageSquare, keywords: ["recenzii", "moderare", "poi", "restaurante", "oaspeti", "rating", "aprobare"] },
      { value: "poi-review-notifications", label: "Jurnal Notificări Recenzii", icon: MessageSquare, keywords: ["notificari", "jurnal", "log", "email", "whatsapp", "recenzii", "moderare"] },
    ],
  },
  {
    id: "properties",
    label: "Proprietăți și anunțuri",
    icon: Building,
    items: [
      {
        value: "owner-search",
        label: "Caută anunțuri proprietari",
        icon: Radar,
        keywords: [
          "cauta", "caută", "anunturi", "anunțuri", "proprietari", "proprietar",
          "particular", "olx", "storia", "imobiliare", "publi24", "bursa",
          "cuvinte cheie", "scraper", "radar", "zona", "bloc", "nordone",
          "fructus", "city of mara", "ring", "ateneo", "xcity", "denya", "vivalia", "monarh",
        ],
      },
      {
        value: "triere-anunturi",
        label: "Triere anunțuri colectate",
        icon: Radar,
        keywords: [
          "triere", "duplicate", "duplicat", "deduplicare", "ascunde duplicatele", "portaluri", "olx", "imobiliare",
          "telefon", "dezvaluire", "dezvăluire", "arata numarul", "prospectare", "scraper", "colectate",
        ],
      },
      {
        value: "saved-listings",
        label: "Anunțuri salvate",
        icon: Radar,
        keywords: ["salvate", "anunturi salvate", "preț", "pret", "telefon", "link", "durata sursa", "compar", "prospect"],
      },
      {
        value: "external-published",
        label: "Anunțuri publicate extern",
        icon: Radar,
        keywords: [
          "publicate", "extern", "olx", "storia", "imobiliare", "publi24", "bursa",
          "link", "durata sursa", "durata ramasa", "expira", "compar",
        ],
      },
      {
        value: "price-drops",
        label: "Scăderi de preț",
        icon: Clock,
        keywords: [
          "scadere", "scădere", "scaderi", "preț scăzut", "pret scazut", "alerta pret",
          "alertă preț", "procent", "reducere", "negociabil",
        ],
      },
      {
        value: "daily-price-trends",
        label: "Raport zilnic prețuri",
        icon: Clock,
        keywords: [
          "raport zilnic", "trend", "trenduri", "preturi zilnice", "prețuri zilnice",
          "durata sursa", "scaderi zilnice", "grafic", "evolutie", "evoluție",
        ],
      },
      {
        value: "platform-daily",
        label: "Anunțuri pe platformă / zi",
        icon: Radar,
        keywords: [
          "platforma", "platformă", "pe zi", "zilnic", "live", "acoperire", "olx",
          "storia", "imobiliare", "publi24", "bursa", "cate anunturi", "câte anunțuri",
        ],
      },
      {
        value: "expired-listings",
        label: "Anunțuri expirate",
        icon: Clock,
        keywords: ["expirate", "expirat", "sterse", "inactive", "data expirarii", "istoric anunturi"],
      },
      { value: "properties", label: "Proprietăți", icon: Building },
      { value: "cazare", label: "Cazare", icon: Hotel },
      { value: "channel-listings", label: "Anunțuri pe Canale", icon: BarChart3, keywords: ["booking", "airbnb", "canale", "titluri", "comparare", "seo", "andrei", "google maps", "utm", "linkuri"] },
      { value: "organic-traffic", label: "Trafic din Google", icon: BarChart3, keywords: ["organic", "google", "search console", "luni", "lunar", "cautari", "căutări", "seo trafic"] },
      { value: "site-traffic", label: "Trafic pe Site", icon: BarChart3, keywords: ["trafic", "surse", "durata", "durată", "conversie", "meta", "direct", "vizite"] },
      { value: "cover-rotation", label: "Rotire Coperți", icon: Star, keywords: ["coperta", "poze", "a/b", "cover", "imagini"] },
      { value: "investitii-premium", label: "Investiții Premium", icon: TrendingUp },
      { value: "complexes", label: "Complexe", icon: Building2 },
      { value: "catalogs", label: "Cataloage PDF", icon: FileText },
      {
        value: "listing-import",
        label: "Import Anunț",
        icon: LinkIcon,
        keywords: [
          "import",
          "anunt",
          "anunturi",
          "scraper",
          "radar",
          "radare",
          "extindere radar",
          "extindere radare",
          "keyword radar",
          "cuvinte cheie",
          "cuvinte-cheie",
          "scanare",
          "prospecti",
          "olx",
          "storia",
          "imobiliare",
          "publi24",
        ],
      },
      { value: "owner-codes", label: "Coduri Proprietari", icon: Key },
    ],
  },
  {
    id: "ai-scraper",
    label: "AI și colectare",
    icon: Sparkles,
    subgroupOrder: ["Instrumente AI", "WhatsApp și Andrei", "Booking.com", "Colectare anunțuri"],
    items: [
      // 🧠 AI Tools — utilitare AI pentru conținut și asistență
      { value: "ai-cache", label: "Conținut AI salvat", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["cache", "ai content"] },
      { value: "voice-agent", label: "Agent vocal Andrei", icon: Phone, subgroup: "Instrumente AI", keywords: ["voice", "voice agent", "agent vocal", "apel ai", "andrei"] },
      { value: "andrei-training-lab", label: "Laborator de antrenament Andrei", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["training", "antrenament", "andrei", "simulare", "gemini"] },
      { value: "andrei-prompt-optimization", label: "Optimizare instrucțiuni Andrei", icon: Sparkles, subgroup: "Instrumente AI", externalRoute: "/admin/andrei", keywords: ["prompt", "optimizare", "andrei", "re-antrenare", "aprobare"] },
      { value: "social-drafts", label: "Ciorne rețele sociale", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["facebook", "instagram", "social", "postare", "draft"] },
      { value: "social-posts", label: "Postări publicate", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["facebook", "instagram", "social", "postare", "publicat", "link"] },
      { value: "reel-studio", label: "Generator clipuri scurte", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["reels", "video", "instagram", "facebook", "apart"] },
      { value: "social-engine", label: "Motor rețele sociale (Make.com)", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["social", "make", "webhook", "programare", "scraping", "caption"] },
      { value: "content-improvement", label: "Centru Auto-îmbunătățire", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["auto", "imbunatatire", "seo", "social", "blog", "invatare", "recomandari"] },
      { value: "whatsapp-andrei", label: "Andrei pe WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["whatsapp", "wa", "andrei", "chat"] },
      { value: "whatsapp-queue", label: "Coadă WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["whatsapp", "coada", "queue", "outbound", "template", "rate limit"] },
      { value: "whatsapp-test", label: "Test mesaj WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["test", "sablon", "șablon", "v6", "trimite", "proprietar", "butoane"] },
      { value: "whatsapp-history", label: "Istoric WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["whatsapp", "istoric", "mesaje", "trimise", "erori", "meta", "log"] },
      { value: "whatsapp-dashboard", label: "Panou WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["whatsapp", "dashboard", "coada", "trimise", "esuate", "meta", "statistici", "make"] },
      { value: "make-leads", label: "Lead-uri Make", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["make", "lead", "agent", "automatizare", "webhook", "raspunsuri", "transfer"] },
      { value: "whatsapp-live", label: "Conversații în direct", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["whatsapp", "conversatii", "live", "discutii", "chat", "client", "agent", "fir"] },
      { value: "whatsapp-chat", label: "Discuție WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["chat", "whatsapp", "trimite", "mesaj", "agent", "client", "direct", "raspuns"] },
      { value: "whatsapp-threads", label: "Discuții", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["discutii", "fir", "thread", "chat", "whatsapp", "client", "agent", "istoric", "oferta"] },
      { value: "whatsapp-live-dashboard", label: "Panou conversații în direct", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["whatsapp", "dashboard", "live", "primite", "raspunsuri", "abandonate", "blocaj", "agent"] },
      { value: "whatsapp-daily-emails", label: "E-mailuri zilnice", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["email", "emailuri", "zilnice", "digest", "rezumat", "backup", "fir", "conversatii", "whatsapp"] },
      { value: "make-status", label: "Stare Make", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["make", "scenariu", "stare", "status", "ultima rulare", "livrate", "esuate", "re-run", "webhook"] },
      { value: "whatsapp-analytics", label: "Analiză conversații", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["whatsapp", "conversatii", "analiza", "grafic", "livrate", "esuate", "abandonate", "zile", "dashboard"] },
      { value: "whatsapp-sources", label: "Surse și durată discuții", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["whatsapp", "sursa", "surse", "durata", "anunt", "contact", "recontactare", "agent", "discutii"] },
      { value: "whatsapp-transactions", label: "Tranzacții WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["whatsapp", "tranzactii", "apartament", "anunt", "vanzare", "dashboard", "grafic"] },
      { value: "whatsapp-offers", label: "Oferte livrate", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["oferte", "livrate", "ofertă", "apartament", "agent", "data", "fir", "whatsapp"] },
      { value: "whatsapp-daily-report", label: "Raport zilnic discuții", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["raport", "zilnic", "discutii", "mesaje", "clienti", "agent", "oferte", "intalniri", "activitate", "whatsapp"] },
      { value: "whatsapp-template-efficiency", label: "Eficiență mesaj WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["eficienta", "sablon", "v6", "rata raspuns", "butoane", "whatsapp", "prim contact"] },
      { value: "whatsapp-zone-report", label: "Mesaje v6 pe zonă", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["zona", "v6", "raspunsuri", "cartier", "whatsapp", "prim contact"] },
      { value: "whatsapp-andrei-log", label: "Conversații Andrei", icon: BarChart3, subgroup: "WhatsApp și Andrei", keywords: ["conversatie", "andrei", "mesaje", "urgent", "alerte", "raspunsuri", "zona"] },
      { value: "whatsapp-client-calls", label: "Apeluri de făcut", icon: BarChart3, subgroup: "WhatsApp și Andrei", keywords: ["apel", "suna", "telefon", "client", "interval"] },
      { value: "whatsapp-client-viewings", label: "Vizionări programate", icon: BarChart3, subgroup: "WhatsApp și Andrei", keywords: ["vizionare", "programare", "client", "zona", "camere", "confirmat"] },
      { value: "whatsapp-funnel", label: "Conversii prospectare", icon: BarChart3, subgroup: "WhatsApp și Andrei", keywords: ["conversii", "funnel", "v6", "vizionare", "colaborare", "interesati", "citite", "livrate", "whatsapp"] },
      { value: "whatsapp-zone-replies", label: "Răspunsuri automate pe zonă", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["raspuns automat", "zona", "butoane", "v6", "whatsapp"] },
      { value: "whatsapp-activity-report", label: "Raport WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["raport", "whatsapp", "mesaje", "trimise", "primite", "automate", "activitate", "trimite pe whatsapp"] },
      { value: "whatsapp-meetings", label: "Vizite confirmate", icon: CalendarDays, subgroup: "WhatsApp și Andrei", keywords: ["vizite", "vizionare", "confirmate", "data", "ora", "apartament", "intalnire", "whatsapp"] },
      { value: "booking-scrape", label: "Note Booking.com", icon: Sparkles, subgroup: "Booking.com", keywords: ["booking", "note", "recenzii", "rating", "preluare", "scrape", "istoric"] },
      { value: "booking-reviews", label: "Recenzii Booking.com", icon: Star, subgroup: "Booking.com", keywords: ["booking", "recenzii", "note", "rating", "review", "oaspeti"] },


      { value: "photo-studio", label: "Studio foto AI", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["foto", "image"] },
      { value: "seo-optimizer", label: "SEO AI", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["seo"] },
      { value: "ai-memory", label: "Memorie AI", icon: Brain, subgroup: "Instrumente AI", keywords: ["memorie", "context"] },
      { value: "investment-analysis", label: "Analiză Investiții", icon: TrendingUp, subgroup: "Instrumente AI", keywords: ["investitii", "roi", "analiza", "glm", "ai"] },
      { value: "seo-guide-generator", label: "Generator Ghiduri SEO", icon: FileText, subgroup: "Instrumente AI", keywords: ["seo", "ghid", "articol", "blog", "cartier", "complex", "glm"] },
      { value: "blog-autopilot", label: "Articole automate", icon: FileText, subgroup: "Instrumente AI", keywords: ["articol", "blog", "autopilot", "draft", "publicare", "programat"] },

      // 🔍 Scraper Pipeline — ecran UNIFICAT (observabilitate + prospecți + aprobare/publicare)
      { value: "unified-pipeline", label: "Flux unificat de colectare", icon: Radar, badgeKey: "prospectPipeline", subgroup: "Colectare anunțuri", keywords: ["pipeline", "unificat", "prospects", "scraper", "monitor", "keywords", "aprobare", "publicare", "leads", "bot", "hot", "agentii"] },
      { value: "publicate-realtrust", label: "Publicate pe realtrust.ro", icon: BadgeCheck, subgroup: "Colectare anunțuri", keywords: ["publicate", "realtrust", "re-publicare", "asteptare", "site"] },
      { value: "whatsapp-edit-listing", label: "Editează din WhatsApp", icon: BadgeCheck, subgroup: "Colectare anunțuri", keywords: ["editeaza", "whatsapp", "anunt", "proprietar", "conversatie"] },
      { value: "anunturi-preluate", label: "Anunțuri Preluate Automat", icon: BadgeCheck, subgroup: "Colectare anunțuri", keywords: ["anunturi preluate", "acorduri whatsapp", "acord", "confirm", "da public", "publicate", "proprietari", "prospectare", "pipeline", "preluate automat"] },
      { value: "analize-anunturi", label: "Analize (Analizează un anunț)", icon: Radar, subgroup: "Colectare anunțuri", keywords: ["analize", "analizeaza un anunt", "analiza anunt", "scor", "pret tinta", "negociere", "evaluare"] },
      { value: "rapoarte-pdf-analize", label: "Rapoarte PDF descărcate", icon: Radar, subgroup: "Colectare anunțuri", keywords: ["pdf", "rapoarte", "descarcari", "raport"] },
      { value: "harta-preturi", label: "Hartă prețuri cartiere", icon: Radar, subgroup: "Colectare anunțuri", keywords: ["harta", "pret mp", "cartiere", "mediana"] },


    ],
  },
  {
    id: "marketing",
    label: "Marketing și analize",
    icon: BarChart3,
    items: [
      { value: "leads-analytics", label: "Parcurs lead-uri", icon: BarChart3 },
      { value: "tracking-qa", label: "Validare urmărire", icon: Activity, keywords: ["ga4", "meta", "capi", "pixel", "conversii", "test", "dry run"] },
      { value: "tracking-alerts", label: "Alerte urmărire", icon: Activity, keywords: ["ga4", "alerta", "scadere", "sesiuni", "email", "monitorizare"] },
      { value: "viteza-site", label: "Viteză site (vizitatori reali)", icon: Activity, externalRoute: "/admin/viteza-site", keywords: ["viteza", "lcp", "cls", "inp", "core web vitals", "pagespeed", "performanta", "regresie", "alerta"] },
      { value: "conversion-report", label: "Raport Conversii", icon: BarChart3, keywords: ["utm", "gclid", "atribuire", "sursa", "rata conversie", "saptamanal", "raport"] },
      { value: "listing-conversions", label: "Conversii Anunțuri", icon: BarChart3, keywords: ["vizite", "cazare", "contact", "evaluare", "anunturi active", "conversii"] },


      { value: "funnel-analytics", label: "Parcurs de conversie", icon: Target },
      { value: "cta-analytics", label: "Analiză butoane de acțiune", icon: MousePointerClick },
      { value: "blog-cta-ab", label: "Test A/B butoane blog", icon: FlaskConical },
      { value: "blog-hub-clicks", label: "Clickuri pagini blog", icon: MapPin, keywords: ["hub", "locatie", "blog", "geo"] },
      { value: "property-views", label: "Vizualizări", icon: BarChart3 },
      { value: "evaluare-engagement", label: "Interacțiune la evaluare", icon: Activity },
      { value: "followup-stats", label: "Urmărire clienți", icon: MailCheck },
      { value: "ab-testing", label: "Testare A/B", icon: FlaskConical },
      { value: "email-campaigns", label: "Campanii e-mail", icon: Megaphone },
      { value: "newsletter", label: "Buletin informativ", icon: Mail },
      { value: "discount-codes", label: "Coduri promoționale", icon: Euro },
      { value: "blog", label: "Gestionare blog", icon: FileText, keywords: ["blog", "manager", "articole", "articles", "posts", "content"] },
      { value: "community", label: "Comunitate", icon: PenLine },
      { value: "guest-guides", label: "Portal Oaspeți", icon: BookOpen },
      { value: "local-tips", label: "Sfaturi Locale", icon: Lightbulb },
      { value: "video-testimonials", label: "Testimoniale video", icon: Play },
      { value: "auto-publish-logs", label: "Jurnal publicare automată", icon: FileText, keywords: ["blog", "cron", "indexnow", "logs", "auto", "publish"] },
    ],
  },
  {
    id: "system",
    label: "Site și sistem",
    icon: Wrench,
    items: [
      { value: "hero-video", label: "Video și text principal", icon: Film },
      { value: "poi", label: "Locuri de interes", icon: MapPin, keywords: ["poi", "locuri de interes", "puncte de interes", "restaurante", "atractii"] },
      { value: "maintenance", label: "Mentenanță", icon: Wrench },
      { value: "captcha", label: "Verificare anti-robot", icon: Shield },
      { value: "email-health", label: "Stare E-mail", icon: MailCheck, keywords: ["email", "notify", "dns", "domeniu", "resend", "livrare", "retry", "verificare"] },

      { value: "team-access", label: "Echipă și acces Admin", icon: Users, keywords: ["echipa", "colegi", "conturi", "acces", "admin", "parola", "rol", "utilizatori", "team"] },
      { value: "security", label: "Securitate", icon: ShieldCheck },
      { value: "ai-security", label: "Securitate AI", icon: ShieldCheck, keywords: ["ai", "openrouter", "scan", "tokens", "permissions"] },
      { value: "system-health", label: "Monitorizare sistem", icon: Activity, keywords: ["audit", "cron", "monitor", "health", "alerts"] },
      { value: "automation", label: "Automatizări", icon: Sparkles, keywords: ["automation", "automatizare", "automatizari", "kill switch", "joburi", "approvals", "aprobari"] },
      { value: "blog-error-feed", label: "Erori interfață", icon: ShieldCheck, keywords: ["errors", "erori", "blog", "401", "403", "correlation"] },
      { value: "not-found-logs", label: "Monitorizare 404", icon: LinkIcon, keywords: ["404", "not found", "linkuri rupte", "broken links", "redirect"] },
      { value: "property-analyses", label: "Istoric analize AI", icon: Sparkles, keywords: ["analiza", "analize", "ai", "randament", "pdf", "raport", "share"] },

    ],
  },
];

/** Paginile WhatsApp existente, accesibile din „Centru WhatsApp” → Toate instrumentele. */
export const WA_HUB_TOOL_GROUPS: { title: string; views: string[] }[] = [
  { title: "Conversații", views: ["whatsapp-andrei", "whatsapp-live", "whatsapp-chat", "whatsapp-threads"] },
  { title: "Trimiteri", views: ["whatsapp-queue", "whatsapp-history", "whatsapp-test", "whatsapp-zone-replies", "whatsapp-daily-emails"] },
  {
    title: "Rapoarte detaliate",
    views: [
      "whatsapp-dashboard", "whatsapp-live-dashboard", "whatsapp-analytics", "whatsapp-activity-report", "whatsapp-daily-report",
      "whatsapp-template-efficiency", "whatsapp-zone-report", "whatsapp-funnel", "whatsapp-andrei-log", "whatsapp-sources",
      "whatsapp-offers", "whatsapp-transactions", "whatsapp-client-calls", "whatsapp-client-viewings", "whatsapp-meetings",
    ],
  },
];
export const WA_HUB_VIEWS: string[] = WA_HUB_TOOL_GROUPS.flatMap((g) => g.views);

/** Paginile combinate WhatsApp anterioare: scoase din meniu, adresele lor vechi rămân valide. */
const LEGACY_HUB_TABS: AdminTab[] = [
  { value: "hub-wa-conversations", label: "Conversații WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei" },
  { value: "hub-wa-sending", label: "Trimiteri WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei" },
  { value: "hub-wa-reports", label: "Rapoarte WhatsApp", icon: BarChart3, subgroup: "WhatsApp și Andrei" },
];

/**
 * Pagini combinate: înlocuiesc în meniu paginile listate în `views` (adresele vechi rămân valide).
 * Contopiri 2026-12-18 (decizia lui Adrian, audit Admin): o singură intrare în meniu per
 * subiect, paginile existente devin taburi în hub, nimic șters — reversibil din această listă.
 * Strângere duplicate 2026-12-19 (Adrian: „Repara te rog”): SEO, colectarea, analizele,
 * canalele/cataloagele, conținutul site/oaspeți și automatizările intră în hub-uri pe
 * subiect — meniul vizibil scade de la 48 la 33 de intrări, fiecare pagină contopită
 * rămâne tab în hub și adresă veche validă, instrumentele unice nu se pierd.
 */
const HUB_TABS: Array<{ group: string; before: string; tab: AdminTab; views: string[] }> = [
  { group: "operational", before: "leads", tab: { value: "hub-leads", label: "Lead-uri", icon: Users, badgeKey: "newLeads", keywords: ["lead", "meta", "receptie", "chat", "discutii", "oferte whatsapp", "crm"] }, views: ["leads", "meta-receipt", "chat-inbox", "wa-offers"] },
  { group: "operational", before: "bookings", tab: { value: "hub-bookings", label: "Rezervări", icon: CalendarDays, badgeKey: "bookingRequestsUnconfirmed", keywords: ["rezervari", "cereri", "ical"] }, views: ["bookings", "booking-requests", "ical-sync"] },
  { group: "operational", before: "make-queue", tab: { value: "hub-make", label: "Make și automatizări", icon: Zap, keywords: ["make", "coada", "webhook", "scenariu", "automatizare", "automation", "kill switch", "joburi", "approvals"] }, views: ["make-queue", "make-status", "make-leads", "automation"] },
  { group: "operational", before: "reviews", tab: { value: "hub-reviews", label: "Recenzii", icon: Star, keywords: ["recenzii", "reviews", "booking", "poi", "moderare"] }, views: ["reviews", "poi-reviews", "poi-review-notifications", "booking-scrape", "booking-reviews"] },
  { group: "properties", before: "saved-listings", tab: { value: "hub-market-listings", label: "Piața anunțurilor", icon: Clock, keywords: ["salvate", "extern", "expirate", "scaderi", "preturi", "platforma"] }, views: ["saved-listings", "external-published", "price-drops", "daily-price-trends", "platform-daily", "expired-listings"] },
  { group: "properties", before: "properties", tab: { value: "hub-properties", label: "Proprietăți", icon: Building, keywords: ["proprietati", "cazare", "investitii premium", "editor", "coperta", "rotire", "studio foto"] }, views: ["properties", "cazare", "investitii-premium", "cover-rotation", "photo-studio"] },
  { group: "properties", before: "channel-listings", tab: { value: "hub-distributie", label: "Canale și cataloage", icon: BarChart3, keywords: ["canale", "booking", "airbnb", "cataloage", "pdf", "distributie", "titluri"] }, views: ["channel-listings", "catalogs"] },
  { group: "ai-scraper", before: "content-improvement", tab: { value: "hub-seo", label: "SEO și conținut AI", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["seo", "ghid", "articol", "blog", "auto-imbunatatire", "continut", "recomandari"] }, views: ["seo-optimizer", "seo-guide-generator", "content-improvement"] },
  { group: "ai-scraper", before: "seo-optimizer", tab: { value: "hub-colectare", label: "Colectare și preluare", icon: Radar, badgeKey: "prospectPipeline", subgroup: "Colectare anunțuri", keywords: ["colectare", "pipeline", "unificat", "prospects", "scraper", "preluate", "publicate", "editeaza whatsapp", "acorduri", "aprobare"] }, views: ["unified-pipeline", "publicate-realtrust", "anunturi-preluate", "whatsapp-edit-listing"] },
  { group: "ai-scraper", before: "investment-analysis", tab: { value: "hub-analize", label: "Analize și prețuri", icon: TrendingUp, subgroup: "Colectare anunțuri", keywords: ["analize", "analiza anunt", "investitii", "roi", "rapoarte pdf", "harta preturi", "mediana", "evaluare"] }, views: ["analize-anunturi", "rapoarte-pdf-analize", "harta-preturi", "investment-analysis"] },
  { group: "ai-scraper", before: "social-drafts", tab: { value: "hub-social", label: "Rețele sociale", icon: Sparkles, subgroup: "Instrumente AI", keywords: ["social", "facebook", "instagram", "draft", "postari publicate", "reels", "make", "programare"] }, views: ["social-engine", "social-drafts", "social-posts", "reel-studio"] },
  { group: "ai-scraper", before: "whatsapp-andrei", tab: { value: "hub-whatsapp", label: "Centru WhatsApp", icon: MessageSquare, subgroup: "WhatsApp și Andrei", keywords: ["whatsapp", "wa", "coada", "trimiteri", "atentie", "operator", "comision", "negociere", "rapoarte", "test", "131042", "deblocheaza", "reincearca", "chat", "andrei", "discutii"] }, views: [...WA_HUB_VIEWS] },
  { group: "marketing", before: "leads-analytics", tab: { value: "hub-conversions", label: "Conversii și parcurs", icon: Target, keywords: ["conversii", "funnel", "cta", "vizualizari", "utm", "trafic google", "trafic site"] }, views: ["conversion-report", "listing-conversions", "leads-analytics", "funnel-analytics", "cta-analytics", "property-views", "evaluare-engagement", "organic-traffic", "site-traffic"] },
  { group: "marketing", before: "tracking-qa", tab: { value: "hub-tracking", label: "Urmărire conversii", icon: Activity, keywords: ["ga4", "meta", "tracking", "alerte"] }, views: ["tracking-qa", "tracking-alerts"] },
  { group: "marketing", before: "followup-stats", tab: { value: "hub-email", label: "E-mail și urmărire", icon: MailCheck, keywords: ["email", "newsletter", "follow-up", "ab testing", "campanii"] }, views: ["followup-stats", "email-campaigns", "newsletter", "ab-testing"] },
  { group: "marketing", before: "blog", tab: { value: "hub-blog", label: "Blog", icon: FileText, keywords: ["blog", "articole", "autopilot", "cta ab", "hub clicks", "auto-publish", "logs"] }, views: ["blog", "blog-autopilot", "blog-cta-ab", "blog-hub-clicks", "auto-publish-logs"] },
  { group: "marketing", before: "community", tab: { value: "hub-continut", label: "Conținut site și oaspeți", icon: BookOpen, keywords: ["continut", "comunitate", "portal oaspeti", "sfaturi locale", "video", "hero", "poi", "ghid"] }, views: ["community", "guest-guides", "local-tips", "video-testimonials", "hero-video", "poi"] },
  { group: "system", before: "security", tab: { value: "hub-security", label: "Securitate", icon: ShieldCheck, keywords: ["securitate", "checklist", "ai security", "scan"] }, views: ["security", "ai-security"] },
  { group: "system", before: "system-health", tab: { value: "hub-system-health", label: "Stare sistem", icon: Activity, keywords: ["health", "captcha", "stare email", "erori frontend", "404", "istoric analize", "cron", "monitor"] }, views: ["system-health", "captcha", "email-health", "blog-error-feed", "not-found-logs", "property-analyses"] },
];

/**
 * Arhivate reversibil din meniu (2026-12-18): funcția trăiește în ecranul canonic,
 * adresa veche rămâne validă. Nefolosit nu înseamnă inutil — nimic nu e șters.
 * - dashboard: duplică „Astăzi” (centrul de comandă zilnic)
 * - owner-search: căutarea de anunțuri trăiește în „Flux proprietari”
 * - andrei-training-lab: Training Lab e în pagina Voice Agent, lângă lecții
 * - ai-memory: fără legătură cu fluxul viu
 */
export const ARCHIVED_TABS = new Set([
  "dashboard", "owner-search", "andrei-training-lab", "ai-memory",
  // Secțiuni fără intrare în meniu (audit Admin 2026-12-18): loaderul exista, dar fără
  // definiție de tab adresa veche cădea pe „Astăzi". Arhivate reversibil: adresa directă
  // funcționează, meniul rămâne curat, nimic șters.
  "prospects", "scraper-status", "agency-ai", "prospect-pipeline", "scraper-monitor",
  // Panouri orfane fără niciun apelant, arhivate la fel (funcția unică rămâne accesibilă).
  "referral-manager", "twilio-calls-log", "andrei-profile-scores",
]);

/** Definițiile taburilor arhivate de mai sus (nu apar în meniu, doar adresa directă). */
const ARCHIVED_SECTION_TABS: AdminTab[] = [
  { value: "prospects", label: "Prospecte (arhivat)", icon: Users, keywords: ["prospecte", "arhivat"] },
  { value: "scraper-status", label: "Stare colectare (arhivat)", icon: Radar, keywords: ["scraper", "colectare", "arhivat"] },
  { value: "agency-ai", label: "Detectare agenții AI (arhivat)", icon: Brain, keywords: ["agentii", "detectare", "arhivat"] },
  { value: "prospect-pipeline", label: "Flux prospecte (arhivat)", icon: Radar, keywords: ["pipeline", "prospecte", "arhivat"] },
  { value: "scraper-monitor", label: "Monitor colectare (arhivat)", icon: Activity, keywords: ["monitor", "colectare", "arhivat"] },
  { value: "referral-manager", label: "Recomandări proprietari (arhivat)", icon: Users, keywords: ["recomandari", "referral", "arhivat"] },
  { value: "twilio-calls-log", label: "Jurnal apeluri Twilio (arhivat)", icon: Phone, keywords: ["twilio", "apeluri", "arhivat"] },
  { value: "andrei-profile-scores", label: "Scoruri profil Andrei (arhivat)", icon: BarChart3, keywords: ["andrei", "scoruri", "arhivat"] },
];

/** Rute admin autonome fără link în meniu: găsite prin căutare, deschise pe ruta lor. */
export const ARCHIVED_ROUTE_TABS: AdminTab[] = [
  { value: "stare-baza", label: "Stare bază de date", icon: Activity, externalRoute: "/admin/stare-baza", keywords: ["baza", "db", "health"] },
  { value: "lead-dashboard", label: "Panou lead-uri", icon: Users, externalRoute: "/admin/lead-dashboard", keywords: ["lead", "dashboard"] },
  { value: "anunturi-gasite", label: "Anunțuri găsite", icon: Radar, externalRoute: "/admin/anunturi-gasite", keywords: ["anunturi", "gasite"] },
];

/**
 * Componente Admin orfane (niciun apelant), arhivate reversibil 2026-12-18 — nefolosit
 * nu înseamnă inutil, nimic nu e șters. Cele fără props au tab arhivat mai sus; cele cu
 * props rămân în cod pentru reconectare.
 */
export const ARCHIVED_COMPONENTS = [
  "ReferralManager", "TwilioCallsLog", "AndreiProfileScoresChart",
  "ScraperLeadActions", "GoogleIndexingBadge", "AdminCommandPalette",
] as const;

const HIDDEN = new Set([...HUB_TABS.flatMap((h) => h.views), ...ARCHIVED_TABS]);

export const ADMIN_GROUPS: AdminGroup[] = RAW_GROUPS.map((g) => {
  const items: AdminTab[] = [];
  for (const it of g.items) {
    for (const h of HUB_TABS) if (h.group === g.id && h.before === it.value) items.push(h.tab);
    if (!HIDDEN.has(it.value)) items.push(it);
  }
  return { ...g, items };
});

/** Include și paginile ascunse din meniu, ca adresele vechi și taburile din pagini combinate să aibă titlu. */
export const ALL_TABS: AdminTab[] = [...ADMIN_GROUPS.flatMap((g) => g.items), ...RAW_GROUPS.flatMap((g) => g.items).filter((t) => HIDDEN.has(t.value)), ...LEGACY_HUB_TABS, ...ARCHIVED_SECTION_TABS, ...ARCHIVED_ROUTE_TABS];

export function findTab(value: string): AdminTab | undefined {
  return ALL_TABS.find((t) => t.value === value);
}

export function findGroupOf(value: string): AdminGroup | undefined {
  return ADMIN_GROUPS.find((g) => g.items.some((i) => i.value === value))
    ?? RAW_GROUPS.find((g) => g.items.some((i) => i.value === value))
    ?? (LEGACY_HUB_TABS.some((t) => t.value === value) ? ADMIN_GROUPS.find((g) => g.id === "ai-scraper") : undefined);
}

/**
 * Valoarea canonică din meniu pentru un tab vechi (arhivat sau contopit într-un hub).
 * Favoritele și Recentele salvate înainte de contopiri arătau spre căi paralele
 * (ex. „dashboard” arhivat, „leads” în loc de hub-ul Lead-uri) — se normalizează
 * la intrarea vizibilă, fără a schimba adresele vechi, care rămân valide.
 * Taburile arhivate fără echivalent viu întorc `undefined` și ies doar din
 * Favorite/Recente, nu din Admin.
 */
const LEGACY_TAB_CANONICAL: Record<string, string> = {
  dashboard: "astazi",
  "owner-search": "flux-proprietari",
  "andrei-training-lab": "voice-agent",
  "prospect-listings": "flux-proprietari",
  prospects: "flux-proprietari",
  "scraper-status": "unified-pipeline",
  "scraper-monitor": "unified-pipeline",
  "agency-ai": "triere-anunturi",
  "prospect-pipeline": "unified-pipeline",
  "hub-wa-conversations": "hub-whatsapp",
  "hub-wa-sending": "hub-whatsapp",
  "hub-wa-reports": "hub-whatsapp",
};

const VISIBLE_TAB_VALUES = new Set(ADMIN_GROUPS.flatMap((g) => g.items.map((i) => i.value)));
const HUB_VIEW_CANONICAL = new Map(HUB_TABS.flatMap((h) => h.views.map((v) => [v, h.tab.value] as const)));

export function canonicalAdminTabValue(value: string): string | undefined {
  if (VISIBLE_TAB_VALUES.has(value)) return value;
  return HUB_VIEW_CANONICAL.get(value) ?? LEGACY_TAB_CANONICAL[value];
}

/** Normalizează o listă salvată (Favorite/Recente): canonic, fără duplicate, fără excluse. */
export function normalizeAdminTabList(values: string[], exclude: string[] = []): string[] {
  const excluded = new Set(exclude.map(canonicalAdminTabValue).filter(Boolean));
  const out: string[] = [];
  for (const value of values) {
    const canonical = canonicalAdminTabValue(value);
    if (canonical && !excluded.has(canonical) && !out.includes(canonical)) out.push(canonical);
  }
  return out;
}

/**
 * Grupul din meniu al unui tab, inclusiv pentru paginile contopite în hub
 * (ex. „seo-optimizer” → grupul hub-ului SEO și conținut AI).
 */
export function adminGroupIdForTab(value: string): string | undefined {
  const canonical = canonicalAdminTabValue(value) ?? value;
  return ADMIN_GROUPS.find((g) => g.items.some((i) => i.value === canonical))?.id
    ?? findGroupOf(value)?.id;
}

/**
 * Grupurile deschise implicit în sertarul Admin: pe mobil doar grupul
 * ecranului curent (sertarul are 33 de intrări), pe desktop toate.
 * Favoritele și Recentele stau deasupra grupurilor și rămân mereu vizibile.
 */
export function defaultOpenAdminGroups(activeTab: string, isMobile: boolean): string[] {
  if (!isMobile) return ADMIN_GROUPS.map((g) => g.id);
  const current = adminGroupIdForTab(activeTab);
  return current ? [current] : ["flux"];
}

/** Comută un grup pliabil, fără duplicate și fără a atinge celelalte grupuri. */
export function toggleAdminGroup(openGroups: string[], groupId: string): string[] {
  return openGroups.includes(groupId)
    ? openGroups.filter((id) => id !== groupId)
    : [...openGroups, groupId];
}
