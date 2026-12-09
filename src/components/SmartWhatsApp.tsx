import { useState, useEffect, useRef } from "react";
import { contactHoursLabel, isContactOpen } from "@/lib/businessFacts";
import { MessageCircle, X, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCtaAnalytics } from "@/hooks/useCtaAnalytics";
import { useLanguage } from "@/i18n/LanguageContext";
import { useLocation } from "react-router-dom";
import { useAnyBottomBarPresent, useAndreiChatOpen } from "@/lib/bottomBarPresence";
import { COOKIE_BANNER_STATE_EVENT, isCookieBannerVisible } from "@/lib/cookieConsentEvents";

const HIDDEN_PREFIXES = ["/admin", "/auth", "/proprietar", "/owner", "/semnare-contract"];

/** The only public WhatsApp number for the floating button (+40 799 069 256). */
export const SMART_WHATSAPP_NUMBER = "40799069256";

const SmartWhatsApp = () => {
  const { trackWhatsApp } = useCtaAnalytics();
  const { language } = useLanguage();
  const en = language === "en";
  const { pathname } = useLocation();
  const hidden = HIDDEN_PREFIXES.some((p) => pathname.startsWith(p));
  const [isVisible, setIsVisible] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Bottom bars already include WhatsApp: never show both.
  const bottomBarPresent = useAnyBottomBarPresent();
  const chatOpen = useAndreiChatOpen();
  const [cookieBanner, setCookieBanner] = useState(isCookieBannerVisible());

  useEffect(() => {
    const on = (e: Event) => setCookieBanner(Boolean((e as CustomEvent<{ visible?: boolean }>).detail?.visible));
    window.addEventListener(COOKIE_BANNER_STATE_EVENT, on);
    return () => window.removeEventListener(COOKIE_BANNER_STATE_EVENT, on);
  }, []);

  useEffect(() => {
    const handleScroll = () => setIsVisible(window.scrollY > 300);
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Close on outside click
  useEffect(() => {
    if (!isExpanded) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setIsExpanded(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isExpanded]);

  // Contact hours come from businessFacts (currently non-stop).
  const isOfficeHours = () => isContactOpen();

  const openWa = (message: string) => {
    trackWhatsApp();
    window.open(
      `https://wa.me/${SMART_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer"
    );
    setIsExpanded(false);
  };

  if (hidden || bottomBarPresent || cookieBanner || chatOpen) return null;

  return (
    <div
      ref={ref}
      className={cn(
        "fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-4 md:left-auto md:bottom-6 md:right-4 z-40 transition-all duration-500 ease-out",
        isVisible
          ? "opacity-100 translate-y-0 scale-100"
          : "opacity-0 translate-y-8 scale-75 pointer-events-none"
      )}
    >
      {/* Expanded card */}
      {isExpanded && (
        <div className="absolute bottom-16 left-0 md:left-auto md:right-0 w-72 max-w-[calc(100vw-2rem)] bg-card border border-border rounded-2xl shadow-2xl p-4 space-y-3 animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground text-sm">
              {en ? "Message us on WhatsApp" : "Contactați-ne pe WhatsApp"}
            </span>
            <button
              onClick={() => setIsExpanded(false)}
              aria-label={en ? "Close" : "Închide"}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={() =>
              openWa(
                en
                  ? "Hello, I'm interested in having my apartment managed by RealTrust."
                  : "Bună ziua, sunt interesat de administrarea apartamentului meu prin RealTrust."
              )
            }
            className="w-full text-left p-3 rounded-xl bg-muted/50 hover:bg-muted transition-colors text-sm text-foreground"
          >
            {en ? "🏠 I want to rent out my apartment" : "🏠 Vreau să îmi închiriez apartamentul"}
          </button>

          <button
            onClick={() =>
              openWa(
                en
                  ? "Hello, I'm looking for a property in Timișoara and would like more details."
                  : "Bună ziua, caut o proprietate în Timișoara și aș vrea mai multe detalii."
              )
            }
            className="w-full text-left p-3 rounded-xl bg-muted/50 hover:bg-muted transition-colors text-sm text-foreground"
          >
            {en ? "🔑 I'm looking for a property to buy/rent" : "🔑 Caut o proprietate de cumpărat/închiriat"}
          </button>

          <div className="flex items-center gap-1.5 text-xs text-muted-foreground pt-1 border-t border-border">
            <Clock className="w-3.5 h-3.5" />
            <span>
              {contactHoursLabel(en ? "en" : "ro")}
              {!isOfficeHours() && (
                <span className="block text-xs italic mt-0.5">
                  {en ? "We reply within a few hours" : "Răspundem în câteva ore"}
                </span>
              )}
            </span>
          </div>
        </div>
      )}

      {/* FAB button */}
      <button
        onClick={() => setIsExpanded((p) => !p)}
        className={cn(
          "w-14 h-14 rounded-full bg-whatsapp text-whatsapp-foreground shadow-lg hover:shadow-xl hover:scale-110 flex items-center justify-center transition-all duration-200",
          isExpanded && "rotate-90"
        )}
        aria-label="WhatsApp +40 799 069 256"
      >
        {isExpanded ? (
          <X className="w-7 h-7" />
        ) : (
          <MessageCircle className="w-7 h-7" />
        )}
      </button>
    </div>
  );
};

export default SmartWhatsApp;
