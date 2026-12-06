import { useState, useEffect, useCallback, forwardRef } from "react";
import { Button } from "@/components/ui/button";
import { Link, useLocation } from "react-router-dom";
import { Shield, SlidersHorizontal } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { initMetaPixel, revokeMetaPixel } from "@/lib/conversionTracking";
import {
  COOKIE_BANNER_STATE_EVENT,
  OPEN_COOKIE_PREFERENCES_EVENT,
  setCookieBannerVisible,
} from "@/lib/cookieConsentEvents";

const COOKIE_CONSENT_KEY = "cookie_consent_v2";
/** GDPR best practice: consent must be re-asked at least once a year. */
const CONSENT_TTL_MS = 365 * 24 * 60 * 60 * 1000;

/** Stored shape: {"choice":"all","ts":1690000000000}; bare strings from older builds still parse. */
const readStoredConsent = (): ConsentChoice | null => {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    if (raw.startsWith("{")) {
      const parsed = JSON.parse(raw) as { choice?: string; ts?: number };
      if (!parsed.choice) return null;
      if (typeof parsed.ts === "number" && Date.now() - parsed.ts > CONSENT_TTL_MS) return null;
      return parsed.choice as ConsentChoice;
    }
    const value = raw.startsWith('"') ? (JSON.parse(raw) as string) : raw;
    return value === "all" || value === "analytics_only" || value === "declined" ? value : null;
  } catch {
    return null;
  }
};

// Event contract lives in @/lib/cookieConsentEvents; re-exported for back-compat.
export { OPEN_COOKIE_PREFERENCES_EVENT, COOKIE_BANNER_STATE_EVENT };

type ConsentChoice = "all" | "analytics_only" | "declined";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: Record<string, unknown>[];
  }
}

const updateConsent = (choice: ConsentChoice) => {
  const adsGranted = choice === "all";
  const analyticsGranted = choice === "all" || choice === "analytics_only";

  // Consent Mode v2 — the default state (denied) is set in index.html before any tag loads.
  if (window.gtag) {
    window.gtag("consent", "update", {
      analytics_storage: analyticsGranted ? "granted" : "denied",
      ad_storage: adsGranted ? "granted" : "denied",
      ad_user_data: adsGranted ? "granted" : "denied",
      ad_personalization: adsGranted ? "granted" : "denied",
    });
    window.gtag("set", "ads_data_redaction", !adsGranted);
  }

  // Meta Pixel is an advertising vendor → only loads after full consent.
  if (adsGranted) initMetaPixel();
  else revokeMetaPixel();
};

/** Banner copy per language; Romanian is the default. */
export const COOKIE_BANNER_TEXT = {
  ro: {
    title: "Îți respectăm datele personale",
    desc: "Folosim cookie-uri esențiale pentru funcționarea site-ului și, doar cu acordul tău, cookie-uri de analiză și publicitate. Poți accepta tot, păstra doar strictul necesar sau alege în detaliu. Îți poți schimba oricând opțiunea.",
    compactDesc: "Cu acordul tău, folosim cookie-uri pentru analiză și publicitate. Ne ajută să îmbunătățim site-ul și campaniile.",
    privacy: "Politica de confidențialitate",
    essentialTitle: "Cookie-uri esențiale",
    essentialDesc: "Necesare pentru navigare, securitate și formulare.",
    alwaysOn: "Mereu active",
    analyticsTitle: "Analiză trafic (GA4)",
    analyticsDesc: "Statistici anonime despre paginile vizitate.",
    adsTitle: "Publicitate (Meta Pixel, Google Ads)",
    adsDesc: "Măsurarea campaniilor și remarketing.",
    back: "Înapoi",
    save: "Salvează preferințele",
    openPrefsAria: "Deschide preferințele pentru cookie-uri",
    prefs: "Preferințe",
    essentialOnly: "Doar esențiale",
    acceptAll: "Accept toate",
  },
  en: {
    title: "We respect your personal data",
    desc: "We use essential cookies for the site to function and, only with your consent, analytics and advertising cookies. You can accept all, keep only strictly necessary ones, or customize in detail. You can change your choice at any time.",
    compactDesc: "With your consent, we use cookies for analytics and advertising. This helps us improve the site and our campaigns.",
    privacy: "Privacy policy",
    essentialTitle: "Essential cookies",
    essentialDesc: "Required for navigation, security and forms.",
    alwaysOn: "Always on",
    analyticsTitle: "Traffic analytics (GA4)",
    analyticsDesc: "Anonymous statistics about the pages visited.",
    adsTitle: "Advertising (Meta Pixel, Google Ads)",
    adsDesc: "Campaign measurement and remarketing.",
    back: "Back",
    save: "Save preferences",
    openPrefsAria: "Open cookie preferences",
    prefs: "Preferences",
    essentialOnly: "Essentials only",
    acceptAll: "Accept all",
  },
} as const;

const CookieConsent = forwardRef<HTMLDivElement>((_props, _ref) => {
  const { language } = useLanguage();
  const { pathname } = useLocation();
  const compact = pathname === "/calculator-randament" || pathname === "/proprietari-timisoara";
  const tx = language === "en" ? COOKIE_BANNER_TEXT.en : COOKIE_BANNER_TEXT.ro;
  const [visible, setVisible] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const [adsEnabled, setAdsEnabled] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const stored = readStoredConsent();
      if (stored) {
        updateConsent(stored);
        setAnalyticsEnabled(stored === "all" || stored === "analytics_only");
        setAdsEnabled(stored === "all");
      } else {
        timer = setTimeout(() => setVisible(true), 1200);
      }
    } catch {
      // localStorage unavailable → keep everything denied and show the banner.
      timer = setTimeout(() => setVisible(true), 1200);
    }
    return () => { if (timer) clearTimeout(timer); };
  }, []);

  // Allow revisiting the choice at any time (GDPR: consent must be withdrawable).
  useEffect(() => {
    const reopen = () => { setShowSettings(true); setVisible(true); };
    window.addEventListener(OPEN_COOKIE_PREFERENCES_EVENT, reopen);
    return () => window.removeEventListener(OPEN_COOKIE_PREFERENCES_EVENT, reopen);
  }, []);

  // Let bottom-anchored UI know whether this banner currently occupies the bottom.
  useEffect(() => {
    setCookieBannerVisible(visible);
  }, [visible]);

  const save = useCallback((choice: ConsentChoice) => {
    try {
      localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify({ choice, ts: Date.now() }));
    } catch { /* ignore */ }
    updateConsent(choice);
    setVisible(false);
    setShowSettings(false);
  }, []);

  const handleSaveSettings = () => {
    if (analyticsEnabled && adsEnabled) save("all");
    else if (analyticsEnabled || adsEnabled) save(adsEnabled ? "all" : "analytics_only");
    else save("declined");
  };

  if (!visible) return null;

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-[9999] p-3 sm:p-4 animate-in slide-in-from-bottom duration-500"
      role="dialog"
      aria-labelledby="cookie-consent-title"
      aria-describedby="cookie-consent-desc"
      aria-modal="false"
    >
      <div className="max-w-lg mx-auto sm:mx-0 sm:ml-4 bg-card border border-border rounded-2xl shadow-2xl max-h-[80dvh] overflow-y-auto">
        <div className={compact ? "px-3 pt-3 pb-1 sm:px-5 sm:pt-5 sm:pb-3 flex items-start gap-3" : "px-5 pt-5 pb-3 flex items-start gap-3"}>
          <div className={`${compact ? "hidden sm:flex" : "flex"} w-9 h-9 rounded-xl bg-primary/10 items-center justify-center shrink-0 mt-0.5`}>
            <Shield className="w-5 h-5 text-primary" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 id="cookie-consent-title" className="text-sm font-semibold text-foreground leading-tight">
              {tx.title}
            </h2>
            <p id="cookie-consent-desc" className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
              {compact && !showSettings ? tx.compactDesc : tx.desc}{" "}
              <Link to="/politica-confidentialitate" className="underline underline-offset-2 hover:text-foreground">
                {tx.privacy}
              </Link>
            </p>
          </div>
        </div>

        {showSettings && (
          <div className="px-5 pb-2 space-y-2.5 animate-in fade-in duration-200">
            <div className="border border-border rounded-lg p-3 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-foreground font-medium">
                  {tx.essentialTitle}
                  <span className="block text-[11px] font-normal text-muted-foreground">
                    {tx.essentialDesc}
                  </span>
                </span>
                <span className="text-[10px] text-muted-foreground bg-muted px-2 py-0.5 rounded shrink-0">
                  {tx.alwaysOn}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-foreground" id="cookie-analytics-label">
                  {tx.analyticsTitle}
                  <span className="block text-[11px] text-muted-foreground">
                    {tx.analyticsDesc}
                  </span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={analyticsEnabled}
                  aria-labelledby="cookie-analytics-label"
                  onClick={() => setAnalyticsEnabled((v) => !v)}
                  className={`relative w-9 h-5 shrink-0 rounded-full transition-colors ${analyticsEnabled ? "bg-primary" : "bg-muted-foreground/30"}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-background shadow transition-transform ${analyticsEnabled ? "translate-x-4" : ""}`} />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-foreground" id="cookie-ads-label">
                  {tx.adsTitle}
                  <span className="block text-[11px] text-muted-foreground">
                    {tx.adsDesc}
                  </span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={adsEnabled}
                  aria-labelledby="cookie-ads-label"
                  onClick={() => setAdsEnabled((v) => !v)}
                  className={`relative w-9 h-5 shrink-0 rounded-full transition-colors ${adsEnabled ? "bg-primary" : "bg-muted-foreground/30"}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-background shadow transition-transform ${adsEnabled ? "translate-x-4" : ""}`} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Equal prominence for accept / reject — required by GDPR guidance. */}
        <div className={compact ? `px-3 pb-3 pt-2 grid ${showSettings ? "grid-cols-2" : "grid-cols-[1fr_1fr_auto]"} gap-2 sm:px-5 sm:pb-4 sm:flex sm:items-center` : "px-5 pb-4 pt-2 flex flex-col-reverse sm:flex-row sm:items-center gap-2"}>
          {showSettings ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowSettings(false)}
                className={compact ? "text-xs min-h-12 sm:mr-auto" : "text-xs h-9 sm:mr-auto"}
              >
                {tx.back}
              </Button>
              <Button size="sm" onClick={handleSaveSettings} className={compact ? "text-xs min-h-12 px-4 whitespace-normal" : "text-xs h-9 px-4"}>
                {tx.save}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowSettings(true)}
                className={compact ? "text-xs min-h-12 min-w-12 px-3 gap-1.5 col-start-3 row-start-1 sm:mr-auto" : "text-xs h-9 px-3 gap-1.5 sm:mr-auto"}
                aria-label={tx.openPrefsAria}
                title={tx.prefs}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span className={compact ? "hidden sm:inline" : undefined}>{tx.prefs}</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => save("declined")}
                className={compact ? "text-xs min-h-12 px-2 col-start-1 row-start-1" : "text-xs h-9 px-4"}
              >
                {tx.essentialOnly}
              </Button>
              <Button variant={compact ? "outline" : "default"} size="sm" onClick={() => save("all")} className={compact ? "text-xs min-h-12 px-2 col-start-2 row-start-1" : "text-xs h-9 px-4"}>
                {tx.acceptAll}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
});
CookieConsent.displayName = "CookieConsent";

export default CookieConsent;
