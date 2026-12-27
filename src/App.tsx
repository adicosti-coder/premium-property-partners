import { deferPastPaint } from "@/lib/deferPastPaint";
import { Suspense, lazy, useState, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation, useNavigationType } from "react-router-dom";
import { LanguageProvider } from "@/i18n/LanguageContext";
import RedirectWithQuery from "@/components/routing/RedirectWithQuery";
import { PhraseTranslator } from "@/i18n/PhraseTranslator";
import { ThemeProvider } from "@/hooks/useTheme";
import { AnimationPreferenceProvider } from "@/hooks/useAnimationPreference";
import ErrorBoundary from "@/components/ErrorBoundary";
import { FAQSchemaProvider } from "@/hooks/useFAQSchema";
import CanonicalHreflang from "@/components/seo/CanonicalHreflang";
import ComplexRedirect from "@/components/seo/ComplexRedirect";
import TrailingSlashRedirect from "@/components/seo/TrailingSlashRedirect";
import LegacyPropertyRedirect from "@/components/seo/LegacyPropertyRedirect";
import { LEGACY_PROPERTY_REDIRECTS } from "@/data/legacyPropertyPaths";
import { REMOVED_ZONE_REDIRECTS } from "@/data/removedZonePaths";
import { captureCampaignAttribution } from "@/lib/campaignAttribution";
import { isChunkLoadError, reserveChunkReload } from "@/lib/chunkRecovery";
import RouteLoading from "@/components/RouteLoading";
import { TOP_ROUTE_IMPORTERS, installTopRoutePrefetch } from "@/lib/routePrefetch";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";

const CookieConsent = lazy(() => import("@/components/CookieConsent"));
const GlobalChatAssistant = lazy(() => import("@/components/GlobalChatAssistant"));
// The single floating WhatsApp button (+40 799 069 256), mounted globally; FloatingActionMenu is intentionally not mounted.
const SmartWhatsApp = lazy(() => import("@/components/SmartWhatsApp"));
const SocialCampaign = lazy(() => import("@/pages/SocialCampaign"));
const AnalizaShortLink = lazy(() => import("@/pages/AnalizaShortLink"));
const EstimateShortLink = lazy(() => import("@/pages/EstimateShortLink"));

// Handle dynamic import failures (stale cache) by reloading the page
const handleDynamicImportError = (error: Error): never => {
  if (isChunkLoadError(error)) {
    try {
      if (reserveChunkReload(window.sessionStorage, window.location.href, navigator.onLine)) {
        window.location.reload();
      }
    } catch {
      // Restricted browser storage: show the existing recovery screen instead.
    }
  }
  
  // Always re-throw so the lazy() promise never resolves to undefined
  throw error;
};

// Wrap lazy imports with error handling
const lazyWithRetry = <Props extends object>(importFn: () => Promise<{ default: React.ComponentType<Props> }>) => {
  return lazy(() => importFn().catch(handleDynamicImportError));
};

// Configure React Query defaults for better stability on custom domains
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60, // 1 minute default stale time
      retry: 2,
      refetchOnWindowFocus: false, // Prevent data disappearing on window focus
      refetchIntervalInBackground: false, // Politica unică de polling (2026-12-19): niciun refetchInterval nu rulează cu fila ascunsă
      refetchOnReconnect: true,
    },
  },
});

const GA_MEASUREMENT_ID = "G-JXDGWL3G6V";

// Index loaded eagerly — it's the landing page and LCP depends on it rendering fast
import Index from "./pages/Index";
const NotFound = lazyWithRetry(() => import("./pages/NotFound"));

// Lazy loaded pages (code splitting for performance)
const Auth = lazyWithRetry(() => import("./pages/Auth"));
const OAuthConsent = lazyWithRetry(() => import("./pages/OAuthConsent"));
const Admin = lazyWithRetry(() => import("./pages/Admin"));
const PropertyDetail = lazyWithRetry(() => import("./pages/PropertyDetail"));
const ResetPassword = lazyWithRetry(() => import("./pages/ResetPassword"));
const Favorites = lazyWithRetry(() => import("./pages/Favorites"));
const PentruOaspeti = lazyWithRetry(TOP_ROUTE_IMPORTERS["/cazare"]);
const Guests = lazyWithRetry(() => import("./pages/Guests"));
const Imobiliare = lazyWithRetry(TOP_ROUTE_IMPORTERS["/imobiliare"]);
const Anunturi = lazyWithRetry(() => import("./pages/Anunturi"));
const Blog = lazyWithRetry(() => import("./pages/Blog"));
const BlogCategory = lazyWithRetry(() => import("./pages/BlogCategory"));
const BlogLocation = lazyWithRetry(() => import("./pages/BlogLocation"));
const BlogArticlePage = lazyWithRetry(() => import("./pages/BlogArticle"));
const Investitii = lazyWithRetry(() => import("./pages/Investitii"));
const WhyBookDirect = lazyWithRetry(() => import("./pages/WhyBookDirect"));
const OwnerAuth = lazyWithRetry(() => import("./pages/OwnerAuth"));
const OwnerDashboard = lazyWithRetry(() => import("./pages/OwnerDashboard"));
const AboutUs = lazyWithRetry(() => import("./pages/AboutUs"));
const PentruProprietari = lazyWithRetry(TOP_ROUTE_IMPORTERS["/pentru-proprietari"]);
const Profile = lazyWithRetry(() => import("./pages/Profile"));
const Settings = lazyWithRetry(() => import("./pages/Settings"));
const CommunityArticles = lazyWithRetry(() => import("./pages/CommunityArticles"));
const CommunityArticleDetail = lazyWithRetry(() => import("./pages/CommunityArticleDetail"));
const SubmitArticle = lazyWithRetry(() => import("./pages/SubmitArticle"));
const EditArticle = lazyWithRetry(() => import("./pages/EditArticle"));
const PublicProfile = lazyWithRetry(() => import("./pages/PublicProfile"));
const ReferralProgram = lazyWithRetry(() => import("./pages/ReferralProgram"));
const Complexe = lazyWithRetry(() => import("./pages/Complexe"));
const ComplexDetail = lazyWithRetry(() => import("./pages/ComplexDetail"));
const Preturi = lazyWithRetry(() => import("./pages/Preturi"));
const ZoneLanding = lazyWithRetry(() => import("./pages/ZoneLanding"));
const AnalizaProprietate = lazyWithRetry(() => import("./pages/AnalizaProprietate"));
const GuestGuide = lazyWithRetry(() => import("./pages/GuestGuide"));
const CatalogInvestitii = lazyWithRetry(() => import("./pages/CatalogInvestitii"));
const LegalPage = lazyWithRetry(() => import("./pages/LegalPage"));
const Unsubscribe = lazyWithRetry(() => import("./pages/Unsubscribe"));
const AdminMfaRoute = lazyWithRetry(() => import("./components/admin/AdminMfaRoute"));
const ScraperLeads = lazyWithRetry(() => import("./pages/ScraperLeads"));
const ScraperPreview = lazyWithRetry(() => import("./pages/ScraperPreview"));
const ProspectListings = lazyWithRetry(() => import("./pages/ProspectListings"));
const AnunturiGasite = lazyWithRetry(() => import("./pages/AnunturiGasite"));
const AnuntProprietar = lazyWithRetry(() => import("./pages/AnuntProprietar"));
const AnunturiProprietari = lazyWithRetry(() => import("./pages/AnunturiProprietari"));
const ImobiliareTimisoara = lazyWithRetry(() => import("./pages/ImobiliareTimisoara"));
const NeighborhoodDetail = lazyWithRetry(() => import("./pages/NeighborhoodDetail"));
const ZoneInvestitiiTimisoara = lazyWithRetry(() => import("./pages/ZoneInvestitiiTimisoara"));
const GhidEvaluareApartament = lazyWithRetry(() => import("./pages/GhidEvaluareApartament"));
const AutorAdrianCosti = lazyWithRetry(() => import("./pages/AutorAdrianCosti"));
const CalculatorROI = lazyWithRetry(TOP_ROUTE_IMPORTERS["/calculator-randament"]);
const CalculatorPfaSrl = lazyWithRetry(() => import("./pages/CalculatorPfaSrl"));
const GhidProprietari = lazyWithRetry(() => import("./pages/GhidProprietari"));
const ProprietariTimisoara = lazyWithRetry(TOP_ROUTE_IMPORTERS["/proprietari-timisoara"]);
const StudiuCazExemplu = lazyWithRetry(() => import("./pages/StudiuCazExemplu"));
const AnalizaROIApartament = lazyWithRetry(() => import("./pages/AnalizaROIApartament"));
const CityOfMaraTimisoara = lazyWithRetry(() => import("./pages/CityOfMaraTimisoara"));
const PiataImobiliara = lazyWithRetry(() => import("./pages/PiataImobiliara"));
const EvaluareGratuita = lazyWithRetry(() => import("./pages/EvaluareGratuita"));
const AnalizaAnunt = lazyWithRetry(() => import("./pages/AnalizaAnunt"));
const AnalizaGratuita = lazyWithRetry(() => import("./pages/AnalizaGratuita"));
const ConditiiProprietari = lazyWithRetry(() => import("./pages/ConditiiProprietari"));
const HartaPreturi = lazyWithRetry(() => import("./pages/HartaPreturi"));
const AlerteOportunitati = lazyWithRetry(() => import("./pages/AlerteOportunitati"));
const Investitori = lazyWithRetry(() => import("./pages/Investitori"));
const ThankYou = lazyWithRetry(() => import("./pages/ThankYou"));
const SemnareContract = lazyWithRetry(() => import("./pages/SemnareContract"));
const StatusLead = lazyWithRetry(() => import("./pages/StatusLead"));
const AnalizaPartajata = lazyWithRetry(() => import("./pages/AnalizaPartajata"));
const ProgramareConfirmata = lazyWithRetry(() => import("./pages/ProgramareConfirmata"));
const ComplexLanding = lazyWithRetry(() => import("./pages/ComplexLanding"));
const NeighborhoodCluster = lazyWithRetry(() => import("./pages/NeighborhoodCluster"));
const SharedComparison = lazyWithRetry(() => import("./pages/SharedComparison"));
const CallDashboard = lazyWithRetry(() => import("./pages/CallDashboard"));
const AdminLeadDashboard = lazyWithRetry(() => import("./pages/AdminLeadDashboard"));
const DbHealth = lazyWithRetry(() => import("./pages/admin/DbHealth"));
const WebVitalsAdmin = lazyWithRetry(() => import("./pages/admin/WebVitals"));
const AndreiDashboard = lazyWithRetry(() => import("./pages/admin/AndreiDashboard"));
const CereriRandament = lazyWithRetry(() => import("./pages/admin/CereriRandament"));
const FastReview = lazyWithRetry(() => import("./pages/admin/FastReview"));
const RouteBoundary = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();
  return <ErrorBoundary resetKey={`${location.pathname}${location.search}`}>{children}</ErrorBoundary>;
};

const ContactPage = lazyWithRetry(TOP_ROUTE_IMPORTERS["/contact"]);
const ColaborareAgenti = lazyWithRetry(() => import("./pages/ColaborareAgenti"));
const IntrebariFrecvente = lazyWithRetry(() => import("./pages/IntrebariFrecvente"));
const Rezervare = lazyWithRetry(() => import("./pages/Rezervare"));
const AdaugaAnunt = lazyWithRetry(() => import("./pages/AdaugaAnunt"));
const ProcesulNostru = lazyWithRetry(() => import("./pages/ProcesulNostru"));
const ServiciiImobiliareTimisoara = lazyWithRetry(() => import("./pages/ServiciiImobiliareTimisoara"));
const Multumim = lazyWithRetry(() => import("./pages/Multumim"));
const SuccesCalcul = lazyWithRetry(() => import("./pages/SuccesCalcul"));

// Client-side redirects for legacy .html URLs (server .htaccess not processed)
const LegacyRedirect = ({ to }: { to: string }) => {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return null;
};

const EvaluationRedirect = () => <RedirectWithQuery to="/evaluare-gratuita" />;

// Scroll to top on route change
const ScrollToTop = () => {
  const location = useLocation();
  const { pathname } = location;
  const navType = useNavigationType();

  useEffect(() => {
    // First-touch campaign / outreach attribution (utm, gclid, ?src=andrei_wa)
    captureCampaignAttribution();
    const isAdminRoute = /^\/admin(\/|$)/.test(location.pathname);
    (window as unknown as Record<string, unknown>)[`ga-disable-${GA_MEASUREMENT_ID}`] = isAdminRoute;
    if (!isAdminRoute && typeof window.gtag === "function") {
      // SPA page_view only — never re-run config (avoids resetting session source)
      window.gtag("event", "page_view", {
        page_path: location.pathname,
        page_location: window.location.href,
        page_title: document.title,
      });
    }
    // Meta Pixel SPA page view (no-op without ads consent / pixel ID)
    void import("@/lib/conversionTracking").then((m) => m.trackMetaPageView()).catch(() => {});
  }, [location.pathname]);


  useEffect(() => {
    // Only scroll to top on PUSH navigation (new page), not on POP (back/forward)
    if (navType === "PUSH") {
      window.scrollTo(0, 0);
    }
  }, [pathname, navType]);
  return null;
};

// Deferred shell — wraps children with lazy providers + widgets.
// Loads ONLY on first user interaction or a long fallback so Lighthouse never
// pulls these chunks into the critical chain.
/** Per-route Suspense: a loading page shows its own skeleton, never a blank app. */
const RouteSuspense = ({ children }: { children: React.ReactNode }) => (
  <Suspense fallback={<RouteLoading />}>{children}</Suspense>
);

const DeferredShell = ({ children }: { children: React.ReactNode }) => {
  useEffect(() => installTopRoutePrefetch(), []);
  const [consentReady, setConsentReady] = useState(false);
  useEffect(() => {
    let triggered = false;
    const trigger = () => {
      if (triggered) return;
      triggered = true;
      deferPastPaint(() => setConsentReady(true));
      events.forEach(e => document.removeEventListener(e, trigger));
    };
    const events = ["click", "touchstart", "keydown"] as const;
    events.forEach(e => document.addEventListener(e, trigger, { once: true, passive: true }));
    // GDPR: the cookie banner must appear without requiring an interaction first.
    const timer = setTimeout(() => setConsentReady(true), 4000);
    return () => {
      clearTimeout(timer);
      events.forEach(e => document.removeEventListener(e, trigger));
    };
  }, []);


  return (
    <>
      {children}
      {consentReady && (
        <Suspense fallback={null}>
          <CookieConsent />
          <GlobalChatAssistant />
          <SmartWhatsApp />
        </Suspense>
      )}
      <Toaster />
      <Sonner />
    </>
  );
};


const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <AnimationPreferenceProvider>
        <LanguageProvider>
          <PhraseTranslator />
          <BrowserRouter>
            <ErrorBoundary>
              <FAQSchemaProvider>
              <TrailingSlashRedirect />
              <CanonicalHreflang />
              <ScrollToTop />
              <DeferredShell>
                <RouteBoundary>
                <Suspense fallback={<RouteLoading />}>
                  <Routes>
                    <Route path="/" element={<Index />} />
                    <Route path="/auth" element={<RouteSuspense><Auth /></RouteSuspense>} />
                    <Route path="/.lovable/oauth/consent" element={<RouteSuspense><OAuthConsent /></RouteSuspense>} />
                    <Route path="/admin" element={<RouteSuspense><Admin /></RouteSuspense>} />
                    <Route path="/admin/:adminTab" element={<RouteSuspense><Admin /></RouteSuspense>} />
                    <Route path="/reset-password" element={<RouteSuspense><ResetPassword /></RouteSuspense>} />
                    <Route path="/favorite" element={<RouteSuspense><Favorites /></RouteSuspense>} />
                    <Route path="/oaspeti" element={<RouteSuspense><Guests /></RouteSuspense>} />
                    {/* Canonical: /cazare (short brand structure). */}
                    <Route path="/cazare" element={<RouteSuspense><PentruOaspeti /></RouteSuspense>} />
                    <Route path="/pentru-oaspeti" element={<RedirectWithQuery to="/cazare" />} />
                    <Route path="/imobiliare" element={<RouteSuspense><Imobiliare /></RouteSuspense>} />
                    <Route path="/anunturi" element={<RouteSuspense><Anunturi /></RouteSuspense>} />
                    <Route path="/anunturi-proprietari" element={<RouteSuspense><AnunturiProprietari /></RouteSuspense>} />
                    <Route path="/apartamente" element={<RedirectWithQuery to="/anunturi" />} />

                    <Route path="/blog" element={<RouteSuspense><Blog /></RouteSuspense>} />
                    <Route path="/blog/categorie/:slug" element={<RouteSuspense><BlogCategory /></RouteSuspense>} />
                    <Route path="/blog/locatie/:location" element={<RouteSuspense><BlogLocation /></RouteSuspense>} />
                    <Route path="/blog/:slug" element={<RouteSuspense><BlogArticlePage /></RouteSuspense>} />
                    <Route path="/proprietate/:slug" element={<RouteSuspense><PropertyDetail /></RouteSuspense>} />
                    {Object.entries(LEGACY_PROPERTY_REDIRECTS).map(([from, to]) => (
                      <Route key={from} path={from} element={<LegacyPropertyRedirect to={to} />} />
                    ))}
                    <Route path="/investitii" element={<RouteSuspense><Investitii /></RouteSuspense>} />
                    {/* Mistyped without the final i (seen 2026-12-16) — redirect instead of 404. */}
                    <Route path="/investiti" element={<RedirectWithQuery to="/investitii" />} />
                    <Route path="/rezerva-direct" element={<RouteSuspense><WhyBookDirect /></RouteSuspense>} />
                    <Route path="/autentificare-proprietar" element={<RouteSuspense><OwnerAuth /></RouteSuspense>} />
                    <Route path="/portal-proprietar" element={<RouteSuspense><OwnerDashboard /></RouteSuspense>} />
                    <Route path="/despre-noi" element={<RouteSuspense><AboutUs /></RouteSuspense>} />
                    <Route path="/intrebari-frecvente" element={<RouteSuspense><IntrebariFrecvente /></RouteSuspense>} />
                    <Route path="/faq" element={<RedirectWithQuery to="/intrebari-frecvente" />} />
                    <Route path="/pentru-proprietari" element={<RouteSuspense><PentruProprietari /></RouteSuspense>} />
                    {/* Short alias people type / share manually — keeps one canonical URL. */}
                    <Route path="/proprietari" element={<RedirectWithQuery to="/pentru-proprietari" />} />

                    <Route path="/profil" element={<RouteSuspense><Profile /></RouteSuspense>} />
                    <Route path="/setari" element={<RouteSuspense><Settings /></RouteSuspense>} />
                    <Route path="/comunitate" element={<RouteSuspense><CommunityArticles /></RouteSuspense>} />
                    <Route path="/comunitate/articol/:id" element={<RouteSuspense><CommunityArticleDetail /></RouteSuspense>} />
                    <Route path="/comunitate/trimite" element={<RouteSuspense><SubmitArticle /></RouteSuspense>} />
                    <Route path="/comunitate/editeaza/:id" element={<RouteSuspense><EditArticle /></RouteSuspense>} />
                    <Route path="/comunitate/profil/:userId" element={<RouteSuspense><PublicProfile /></RouteSuspense>} />
                    <Route path="/recomanda-proprietar" element={<RouteSuspense><ReferralProgram /></RouteSuspense>} />
                    <Route path="/recomanda" element={<RouteSuspense><ReferralProgram /></RouteSuspense>} />
                    <Route path="/s/:slug" element={<RouteSuspense><SocialCampaign /></RouteSuspense>} />
                    <Route path="/aa/:tip/:zona" element={<RouteSuspense><AnalizaShortLink /></RouteSuspense>} />
                    <Route path="/e/:code" element={<RouteSuspense><EstimateShortLink /></RouteSuspense>} />

                    {/* Canonical: /ansambluri-rezidentiale (hub). Detail pages keep /complexe/:slug. */}
                    <Route path="/ansambluri-rezidentiale" element={<RouteSuspense><Complexe /></RouteSuspense>} />
                    <Route path="/complexe" element={<RedirectWithQuery to="/ansambluri-rezidentiale" />} />
                    {Object.entries(REMOVED_ZONE_REDIRECTS).map(([from, to]) => (
                      <Route key={from} path={from} element={<RedirectWithQuery to={to} />} />
                    ))}
                    <Route path="/complex/:slug" element={<ComplexRedirect />} />
                    <Route path="/complexe/city-of-mara" element={<RouteSuspense><CityOfMaraTimisoara /></RouteSuspense>} />
                    <Route path="/complexe/:slug" element={<RouteSuspense><ComplexLanding /></RouteSuspense>} />
                    <Route path="/cartier/:slug" element={<RouteSuspense><NeighborhoodCluster /></RouteSuspense>} />
                    <Route path="/preturi" element={<RouteSuspense><Preturi /></RouteSuspense>} />
                    <Route path="/zona/:zone" element={<RouteSuspense><ZoneLanding /></RouteSuspense>} />
                    {/* Canonical: /hostscan-ai */}
                    <Route path="/hostscan-ai" element={<RouteSuspense><AnalizaProprietate /></RouteSuspense>} />
                    <Route path="/analiza-proprietate" element={<RedirectWithQuery to="/hostscan-ai" />} />
                    <Route path="/guide/:bookingId" element={<RouteSuspense><GuestGuide /></RouteSuspense>} />
                    <Route path="/catalog-investitii" element={<RouteSuspense><CatalogInvestitii /></RouteSuspense>} />
                    {/* Canonical: /cartiere (hub). Zone pages keep /imobiliare-timisoara/:zona. */}
                    <Route path="/cartiere" element={<RouteSuspense><ImobiliareTimisoara /></RouteSuspense>} />
                    <Route path="/imobiliare-timisoara" element={<RedirectWithQuery to="/cartiere" />} />
                    <Route path="/imobiliare-timisoara/:zona" element={<RouteSuspense><NeighborhoodDetail /></RouteSuspense>} />
                    <Route path="/zone-investitii-timisoara" element={<RouteSuspense><ZoneInvestitiiTimisoara /></RouteSuspense>} />
                    <Route path="/ghid-evaluare-apartament-timisoara" element={<RouteSuspense><GhidEvaluareApartament /></RouteSuspense>} />
                    <Route path="/autor/adrian-costi" element={<RouteSuspense><AutorAdrianCosti /></RouteSuspense>} />

                    <Route path="/calculator-randament" element={<RouteSuspense><CalculatorROI /></RouteSuspense>} />
                    <Route path="/calculator-pfa-srl" element={<RouteSuspense><CalculatorPfaSrl /></RouteSuspense>} />
                    <Route path="/ghid-proprietari-timisoara" element={<RouteSuspense><GhidProprietari /></RouteSuspense>} />
                    <Route path="/proprietari-timisoara" element={<RouteSuspense><ProprietariTimisoara /></RouteSuspense>} />
                    <Route path="/studiu-de-caz-exemplu" element={<RouteSuspense><StudiuCazExemplu /></RouteSuspense>} />
                    <Route path="/calculator-roi" element={<RedirectWithQuery to="/calculator-randament" />} />
                    <Route path="/admin/cereri-randament" element={<RouteSuspense><AdminMfaRoute><CereriRandament /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/admin/andrei" element={<RouteSuspense><AdminMfaRoute><AndreiDashboard /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/analiza-roi-apartament" element={<RouteSuspense><AnalizaROIApartament /></RouteSuspense>} />
                    <Route path="/piata-imobiliara-timisoara" element={<RouteSuspense><PiataImobiliara /></RouteSuspense>} />
                    <Route path="/evaluare-gratuita" element={<RouteSuspense><EvaluareGratuita /></RouteSuspense>} />
                    <Route path="/evaluare" element={<EvaluationRedirect />} />
                    <Route path="/analiza-anunt" element={<RouteSuspense><AnalizaAnunt /></RouteSuspense>} />
                    <Route path="/analiza-gratuita" element={<RouteSuspense><AnalizaGratuita /></RouteSuspense>} />
                    <Route path="/conditii-proprietari" element={<RouteSuspense><ConditiiProprietari /></RouteSuspense>} />
                    <Route path="/harta-preturi" element={<RouteSuspense><HartaPreturi /></RouteSuspense>} />
                    <Route path="/alerte-oportunitati" element={<RouteSuspense><AlerteOportunitati /></RouteSuspense>} />
                    <Route path="/investitori" element={<RouteSuspense><Investitori /></RouteSuspense>} />
                    <Route path="/multumire" element={<RouteSuspense><ThankYou /></RouteSuspense>} />
                    <Route path="/contract/:token" element={<RouteSuspense><SemnareContract /></RouteSuspense>} />
                    <Route path="/status-lead" element={<RouteSuspense><StatusLead /></RouteSuspense>} />
                    <Route path="/status-lead/:token" element={<RouteSuspense><StatusLead /></RouteSuspense>} />
                    <Route path="/analiza/:token" element={<RouteSuspense><AnalizaPartajata /></RouteSuspense>} />
                    <Route path="/programare-confirmata" element={<RouteSuspense><ProgramareConfirmata /></RouteSuspense>} />
                    <Route path="/mulțumire" element={<RedirectWithQuery to="/multumire" />} />
                    <Route path="/termeni-si-conditii" element={<RouteSuspense><LegalPage type="terms" /></RouteSuspense>} />
                    <Route path="/politica-confidentialitate" element={<RouteSuspense><LegalPage type="privacy" /></RouteSuspense>} />
                    <Route path="/unsubscribe" element={<RouteSuspense><Unsubscribe /></RouteSuspense>} />
                    <Route path="/scraper-leads" element={<RouteSuspense><AdminMfaRoute><ScraperLeads /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/admin/scraper-preview" element={<RouteSuspense><AdminMfaRoute><ScraperPreview /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/admin/prospect-listings" element={<RouteSuspense><AdminMfaRoute><ProspectListings /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/admin/anunturi-gasite" element={<RouteSuspense><AdminMfaRoute><AnunturiGasite /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/admin/anunt-proprietar/:id" element={<RouteSuspense><AdminMfaRoute><AnuntProprietar /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/admin/call-dashboard" element={<RouteSuspense><AdminMfaRoute><CallDashboard /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/admin/lead-dashboard" element={<RouteSuspense><AdminMfaRoute><AdminLeadDashboard /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/admin/stare-baza" element={<RouteSuspense><AdminMfaRoute><DbHealth /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/admin/viteza-site" element={<RouteSuspense><AdminMfaRoute><WebVitalsAdmin /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/admin/properties/fast-review" element={<RouteSuspense><AdminMfaRoute><FastReview /></AdminMfaRoute></RouteSuspense>} />
                    <Route path="/prospect-listings" element={<RedirectWithQuery to="/admin/prospect-listings" />} />
                    <Route path="/contact" element={<RouteSuspense><ContactPage /></RouteSuspense>} />
                    <Route path="/colaborare-agenti" element={<RouteSuspense><ColaborareAgenti /></RouteSuspense>} />
                    <Route path="/rezervare" element={<RouteSuspense><Rezervare /></RouteSuspense>} />
                    <Route path="/adauga-anunt" element={<RouteSuspense><AdaugaAnunt /></RouteSuspense>} />
                    <Route path="/procesul-nostru" element={<RouteSuspense><ProcesulNostru /></RouteSuspense>} />
                    {/* Canonical: /servicii-imobiliare */}
                    <Route path="/servicii-imobiliare" element={<RouteSuspense><ServiciiImobiliareTimisoara /></RouteSuspense>} />
                    <Route path="/servicii-imobiliare-timisoara" element={<RedirectWithQuery to="/servicii-imobiliare" />} />
                    <Route path="/multumim" element={<RouteSuspense><Multumim /></RouteSuspense>} />
                    <Route path="/succes-calcul" element={<RouteSuspense><SuccesCalcul /></RouteSuspense>} />
                    <Route path="/comparatie/:shareCode" element={<RouteSuspense><SharedComparison /></RouteSuspense>} />
                    <Route path="/contact-locatie" element={<RedirectWithQuery to="/contact" />} />
                    {/* Legacy / mistyped URLs shared manually — avoid 404 dead ends. */}
                    <Route path="/favorites" element={<RedirectWithQuery to="/favorite" />} />
                    <Route path="/guests" element={<RedirectWithQuery to="/cazare" />} />

                    <Route path="/proprietati" element={<RedirectWithQuery to="/imobiliare" />} />
                    <Route path="/legal/politica-de-confidentialitate" element={<RedirectWithQuery to="/politica-confidentialitate" />} />
                    <Route path="/legal/termeni-si-conditii" element={<RedirectWithQuery to="/termeni-si-conditii" />} />
                    <Route path="/index.html" element={<RedirectWithQuery to="/" />} />
                    <Route path="/index" element={<RedirectWithQuery to="/" />} />
                    <Route path="/index-en.html" element={<RedirectWithQuery to="/" />} />
                    <Route path="/index_EN.html" element={<RedirectWithQuery to="/" />} />
                    <Route path="/imobiliare-realtrust-en.html" element={<RedirectWithQuery to="/" />} />
                    <Route path="/imobiliare-realtrust.html" element={<RedirectWithQuery to="/" />} />
                    <Route path="/real-estate-en.html" element={<RedirectWithQuery to="/imobiliare" />} />
                    <Route path="/real-estate.html" element={<RedirectWithQuery to="/imobiliare" />} />
                    <Route path="/sitemap.xml" element={<LegacyRedirect to={`https://mvzssjyzbwccioqvhjpo.supabase.co/functions/v1/generate-sitemap`} />} />
                    <Route path="*" element={<RouteSuspense><NotFound /></RouteSuspense>} />
                  </Routes>
                </Suspense>
                </RouteBoundary>
              </DeferredShell>
              </FAQSchemaProvider>
            </ErrorBoundary>
          </BrowserRouter>
        </LanguageProvider>
      </AnimationPreferenceProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
