import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  BusFront,
  Check,
  CheckCircle2,
  Clock3,
  Loader2,
  Mail,
  Map,
  Route,
  UtensilsCrossed,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Turnstile } from "@marsidev/react-turnstile";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/lib/supabaseClient";
import { getGuestGuidePath, guestGuideEmailSchema } from "@/lib/guestGuide";
import { toast } from "sonner";
import { getSessionStorage, setSessionStorage, isBrowser } from "@/utils/browserStorage";
import { trackConversion } from "@/lib/conversionTracking";
import guideImage from "@/assets/blog/ghid-turistic-timisoara.jpg";

const copy = {
  ro: {
    floatingLabel: "Ghid Turistic Gratuit",
    floatingShort: "Ghid gratuit",
    badge: "Ghid local · gratuit",
    imageAlt: "Piața Unirii din Timișoara, cu Domul Romano-Catolic și clădiri baroce",
    imageCaption: "Timișoara, descoperită pe îndelete",
    modalTitle: "Ghid Turistic Timișoara",
    modalSubtitle: "Un plan clar pentru city break, cu locuri alese de gazde locale și informații practice verificate.",
    updated: "Actualizat pentru 2026",
    reading: "Ghid complet RO & EN",
    highlights: [
      { title: "Trasee de 2–4 zile", description: "Piețe, muzee și Bega, într-o ordine ușor de urmat." },
      { title: "Restaurante & cafenele", description: "Recomandări locale și acces la harta interactivă." },
      { title: "Transport & sfaturi practice", description: "Aeroport, transport public și informații utile." },
    ],
    emailLabel: "Email pentru ghid",
    emailPlaceholder: "nume@exemplu.ro",
    cta: "Trimite-mi ghidul gratuit",
    loading: "Se pregătește ghidul...",
    privacyPrefix: "Folosim adresa pentru ghid și recomandări RealTrust. Citește",
    privacyLink: "Politica de confidențialitate",
    successTitle: "Ghidul este pregătit!",
    successMessage: "L-am trimis și pe email. Îl deschidem acum pentru tine.",
    successEmailError: "Ghidul se deschide acum. Emailul nu a putut fi trimis, dar poți citi integral varianta online.",
    openNow: "Deschide ghidul acum",
    alreadySubscribed: "Adresa era deja înregistrată. Ți-am retrimis ghidul.",
    invalidEmail: "Introdu o adresă de email validă.",
    error: "Nu am putut trimite cererea. Verifică conexiunea și încearcă din nou.",
    securityWait: "Așteaptă finalizarea verificării de securitate.",
    securityError: "Verificarea de securitate nu a reușit. Reîncearcă.",
    close: "Închide ghidul turistic",
  },
  en: {
    floatingLabel: "Free Timișoara Travel Guide",
    floatingShort: "Free guide",
    badge: "Local guide · free",
    imageAlt: "Union Square in Timișoara, with the Roman Catholic Cathedral and baroque buildings",
    imageCaption: "Timișoara, at your own pace",
    modalTitle: "Timișoara Travel Guide",
    modalSubtitle: "A clear city-break plan, with places chosen by local hosts and verified practical information.",
    updated: "Updated for 2026",
    reading: "Full guide in RO & EN",
    highlights: [
      { title: "2–4 day itineraries", description: "Squares, museums and the Bega, in an easy-to-follow order." },
      { title: "Restaurants & cafés", description: "Local recommendations and access to the interactive map." },
      { title: "Transport & practical tips", description: "Airport, public transport and useful information." },
    ],
    emailLabel: "Email for your guide",
    emailPlaceholder: "name@example.com",
    cta: "Send me the free guide",
    loading: "Preparing your guide...",
    privacyPrefix: "We use your address for the guide and RealTrust recommendations. Read our",
    privacyLink: "Privacy Policy",
    successTitle: "Your guide is ready!",
    successMessage: "We have also emailed it to you. Opening your guide now.",
    successEmailError: "Your guide is opening now. The email could not be sent, but you can read the full guide online.",
    openNow: "Open the guide now",
    alreadySubscribed: "This address was already registered. We have sent the guide again.",
    invalidEmail: "Please enter a valid email address.",
    error: "We could not submit your request. Check your connection and try again.",
    securityWait: "Please wait for the security check to finish.",
    securityError: "The security check failed. Please try again.",
    close: "Close travel guide",
  },
};

const highlightIcons = [Route, UtensilsCrossed, BusFront];

const GuestGuideLeadMagnet = () => {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [emailDeliveryFailed, setEmailDeliveryFailed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [alreadyAccessed, setAlreadyAccessed] = useState(false);
  const redirectTimer = useRef<number | null>(null);

  const text = copy[language as keyof typeof copy] || copy.ro;

  useEffect(() => {
    if (isBrowser() && getSessionStorage("guestGuideAccessed")) {
      setAlreadyAccessed(true);
    }
  }, []);

  useEffect(() => () => {
    if (redirectTimer.current !== null) window.clearTimeout(redirectTimer.current);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    supabase.functions.invoke("get-turnstile-site-key").then(({ data }) => {
      if (active && data?.siteKey) setTurnstileSiteKey(data.siteKey);
    });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const clearRedirect = () => {
    if (redirectTimer.current !== null) {
      window.clearTimeout(redirectTimer.current);
      redirectTimer.current = null;
    }
  };

  const openGuide = () => {
    clearRedirect();
    setAlreadyAccessed(true);
    navigate(getGuestGuidePath(language));
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      clearRedirect();
      if (isSuccess) {
        setAlreadyAccessed(true);
        return;
      }
      setFormError(null);
    }
    setIsOpen(open);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const result = guestGuideEmailSchema.safeParse(email);
    if (!result.success) {
      setFormError(text.invalidEmail);
      return;
    }
    if (turnstileSiteKey && !turnstileToken) {
      setFormError(text.securityWait);
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("subscribe-newsletter", {
        body: {
          email: result.data,
          captchaToken: turnstileToken,
          captchaType: "turnstile",
          formType: "guest_guide_lead_magnet",
        },
      });
      if (error) throw error;

      trackConversion({
        event: "lead_magnet_pdf",
        source: "guest_guide_tourist",
      });

      const { error: emailError } = await supabase.functions.invoke("send-guest-guide-email", {
        body: { email: result.data, language },
      });
      setEmailDeliveryFailed(Boolean(emailError));

      setSessionStorage("guestGuideAccessed", "true");
      setIsSuccess(true);
      if (data?.duplicate) toast.info(text.alreadySubscribed);
      else if (!emailError) toast.success(text.successTitle);

      redirectTimer.current = window.setTimeout(openGuide, 2200);
    } catch (error) {
      console.error("Guide lead magnet error:", error);
      setFormError(text.error);
      toast.error(text.error);
    } finally {
      setIsLoading(false);
      setTurnstileToken(null);
    }
  };

  if (alreadyAccessed) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-28 right-4 z-40 flex min-h-12 items-center gap-2 rounded-full border border-gold/40 bg-navy px-4 py-3 text-on-hero shadow-elegant transition-colors hover:bg-navy-light focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        aria-label={text.floatingLabel}
        aria-haspopup="dialog"
      >
        <Map className="h-5 w-5 text-gold-on-hero" aria-hidden="true" />
        <span className="text-sm font-semibold">{text.floatingShort}</span>
        <span className="rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gold-foreground">
          {language === "ro" ? "Gratuit" : "Free"}
        </span>
      </button>

      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        <DialogContent
          closeLabel={text.close}
          closeButtonClassName="right-3 top-3 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-navy/70 text-on-hero opacity-100 hover:bg-navy"
          overlayClassName="bg-navy/80"
          className="grid max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-4xl gap-0 overflow-y-auto rounded-3xl border-gold/20 bg-card p-0 shadow-elegant sm:max-h-[calc(100dvh-3rem)] md:grid-cols-[0.88fr_1.12fr] md:overflow-hidden"
        >
          <div className="relative h-40 overflow-hidden bg-navy md:h-[610px]">
            <img
              src={guideImage}
              alt={text.imageAlt}
              className="absolute inset-0 w-full object-cover object-[28%_center]"
              style={{ height: "100%" }}
              width={1920}
              height={1080}
              loading="eager"
              decoding="async"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-navy via-navy/20 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 text-on-hero md:p-8">
              <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-gold-on-hero/40 bg-navy/60 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-gold-on-hero">
                <Map className="h-3.5 w-3.5" aria-hidden="true" />
                {text.badge}
              </span>
              <p className="max-w-xs font-serif text-xl font-semibold leading-snug md:text-3xl">
                {text.imageCaption}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-center p-5 sm:p-8 md:overflow-y-auto">
            {isSuccess ? (
              <div className="py-8 text-center" aria-live="polite">
                <span className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-success">
                  <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
                </span>
                <DialogHeader className="text-center sm:text-center">
                  <DialogTitle className="font-serif text-3xl text-foreground">{text.successTitle}</DialogTitle>
                  <DialogDescription className="mx-auto max-w-sm text-base leading-relaxed">
                    {emailDeliveryFailed ? text.successEmailError : text.successMessage}
                  </DialogDescription>
                </DialogHeader>
                <Button onClick={openGuide} className="mt-7 min-h-12 w-full bg-gold text-base font-bold text-gold-foreground hover:bg-gold-dark">
                  <BookOpen className="mr-2 h-5 w-5" aria-hidden="true" />
                  {text.openNow}
                </Button>
              </div>
            ) : (
              <>
                <DialogHeader className="text-left">
                  <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />{text.updated}</span>
                    <span className="inline-flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />{text.reading}</span>
                  </div>
                  <DialogTitle className="font-serif text-3xl font-bold leading-tight text-foreground sm:text-4xl">
                    {text.modalTitle}
                  </DialogTitle>
                  <DialogDescription className="pt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                    {text.modalSubtitle}
                  </DialogDescription>
                </DialogHeader>

                <ul className="my-5 space-y-3">
                  {text.highlights.map((highlight, index) => {
                    const Icon = highlightIcons[index];
                    return (
                      <li key={highlight.title} className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-foreground">{highlight.title}</p>
                          <p className="text-xs leading-relaxed text-muted-foreground">{highlight.description}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <form onSubmit={handleSubmit} className="space-y-3" noValidate>
                  <div>
                    <label htmlFor="guest-guide-email" className="mb-2 block text-sm font-semibold text-foreground">
                      {text.emailLabel}
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                      <Input
                        id="guest-guide-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        required
                        placeholder={text.emailPlaceholder}
                        value={email}
                        onChange={(event) => {
                          setEmail(event.target.value);
                          if (formError) setFormError(null);
                        }}
                        className="h-12 border-input bg-background pl-11 text-base"
                        disabled={isLoading}
                        aria-invalid={Boolean(formError)}
                        aria-describedby={formError ? "guest-guide-error" : "guest-guide-privacy"}
                      />
                    </div>
                  </div>

                  {formError && (
                    <p id="guest-guide-error" role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
                      {formError}
                    </p>
                  )}

                  <Button
                    type="submit"
                    disabled={isLoading}
                    className="min-h-12 w-full bg-gold text-base font-bold text-gold-foreground hover:bg-gold-dark"
                  >
                    {isLoading ? (
                      <><Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />{text.loading}</>
                    ) : (
                      <>{text.cta}<ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" /></>
                    )}
                  </Button>

                  {turnstileSiteKey && (
                    <div className="flex justify-center">
                      <Turnstile
                        siteKey={turnstileSiteKey}
                        onSuccess={setTurnstileToken}
                        onExpire={() => setTurnstileToken(null)}
                        onError={() => {
                          setTurnstileToken(null);
                          setFormError(text.securityError);
                        }}
                        options={{ theme: "auto", size: "invisible" }}
                      />
                    </div>
                  )}

                  <p id="guest-guide-privacy" className="text-center text-[11px] leading-relaxed text-muted-foreground">
                    <Check className="mr-1 inline h-3.5 w-3.5 text-success" aria-hidden="true" />
                    {text.privacyPrefix}{" "}
                    <Link to="/politica-confidentialitate" onClick={() => setIsOpen(false)} className="font-medium text-primary underline underline-offset-2">
                      {text.privacyLink}
                    </Link>
                    .
                  </p>
                </form>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default GuestGuideLeadMagnet;
