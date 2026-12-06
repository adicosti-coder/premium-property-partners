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
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";

const CookieConsent = lazy(() => import("@/components/CookieConsent"));
const GlobalChatAssistant = lazy(() => import("@/components/GlobalChatAssistant"));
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
const PentruOaspeti = lazyWithRetry(() => import("./pages/PentruOaspeti"));
const Guests = lazyWithRetry(() => import("./pages/Guests"));
const Imobiliare = lazyWithRetry(() => import("./pages/Imobiliare"));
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
const PentruProprietari = lazyWithRetry(() => import("./pages/PentruProprietari"));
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
const CalculatorROI = lazyWithRetry(() => import("./pages/CalculatorROI"));
const ProprietariTimisoara = lazyWithRetry(() => import("./pages/ProprietariTimisoara"));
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

const ContactPage = lazyWithRetry(() => import("./pages/ContactPage"));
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
const DeferredShell = ({ children }: { children: React.ReactNode }) => {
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
                    <Route path="/auth" element={<Auth />} />
                    <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
                    <Route path="/admin" element={<Admin />} />
                    <Route path="/admin/:adminTab" element={<Admin />} />
                    <Route path="/reset-password" element={<ResetPassword />} />
                    <Route path="/favorite" element={<Favorites />} />
                    <Route path="/oaspeti" element={<Guests />} />
                    {/* Canonical: /cazare (short brand structure). */}
                    <Route path="/cazare" element={<PentruOaspeti />} />
                    <Route path="/pentru-oaspeti" element={<RedirectWithQuery to="/cazare" />} />
                    <Route path="/imobiliare" element={<Imobiliare />} />
                    <Route path="/anunturi" element={<Anunturi />} />
                    <Route path="/anunturi-proprietari" element={<AnunturiProprietari />} />
                    <Route path="/apartamente" element={<RedirectWithQuery to="/anunturi" />} />

                    <Route path="/blog" element={<Blog />} />
                    <Route path="/blog/categorie/:slug" element={<BlogCategory />} />
                    <Route path="/blog/locatie/:location" element={<BlogLocation />} />
                    <Route path="/blog/:slug" element={<BlogArticlePage />} />
                    <Route path="/proprietate/:slug" element={<PropertyDetail />} />
                    {Object.entries(LEGACY_PROPERTY_REDIRECTS).map(([from, to]) => (
                      <Route key={from} path={from} element={<LegacyPropertyRedirect to={to} />} />
                    ))}
                    <Route path="/investitii" element={<Investitii />} />
                    <Route path="/rezerva-direct" element={<WhyBookDirect />} />
                    <Route path="/autentificare-proprietar" element={<OwnerAuth />} />
                    <Route path="/portal-proprietar" element={<OwnerDashboard />} />
                    <Route path="/despre-noi" element={<AboutUs />} />
                    <Route path="/intrebari-frecvente" element={<IntrebariFrecvente />} />
                    <Route path="/faq" element={<RedirectWithQuery to="/intrebari-frecvente" />} />
                    <Route path="/pentru-proprietari" element={<PentruProprietari />} />
                    {/* Short alias people type / share manually — keeps one canonical URL. */}
                    <Route path="/proprietari" element={<RedirectWithQuery to="/pentru-proprietari" />} />

                    <Route path="/profil" element={<Profile />} />
                    <Route path="/setari" element={<Settings />} />
                    <Route path="/comunitate" element={<CommunityArticles />} />
                    <Route path="/comunitate/articol/:id" element={<CommunityArticleDetail />} />
                    <Route path="/comunitate/trimite" element={<SubmitArticle />} />
                    <Route path="/comunitate/editeaza/:id" element={<EditArticle />} />
                    <Route path="/comunitate/profil/:userId" element={<PublicProfile />} />
                    <Route path="/recomanda-proprietar" element={<ReferralProgram />} />
                    <Route path="/recomanda" element={<ReferralProgram />} />
                    <Route path="/s/:slug" element={<SocialCampaign />} />
                    <Route path="/aa/:tip/:zona" element={<AnalizaShortLink />} />
                    <Route path="/e/:code" element={<EstimateShortLink />} />

                    {/* Canonical: /ansambluri-rezidentiale (hub). Detail pages keep /complexe/:slug. */}
                    <Route path="/ansambluri-rezidentiale" element={<Complexe />} />
                    <Route path="/complexe" element={<RedirectWithQuery to="/ansambluri-rezidentiale" />} />
                    {Object.entries(REMOVED_ZONE_REDIRECTS).map(([from, to]) => (
                      <Route key={from} path={from} element={<RedirectWithQuery to={to} />} />
                    ))}
                    <Route path="/complex/:slug" element={<ComplexRedirect />} />
                    <Route path="/complexe/city-of-mara" element={<CityOfMaraTimisoara />} />
                    <Route path="/complexe/:slug" element={<ComplexLanding />} />
                    <Route path="/cartier/:slug" element={<NeighborhoodCluster />} />
                    <Route path="/preturi" element={<Preturi />} />
                    <Route path="/zona/:zone" element={<ZoneLanding />} />
                    {/* Canonical: /hostscan-ai */}
                    <Route path="/hostscan-ai" element={<AnalizaProprietate />} />
                    <Route path="/analiza-proprietate" element={<RedirectWithQuery to="/hostscan-ai" />} />
                    <Route path="/guide/:bookingId" element={<GuestGuide />} />
                    <Route path="/catalog-investitii" element={<CatalogInvestitii />} />
                    {/* Canonical: /cartiere (hub). Zone pages keep /imobiliare-timisoara/:zona. */}
                    <Route path="/cartiere" element={<ImobiliareTimisoara />} />
                    <Route path="/imobiliare-timisoara" element={<RedirectWithQuery to="/cartiere" />} />
                    <Route path="/imobiliare-timisoara/:zona" element={<NeighborhoodDetail />} />
                    <Route path="/zone-investitii-timisoara" element={<ZoneInvestitiiTimisoara />} />
                    <Route path="/ghid-evaluare-apartament-timisoara" element={<GhidEvaluareApartament />} />
                    <Route path="/autor/adrian-costi" element={<AutorAdrianCosti />} />

                    <Route path="/calculator-randament" element={<CalculatorROI />} />
                    <Route path="/proprietari-timisoara" element={<ProprietariTimisoara />} />
                    <Route path="/calculator-roi" element={<RedirectWithQuery to="/calculator-randament" />} />
                    <Route path="/admin/cereri-randament" element={<CereriRandament />} />
                    <Route path="/admin/andrei" element={<AndreiDashboard />} />
                    <Route path="/analiza-roi-apartament" element={<AnalizaROIApartament />} />
                    <Route path="/piata-imobiliara-timisoara" element={<PiataImobiliara />} />
                    <Route path="/evaluare-gratuita" element={<EvaluareGratuita />} />
                    <Route path="/evaluare" element={<EvaluationRedirect />} />
                    <Route path="/analiza-anunt" element={<AnalizaAnunt />} />
                    <Route path="/analiza-gratuita" element={<AnalizaGratuita />} />
                    <Route path="/conditii-proprietari" element={<ConditiiProprietari />} />
                    <Route path="/harta-preturi" element={<HartaPreturi />} />
                    <Route path="/alerte-oportunitati" element={<AlerteOportunitati />} />
                    <Route path="/investitori" element={<Investitori />} />
                    <Route path="/multumire" element={<ThankYou />} />
                    <Route path="/contract/:token" element={<SemnareContract />} />
                    <Route path="/status-lead" element={<StatusLead />} />
                    <Route path="/status-lead/:token" element={<StatusLead />} />
                    <Route path="/analiza/:token" element={<AnalizaPartajata />} />
                    <Route path="/programare-confirmata" element={<ProgramareConfirmata />} />
                    <Route path="/mulțumire" element={<RedirectWithQuery to="/multumire" />} />
                    <Route path="/termeni-si-conditii" element={<LegalPage type="terms" />} />
                    <Route path="/politica-confidentialitate" element={<LegalPage type="privacy" />} />
                    <Route path="/unsubscribe" element={<Unsubscribe />} />
                    <Route path="/scraper-leads" element={<ScraperLeads />} />
                    <Route path="/admin/scraper-preview" element={<ScraperPreview />} />
                    <Route path="/admin/prospect-listings" element={<ProspectListings />} />
                    <Route path="/admin/anunturi-gasite" element={<AnunturiGasite />} />
                    <Route path="/admin/anunt-proprietar/:id" element={<AnuntProprietar />} />
                    <Route path="/admin/call-dashboard" element={<CallDashboard />} />
                    <Route path="/admin/lead-dashboard" element={<AdminLeadDashboard />} />
                    <Route path="/admin/stare-baza" element={<DbHealth />} />
                    <Route path="/admin/viteza-site" element={<WebVitalsAdmin />} />
                    <Route path="/admin/properties/fast-review" element={<FastReview />} />
                    <Route path="/prospect-listings" element={<RedirectWithQuery to="/admin/prospect-listings" />} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/colaborare-agenti" element={<ColaborareAgenti />} />
                    <Route path="/rezervare" element={<Rezervare />} />
                    <Route path="/adauga-anunt" element={<AdaugaAnunt />} />
                    <Route path="/procesul-nostru" element={<ProcesulNostru />} />
                    {/* Canonical: /servicii-imobiliare */}
                    <Route path="/servicii-imobiliare" element={<ServiciiImobiliareTimisoara />} />
                    <Route path="/servicii-imobiliare-timisoara" element={<RedirectWithQuery to="/servicii-imobiliare" />} />
                    <Route path="/multumim" element={<Multumim />} />
                    <Route path="/succes-calcul" element={<SuccesCalcul />} />
                    <Route path="/comparatie/:shareCode" element={<SharedComparison />} />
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
                    <Route path="*" element={<NotFound />} />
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
