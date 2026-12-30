import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, CheckCircle2, Clock3, ShieldCheck, Star, Loader2, Building2, MessageCircle } from "lucide-react";
import SEOHead from "@/components/SEOHead";
import ThemeToggle from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLanguage } from "@/i18n/LanguageContext";
import { guestRatingLabel } from "@/lib/businessFacts";
import { MANAGEMENT_POLICY, contractTermsText } from "@/lib/managementPolicy";
import { OWNER_ADS_DEFAULT, OWNER_ADS_SOURCE, OWNER_ADS_ZONES, OWNER_ADS_ROOM_OPTIONS, OWNER_ADS_MIN_SURFACE_SQM, OWNER_ADS_MAX_SURFACE_SQM, ownerAdsPropertySchema, ownerAdsContactSchema, estimateOwnerAds, buildOwnerAdsData, buildOwnerAdsWhatsappMessage, buildOwnerAdsNotification } from "@/lib/ownerAdsEstimate";
import apartmentPhoto from "@/assets/sunset-booking/sunset-studio-01.webp.asset.json";
import apartmentPhotoMobile from "@/assets/sunset-booking/sunset-studio-01-640.webp.asset.json";
// Fotografie din cazare activă dovedită în catalog (src/data/properties.ts):
// apt-03.webp = AVENUE of MARA (images[0]). Fără FullView/Denya/neidentificate.
import guidePhoto from "@/assets/apt-03.webp";
import { OWNER_ADS_CALLER_NAME } from "@/lib/ownerAdsProof";
import { getPublicRouteSeo } from "@/lib/publicRouteSeo";

const OwnerAdsSecurity = lazy(() => import("@/components/OwnerAdsSecurity"));
const OwnerAdsPortfolio = lazy(() => import("@/components/OwnerAdsPortfolio"));
const OwnerAdsTrust = lazy(() => import("@/components/OwnerAdsTrust"));
const WHATSAPP_NUMBER = "40799069256";

const ProprietariTimisoara = () => {
  const { language } = useLanguage();
  const en = language === "en";
  const seo = getPublicRouteSeo("/proprietari-timisoara", en ? "en" : "ro");
  const location = useLocation();
  // Oferta ghidului: păstrează UTM-ul de sosire (atribuirea reclamei Meta rămâne
  // măsurabilă în baza noastră); fără UTM de sosire, marchează intern.
  const guideParams = new URLSearchParams(location.search);
  if (!guideParams.has("utm_source")) {
    guideParams.set("utm_source", "proprietari-timisoara");
    guideParams.set("utm_medium", "internal");
    guideParams.set("utm_campaign", "ghid-proprietari");
  }
  guideParams.set("utm_content", "oferta-ghid-proprietari");
  const guideHref = `/ghid-proprietari-timisoara?${guideParams.toString()}`;
  const t = (ro: string, english: string) => en ? english : ro;
  const fmt = (n: number) => Math.round(n).toLocaleString(en ? "en-GB" : "ro-RO");
  const [zone, setZone] = useState<string>(OWNER_ADS_DEFAULT.zone_key);
  const [rooms, setRooms] = useState(String(OWNER_ADS_DEFAULT.rooms));
  const [surface, setSurface] = useState(String(OWNER_ADS_DEFAULT.surface_sqm));
  const [contactOpen, setContactOpen] = useState(false);
  const [contact, setContact] = useState({ name: "", phone: "", consent: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notification, setNotification] = useState<"pending" | "sent" | "unconfirmed">("pending");
  const [portfolioVisible, setPortfolioVisible] = useState(false);
  const portfolioRef = useRef<HTMLDivElement>(null);
  const [rent, setRent] = useState("");
  const locked = useRef(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const submission = useRef<{ fingerprint: string; id: string } | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const parsed = ownerAdsPropertySchema.safeParse({ zone_key: zone, rooms: Number(rooms), surface_sqm: Number(surface), location_mode: "local", intent: "hotelier" });
  const estimate = parsed.success ? estimateOwnerAds(parsed.data) : null;
  const result = estimate?.result;
  const whatsappUrl = parsed.success ? `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(buildOwnerAdsWhatsappMessage(parsed.data, en))}` : undefined;
  useEffect(() => {
    // Real arrivals with UTM, measured in our own database once per session:
    // Meta's click→page figure only counts visitors who accepted all
    // cookies, so the ad test is judged on these rows, not on the pixel.
    void import("@/lib/ownerAdsLanding").then(({ trackOwnerAdsLanding }) => trackOwnerAdsLanding()).catch(() => { /* measurement must never interrupt the page */ });
  }, []);
  useEffect(() => {
    const element = portfolioRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setPortfolioVisible(true); observer.disconnect(); }
    }, { rootMargin: "200px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const stepTracked = useRef<Set<string>>(new Set());
  const trackStep = (event: "owner_ads_zone_selected" | "owner_ads_form_open") => {
    if (stepTracked.current.has(event)) return;
    stepTracked.current.add(event);
    void import("@/lib/conversionTracking").then(({ trackConversion }) => trackConversion({ event, source: OWNER_ADS_SOURCE }));
  };
  // Funnel measurement only: fixed labels, never typed values; respects the analytics consent choice.
  const measure = (event: string, properties?: Record<string, string>) => {
    void import("@/lib/conversionTracking").then(({ hasAnalyticsConsent }) => {
      if (hasAnalyticsConsent()) window.__lovableEvents?.track?.(event, properties);
    }).catch(() => { /* measurement must never interrupt the form */ });
  };
  const chooseZone = (value: string) => { setZone(value); trackStep("owner_ads_zone_selected"); };
  const trackWhatsapp = () => {
    void import("@/lib/conversionTracking").then(({ trackCriticalConversion }) => trackCriticalConversion("whatsapp_click", { source: OWNER_ADS_SOURCE }));
  };
  const openContact = () => {
    if (!parsed.success) { setErrors({ property: t(`Selectează zona și o suprafață între ${OWNER_ADS_MIN_SURFACE_SQM} și ${OWNER_ADS_MAX_SURFACE_SQM} m².`, `Choose a valid area and floor space between ${OWNER_ADS_MIN_SURFACE_SQM} and ${OWNER_ADS_MAX_SURFACE_SQM} m².`) }); measure("project.owner_ads_validation_failed", { field: "property" }); return; }
    setErrors({}); setContactOpen(true); trackStep("owner_ads_form_open");
    if (!contactOpen) measure("project.owner_ads_form_opened");
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (locked.current || !parsed.success || saved) return;
    const checked = ownerAdsContactSchema.safeParse(contact);
    if (!checked.success) {
      const next: Record<string, string> = {};
      for (const [key, messages] of Object.entries(checked.error.flatten().fieldErrors)) if (messages?.[0]) next[key] = messages[0];
      for (const field of ["name", "phone", "consent"]) if (next[field]) measure("project.owner_ads_validation_failed", { field });
      setErrors(next); return;
    }
    if (!captcha) { setErrors({ submit: t("Așteaptă verificarea de securitate sau reîncarcă pagina dacă a eșuat.", "Wait for security verification or reload the page if it failed.") }); measure("project.owner_ads_validation_failed", { field: "security" }); return; }
    locked.current = true; setBusy(true); setErrors({});
    measure("project.owner_ads_submit_started");
    try {
      const { submitLead } = await import("@/lib/leadSubmission");
      const { withCampaignTracking } = await import("@/lib/campaignAttribution");
      const { formatPhoneInput, trackCriticalConversion } = await import("@/lib/conversionTracking");
      const data = withCampaignTracking({ ...buildOwnerAdsData(parsed.data), gdpr_consent: true, gdpr_consent_version: "owner-ads-2026-12", callback_requested: true });
      const fingerprint = JSON.stringify({ contact: checked.data, data });
      if (submission.current?.fingerprint !== fingerprint) submission.current = { fingerprint, id: crypto.randomUUID() };
      const response = await submitLead({
        name: checked.data.name, whatsapp_number: formatPhoneInput(checked.data.phone),
        property_type: "apartament", property_area: parsed.data.surface_sqm,
        source: OWNER_ADS_SOURCE, viaServer: true, submission_id: submission.current.id,
        captcha_token: captcha,
        message: `[Ofertă administrare · Reclame Timișoara] ${data.location} · ${rooms} camere · ${surface} m² · Apel solicitat în 24h. Analiza verificată și comparația cu chiria actuală se stabilesc cu proprietarul.`,
        simulation_data: data,
      });
      if (!response.ok || !response.leadId) { setErrors({ submit: t("Cererea nu a fost confirmată. Încearcă din nou; datele rămân completate.", "Your request was not confirmed. Please retry; your details are preserved.") }); measure("project.owner_ads_save_failed", { reason: "reason" in response ? response.reason : "no_lead_id" }); return; }
      setSaved(true); setContactOpen(false);
      measure("project.owner_ads_lead_saved");
      trackCriticalConversion("Lead_Submit", { source: OWNER_ADS_SOURCE, value: 90, currency: "EUR" });
      // Only dispatch after persistence, with the visitor's payload-bound capability.
      if (!response.reportToken) { setNotification("unconfirmed"); return; }
      try {
        const { supabase } = await import("@/lib/supabaseClient");
        const { data: dispatch, error } = await supabase.functions.invoke("handle-lead-whatsapp", {
          body: buildOwnerAdsNotification(parsed.data, checked.data.name, checked.data.phone, response.leadId, response.reportToken),
        });
        setNotification(!error && dispatch?.delivery?.visitor?.status === "sent" ? "sent" : "unconfirmed");
      } catch { setNotification("unconfirmed"); }
    } catch { measure("project.owner_ads_save_failed", { reason: "exception" }); setErrors({ submit: t("Nu am putut confirma salvarea. Verifică conexiunea și încearcă din nou.", "We could not confirm your request. Check your connection and retry.") }); }
    finally { locked.current = false; setBusy(false); }
  };

  return <div className="min-h-screen bg-card text-foreground pb-56 sm:pb-40">
    <SEOHead title={seo?.title} description={seo?.description} image={seo?.image} imageAlt={t("Sunset Da-Ra — apartament administrat de ApArt Hotel în Timișoara", "Sunset Da-Ra — apartment managed by ApArt Hotel in Timișoara")} type="website" url="https://realtrust.ro/proprietari-timisoara" noIndex />
    <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
      <Link to={en ? "/?lang=en" : "/"} aria-label={t("RealTrust – pagina principală", "RealTrust – home page")} className="inline-flex min-h-12 items-center rounded-md font-serif text-2xl font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Real<span className="text-primary">Trust</span></Link>
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">ApArt Hotel · Timișoara</span>
        <ThemeToggle />
      </div>
    </header>
    <section className="relative isolate overflow-hidden bg-navy text-on-hero">
      <img src={apartmentPhoto.url} srcSet={`${apartmentPhotoMobile.url} 640w, ${apartmentPhoto.url} 1024w`} sizes="100vw" decoding="async" alt={t("Sunset Da-Ra — apartament real administrat de ApArt Hotel, Timișoara", "Sunset Da-Ra — a real apartment managed by ApArt Hotel, Timișoara")} width={1200} height={800} fetchPriority="high" className="absolute inset-0 -z-20 !h-full w-full object-cover object-bottom" />
      <div className="absolute inset-0 -z-10 bg-navy/60" />
      <div className="mx-auto max-w-5xl px-5 py-4 md:py-10">
        <p className="mb-2 text-sm text-gold-on-hero">{t("Pentru proprietarii din Timișoara", "For apartment owners in Timișoara")}</p>
        <h1 className="max-w-3xl font-serif text-3xl leading-tight md:text-4xl">{t("Calculează venitul net în 1 minut", "Calculate your net income in 1 minute")}</h1>
        <p className="mt-3 text-xl font-semibold text-gold-on-hero">{t("6,5–9,4% net/an · randament estimat", "6.5–9.4% net/year · estimated yield")}</p>
        <p className="mt-2 hidden max-w-2xl text-sm leading-relaxed md:block">{t("Tu păstrezi apartamentul. Noi ne ocupăm de oaspeți, rezervări și administrare. Randamentul depinde de valoarea și costurile apartamentului; nu este garantat.", "You keep your apartment. We take care of guests, bookings and management. Yield depends on your apartment's value and costs; it is not guaranteed.")}</p>
        <p className="mt-2 text-xs md:mt-4">{t("În imagine: Sunset Da-Ra · apartament administrat de ApArt Hotel", "Pictured: Sunset Da-Ra · managed by ApArt Hotel")}</p>
      </div>
    </section>
    <main className="mx-auto max-w-5xl px-5 pt-4 md:pt-7">
      <div className="grid gap-5 md:gap-8 md:grid-cols-[1fr_1.1fr] md:gap-12">
        <section aria-labelledby="estimate-title">
          <div className="mb-5 flex items-center gap-2 text-sm text-primary"><Building2 className="h-5 w-5" aria-hidden />{t("Estimare gratuită · fără obligații", "Free estimate · no commitment")}</div>
          <h2 id="estimate-title" className="font-serif text-2xl">{t("Cât poate produce apartamentul tău?", "How much could your apartment earn?")}</h2>
          <div className="mt-5 space-y-4">
            <div className="space-y-2"><Label htmlFor="ads-zone">{t("Zonă din Timișoara", "Area in Timișoara")}</Label>
              <Select value={zone} onValueChange={chooseZone} disabled={busy || saved}><SelectTrigger id="ads-zone" className="min-h-12 bg-card"><SelectValue placeholder={t("Alege zona", "Choose an area")} /></SelectTrigger><SelectContent>{OWNER_ADS_ZONES.map(z => <SelectItem key={z.value} value={z.value}>{z.label}</SelectItem>)}</SelectContent></Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label htmlFor="ads-rooms">{t("Camere", "Rooms")}</Label><Select value={rooms} onValueChange={setRooms} disabled={busy || saved}><SelectTrigger id="ads-rooms" className="min-h-12 bg-card"><SelectValue /></SelectTrigger><SelectContent>{OWNER_ADS_ROOM_OPTIONS.map(n => <SelectItem key={n} value={String(n)}>{n} {t(n === 1 ? "cameră" : "camere", n === 1 ? "room" : "rooms")}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-2"><Label htmlFor="ads-surface">{t("Suprafață (m²)", "Floor space (m²)")}</Label><Input id="ads-surface" type="number" inputMode="numeric" min={OWNER_ADS_MIN_SURFACE_SQM} max={OWNER_ADS_MAX_SURFACE_SQM} step={1} value={surface} onChange={e => setSurface(e.target.value)} disabled={busy || saved} className="min-h-12 bg-card" aria-describedby="ads-property-error" /></div>
            </div>
            {errors.property && <p id="ads-property-error" role="alert" className="text-sm text-destructive">{errors.property}</p>}
          </div>
        </section>
        <section aria-label={t("Venit estimat și ofertă", "Estimated income and offer")} className="order-first md:order-none md:border-l md:border-border md:pl-8">
          <p className="mb-2 text-xs text-primary">{estimate ? `${estimate.zone.label} · ${rooms} ${t("camere", "rooms")} · ${surface} m²` : t("Verifică suprafața apartamentului", "Check your floor space")}</p>
          <p className="text-sm text-muted-foreground">{t("Venit net lunar estimat pentru proprietar", "Estimated monthly net income for the owner")}</p>
          <div aria-live="polite" className="mt-2 min-h-14 font-serif text-3xl font-bold md:text-4xl">{result ? `${fmt(result.netMin)} – ${fmt(result.netMax)} €` : t("Alege zona", "Choose an area")}</div>
          {result && <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-y border-border py-3">
            <div><p className="text-sm text-muted-foreground">{t("Chirie clasică tipică în zonă", "Typical long-term rent in this area")}</p><p className="mt-1 text-xs text-muted-foreground">{t("Reper orientativ pentru zona și suprafața selectate", "Indicative benchmark for the selected area and floor space")}</p></div>
            <strong className="text-xl tabular-nums">{fmt(result.classicRent)} €<span className="text-xs font-normal text-muted-foreground">{t("/lună", "/month")}</span></strong>
          </div>}
          {!saved && <>
            <Button onClick={openContact} disabled={busy} className="mt-3 h-auto min-h-14 md:mt-5 md:min-h-16 w-full whitespace-normal px-4 py-3 text-left leading-snug"><span>{t("Vreau oferta de administrare pentru apartamentul meu", "I want a management offer for my apartment")}<span className="mt-1 block text-xs">{t("Te sunăm în 24h", "We will call you within 24 hours")}</span></span><ArrowRight aria-hidden /></Button>
            <details className="mt-3 text-xs text-muted-foreground"><summary className="min-h-6 cursor-pointer font-medium text-foreground">{t("Detalii estimare", "Estimate details")}</summary>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t("Estimare orientativă, nu venit garantat. Ocupare 70%, canale estimate 15%, utilități 120 €/lună și administrare 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb). Utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului. Menaj separat; cifrele nu includ TVA pe comision, taxele personale și reparațiile.", "Indicative estimate, not guaranteed income. 70% occupancy, estimated channel fees 15%, utilities €120/month and management 15–25% + VAT of net receipts (actual Booking/Airbnb payout). Owner utilities do not reduce the fee base. Cleaning separate; figures exclude VAT on the fee, personal taxes and repairs.")}</p>
            </details>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs"><span className="flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-primary" aria-hidden />{t(`${MANAGEMENT_POLICY.contractMonths} luni total: ${MANAGEMENT_POLICY.launchDays} zile lansare, apoi ${MANAGEMENT_POLICY.postLaunchMonths} luni`, `${MANAGEMENT_POLICY.contractMonths} months total: ${MANAGEMENT_POLICY.launchDays}-day launch, then ${MANAGEMENT_POLICY.postLaunchMonths} months`)}</span><span className="flex items-center gap-1.5"><Star className="h-4 w-4 text-primary" aria-hidden />{guestRatingLabel(language)}/10 Booking</span></div>
            {whatsappUrl && <Button asChild variant="outline" className="mt-4 min-h-12 h-auto w-full whitespace-normal py-3"><a href={whatsappUrl} onClick={trackWhatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-5 w-5 shrink-0" aria-hidden />{t("Prefer WhatsApp — discutăm estimarea", "Prefer WhatsApp — discuss the estimate")}</a></Button>}
            <p className="mt-3 text-xs text-muted-foreground">{t("Veniturile pe luni și oferta personalizată, după nume și telefon. Comparația exactă necesită chiria ta actuală; cifra apartamentului se verifică împreună cu tine.", "Monthly estimates and a personalised offer after your name and phone. An exact comparison requires your current rent; your apartment's income is verified together with you.")}</p>
          </>}
        </section>
      </div>
      <div ref={portfolioRef} className="min-h-32">{portfolioVisible && <Suspense fallback={<p className="py-8 text-sm text-muted-foreground">{t("Se încarcă apartamentele…", "Loading apartments…")}</p>}><OwnerAdsPortfolio zone={zone} english={en} /></Suspense>}</div>
      {contactOpen && !saved && <div ref={formRef} className="mt-8 border-t border-border pt-7">
        <h2 className="font-serif text-2xl">{t("Oferta pentru apartamentul tău", "Your apartment's offer")}</h2>
        <form onSubmit={submit} noValidate className="mt-5 max-w-xl space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">{(["name", "phone"] as const).map(key => <div key={key} className="space-y-2"><Label htmlFor={`ads-${key}`}>{key === "name" ? t("Nume", "Name") : t("Telefon", "Phone")}</Label><Input id={`ads-${key}`} type={key === "phone" ? "tel" : "text"} autoComplete={key === "phone" ? "tel" : "name"} inputMode={key === "phone" ? "tel" : "text"} maxLength={key === "phone" ? 30 : 80} placeholder={key === "phone" ? "07XX XXX XXX" : ""} value={contact[key]} onChange={e => setContact({ ...contact, [key]: e.target.value })} disabled={busy} aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `ads-${key}-error` : undefined} className="min-h-12" />{errors[key] && <p id={`ads-${key}-error`} role="alert" className="text-sm text-destructive">{errors[key]}</p>}</div>)}</div>
          <div className="flex items-start gap-3"><Checkbox id="ads-consent" checked={contact.consent} onCheckedChange={v => setContact({ ...contact, consent: v === true })} disabled={busy} className="mt-1" /><Label htmlFor="ads-consent" className="min-h-12 text-xs leading-relaxed font-normal">{t("Sunt de acord să fiu contactat prin telefon/WhatsApp pentru această ofertă și cu prelucrarea datelor conform ", "I agree to be contacted by phone/WhatsApp about this offer and to data processing under the ")}<Link className="underline" to="/politica-confidentialitate">{t("politicii de confidențialitate", "privacy policy")}</Link>.</Label></div>
          <Suspense fallback={null}><OwnerAdsSecurity onToken={setCaptcha} onState={state => measure("project.owner_ads_security_state", { state })} english={en} /></Suspense>
          {errors.consent && <p role="alert" className="text-sm text-destructive">{errors.consent}</p>}{errors.submit && <p role="alert" className="text-sm text-destructive">{errors.submit}</p>}
          <Button type="submit" disabled={busy} className="min-h-12 h-auto whitespace-normal py-3">{busy ? <Loader2 className="animate-spin" aria-hidden /> : <Clock3 aria-hidden />}{busy ? t("Se salvează…", "Saving…") : t("Solicită oferta — te sunăm în 24h", "Request an offer — we call within 24h")}</Button>
          <p className="flex items-start gap-2 rounded-md bg-muted p-3 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />{t("Datele tale sunt folosite doar pentru această ofertă și nu le vindem nimănui. Trimiterea nu te obligă la nimic: oferta este gratuită și decizia îți aparține.", "Your details are used only for this offer and never sold. Sending creates no obligation: the offer is free and the decision is yours.")}</p>
          <p className="text-xs text-muted-foreground">{t("Fără abonare la newsletter. Nicio publicare a apartamentului fără acordul tău.", "No newsletter subscription. No listing publication without your consent.")}</p>
        </form>
      </div>}
      {saved && estimate && <section className="mt-8 border-t border-border pt-7" aria-labelledby="saved-title">
        <div role="status" className="flex gap-3"><CheckCircle2 className="h-6 w-6 shrink-0 text-success" aria-hidden /><div><h2 id="saved-title" className="text-lg font-semibold">{t("Cererea a fost înregistrată", "Your request has been saved")}</h2><p className="mt-1 text-sm text-muted-foreground">{OWNER_ADS_CALLER_NAME ? t(`Vei primi analiza apartamentului pe WhatsApp, apoi te sună ${OWNER_ADS_CALLER_NAME} în 24h pentru oferta de administrare.`, `You will receive your apartment analysis on WhatsApp, then ${OWNER_ADS_CALLER_NAME} will call you within 24h with the management offer.`) : t("Vei primi analiza apartamentului pe WhatsApp, apoi te sună un consultant RealTrust în 24h.", "You will receive your apartment analysis on WhatsApp, then a RealTrust consultant will call you within 24h.")} {t("Cifrele de mai jos rămân estimative, nu reprezintă oferta verificată.", "The figures below remain estimates, not a verified offer.")}</p></div></div>
        <ol aria-label={t("Ce urmează", "What happens next")} className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            [t("Acum", "Now"), t("Mesaj pe WhatsApp", "WhatsApp message"), t("Primești analiza apartamentului pe numărul introdus.", "You receive the apartment analysis on the number you entered.")],
            [t("În maximum 24h", "Within 24h"), t("Apel telefonic", "Phone call"), OWNER_ADS_CALLER_NAME ? t(`Te sună ${OWNER_ADS_CALLER_NAME} pentru oferta de administrare.`, `${OWNER_ADS_CALLER_NAME} calls you with the management offer.`) : t("Te sună un consultant RealTrust pentru oferta de administrare.", "A RealTrust consultant calls you with the management offer.")],
            [t("Apoi", "Then"), t("Decizia ta", "Your decision"), t("Decizi dacă accepți oferta. Nu ai nicio obligație.", "You decide whether to accept the offer. No obligation.")],
          ].map(([when, what, detail], i) => <li key={i} className="rounded-md border border-border p-3"><p className="text-xs font-semibold uppercase tracking-wide text-primary">{when}</p><p className="mt-1 font-medium">{what}</p><p className="mt-1 text-sm text-muted-foreground">{detail}</p></li>)}
        </ol>
        <p role="status" className="mt-4 text-sm text-muted-foreground">{notification === "pending" ? t("Pornim confirmarea pe WhatsApp…", "Starting your WhatsApp confirmation…") : notification === "sent" ? t("Confirmarea WhatsApp a fost acceptată pentru trimitere; livrarea este verificată separat.", "Your WhatsApp confirmation was accepted for sending; delivery is checked separately.") : t("Cererea este salvată; trimiterea confirmării WhatsApp nu este încă verificată.", "Your request is saved; WhatsApp confirmation is not verified yet.")}</p>
        {whatsappUrl && <Button asChild variant="outline" className="mt-3 min-h-12"><a href={whatsappUrl} onClick={trackWhatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden />{t("Continuă conversația pe WhatsApp", "Continue on WhatsApp")}</a></Button>}
        <div className="mt-7 grid gap-8 md:grid-cols-2">
          <div><h3 className="mb-3 font-serif text-xl">{t("Venituri pe luni · estimare sezonieră", "Monthly income · seasonal estimate")}</h3><table className="w-full text-sm"><thead><tr className="border-b border-border text-muted-foreground"><th className="py-2 text-left font-normal">{t("Lună", "Month")}</th><th className="py-2 text-right font-normal">{t("Venit net estimat", "Estimated net income")}</th></tr></thead><tbody>{estimate.months.map(m => <tr key={m.month} className="border-b border-border/50"><td className="py-2">{new Intl.DateTimeFormat(en ? "en" : "ro", { month: "long" }).format(new Date(2026, m.month, 1))}</td><td className="py-2 text-right tabular-nums">{fmt(m.hotel)} €</td></tr>)}</tbody></table></div>
          <div><h3 className="font-serif text-xl">{t("Comparația cu chiria ta actuală", "Comparison with your current rent")}</h3><Label htmlFor="ads-rent" className="mt-4 block text-sm">{t("Chiria actuală (€/lună), opțional", "Current rent (€/month), optional")}</Label><Input id="ads-rent" type="number" inputMode="decimal" min={0} max={10000} value={rent} onChange={e => setRent(e.target.value)} className="mt-2 min-h-12" />{rent !== "" && Number(rent) >= 0 && Number(rent) <= 10000 && <p className="mt-4 text-base">{t("Diferența față de venitul estimat:", "Difference from estimated income:")} <strong>{fmt(estimate.result.netMin - Number(rent))} – {fmt(estimate.result.netMax - Number(rent))} €/lună</strong></p>}<p className="mt-3 text-xs text-muted-foreground">{t("Comparăm estimarea netă cu suma introdusă de tine, nu cu o chirie inventată. Dotările, starea apartamentului și costurile reale se verifică la discuție.", "We compare the net estimate with the amount you enter, not an invented rent. Amenities, condition and actual costs are verified during our conversation.")}</p></div>
        </div>
      </section>}
      <Suspense fallback={null}>{portfolioVisible && <OwnerAdsTrust english={en} />}</Suspense>
      <section className="mt-10 overflow-hidden border border-border" aria-labelledby="guide-offer-title">
        <div className="grid md:grid-cols-2">
          <div className="p-6 md:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("Ghid de decizie · gratuit", "Decision guide · free")}</p>
            <h2 id="guide-offer-title" className="mt-3 font-serif text-2xl leading-tight">{t("Chirie clasică sau regim hotelier?", "Long-term rent or hotel-style letting?")}</h2>
            <div className="mt-4 h-px w-12 bg-primary" aria-hidden />
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{t("Înainte să decizi, citește ghidul nostru: calcule pe tipologii, costuri ascunse, comisionul și ieșirea scrise frontal, fără promisiune de venit pasiv. Îl poți descărca și ca PDF.", "Before you decide, read our guide: worked examples, hidden costs, commission and exit terms stated upfront, with no passive-income promise. You can also download it as a PDF.")}</p>
            <Button asChild variant="outline" className="mt-5 min-h-12 h-auto whitespace-normal py-3"><Link to={guideHref}>{t("Citește ghidul de decizie", "Read the decision guide")}<ArrowRight aria-hidden /></Link></Button>
          </div>
          <figure className="relative min-h-56">
            <img src={guidePhoto} alt={t("AVENUE of MARA — apartament administrat de ApArt Hotel, Timișoara", "AVENUE of MARA — apartment managed by ApArt Hotel, Timișoara")} width={1024} height={768} loading="lazy" decoding="async" className="absolute inset-0 !h-full w-full object-cover" />
            <figcaption className="absolute bottom-0 left-0 bg-navy/70 px-3 py-1.5 text-xs text-on-hero">{t("În imagine: AVENUE of MARA · apartament administrat de ApArt Hotel", "Pictured: AVENUE of MARA · managed by ApArt Hotel")}</figcaption>
          </figure>
        </div>
      </section>
      <section className="mt-10 border-t border-border py-7 text-sm text-muted-foreground"><h2 className="mb-3 text-lg font-semibold text-foreground">{t("Începi cu o perioadă de lansare", "Start with a launch period")}</h2><p>{t(`${contractTermsText.ro.duration} ${contractTermsText.ro.exit} Administrare 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb), menaj separat.`, `${contractTermsText.en.duration} ${contractTermsText.en.exit} Management 15–25% + VAT of net receipts (actual Booking/Airbnb payout), cleaning separate.`)}</p></section>
    </main>
    {!saved && <div className="fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t border-border bg-card/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
      <Button onClick={openContact} disabled={busy} className="h-auto min-h-12 flex-1 whitespace-normal py-2 text-sm leading-tight">{t("Vreau oferta · te sunăm în 24h", "Get my offer · we call within 24h")}</Button>
      {whatsappUrl && <Button asChild variant="outline" className="min-h-12 min-w-12 px-3"><a href={whatsappUrl} onClick={trackWhatsapp} target="_blank" rel="noopener noreferrer" aria-label={t("Scrie-ne pe WhatsApp", "Message us on WhatsApp")}><MessageCircle className="h-5 w-5" aria-hidden /></a></Button>}
    </div>}
    <footer className="mx-auto max-w-5xl border-t border-border px-5 py-5 text-xs text-muted-foreground">RealTrust · ApArt Hotel · SC Imo Business Centrum SRL <span className="block mt-2"><Link to="/politica-confidentialitate" className="underline">{t("Confidențialitate", "Privacy")}</Link> · <Link to="/termeni-si-conditii" className="underline">{t("Termeni și condiții", "Terms and conditions")}</Link></span></footer>
  </div>;
};
export default ProprietariTimisoara;