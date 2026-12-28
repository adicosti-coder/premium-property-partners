import { Link, useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { professionalPhotoPricingText } from "@/lib/professionalPhotoPricing";
import { ownerPackageSummary, guestServiceText } from "@/lib/ownerPackagePolicy";
import { BROKERAGE_FEES, parsePricingTab } from "@/lib/brokerageFees";
import { CheckCircle2, X, MessageCircle, ArrowRight, TrendingUp, Shield, Star, Zap, HelpCircle } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import PageBreadcrumb from "@/components/PageBreadcrumb";
import BackToTop from "@/components/BackToTop";
import GlobalConversionWidgets from "@/components/GlobalConversionWidgets";
import { useScrollAnimation } from "@/hooks/useScrollAnimation";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useRegisterFAQs } from "@/hooks/useFAQSchema";
import { REAL_ESTATE_AGENT_SCHEMA } from "@/lib/orgIdentity";
import { lazy, Suspense } from "react";
const PageSeoGuide = lazy(() => import("@/components/PageSeoGuide"));


const packages = {
  ro: [
    {
      id: "starter",
      icon: Zap,
      name: "Starter",
      tagline: "Început accesibil",
      commission: "15% + TVA",
      commissionNote: "din încasările nete din cazare (ce virează efectiv Booking/Airbnb), fără taxa de curățenie și lenjerie",
      highlight: false,
      features: [
        { text: "Listare pe Airbnb & Booking.com", included: true },
        { text: "Check-in standard", included: true },
        { text: "Răspuns la oaspeți sub 1 oră (08:00–22:00) și escaladare/suport urgențe 24/7", included: true },
        { text: "Raport financiar lunar", included: true },
        { text: "Fotografii profesionale (50% proprietar, 50% RealTrust)", included: true },
        { text: "Coordonare curățenie între sejururi", included: false },
        { text: "Prețuri dinamice automate", included: false },
        { text: "Self check-in 24/7 cu smart lock", included: false },
        { text: "Listare pe 10+ canale premium", included: false },
        { text: "Manager dedicat proprietate", included: false },
      ],
      cta: "Solicită evaluare",
    },
    {
      id: "essential",
      icon: Shield,
      name: "Esențial",
      tagline: "Start fără stres",
      commission: "18% + TVA",
      commissionNote: "din încasările nete din cazare (ce virează efectiv Booking/Airbnb), fără taxa de curățenie și lenjerie",
      highlight: false,
      features: [
        { text: "Listare pe Airbnb & Booking.com", included: true },
        { text: "Fotografii profesionale de bază (50% proprietar, 50% RealTrust)", included: true },
        { text: "Check-in standard", included: true },
        { text: "Coordonare curățenie între sejururi", included: true },
        { text: "Răspuns la oaspeți sub 1 oră (08:00–22:00) și escaladare/suport urgențe 24/7", included: true },
        { text: "Raport financiar lunar", included: true },
        { text: "Prețuri dinamice automate", included: false },
        { text: "Self check-in 24/7 cu smart lock", included: false },
        { text: "Listare pe 10+ canale premium", included: false },
        { text: "Manager dedicat proprietate", included: false },
      ],
      cta: "Solicită evaluare",
    },
    {
      id: "standard",
      icon: TrendingUp,
      name: "Standard",
      tagline: "Cel mai popular",
      commission: "20% + TVA",
      commissionNote: "din încasările nete din cazare (ce virează efectiv Booking/Airbnb), fără taxa de curățenie și lenjerie",
      highlight: true,
      features: [
        { text: "Listare pe Airbnb & Booking.com", included: true },
        { text: "Fotografii profesionale HD (50% proprietar, 50% RealTrust)", included: true },
        { text: "Self check-in 24/7 cu smart lock", included: true },
        { text: "Coordonare curățenie profesională între sejururi", included: true },
        { text: "Răspuns la oaspeți sub 1 oră (08:00–22:00) și escaladare/suport urgențe 24/7", included: true },
        { text: "Rapoarte financiare în timp real", included: true },
        { text: "Prețuri dinamice automate", included: true },
        { text: "Listare pe 10+ canale premium", included: true },
        { text: "Manager dedicat proprietate", included: false },
        { text: "Analiză Randament & optimizare avansată", included: false },
      ],
      cta: "Alege Standard",
    },
    {
      id: "premium", icon: Star, name: "Premium", tagline: "Administrare cu atenție dedicată",
      commission: "25% + TVA", commissionNote: "din încasările nete din cazare (ce virează efectiv Booking/Airbnb), fără taxa de curățenie și lenjerie", highlight: false,
      features: [
        { text: "Toate serviciile pachetului Standard", included: true },
        { text: "Manager dedicat proprietate", included: true },
        { text: "Analiză Randament & optimizare avansată", included: true },
      ],
      cta: "Alege Premium",
    },
  ],
  en: [
    {
      id: "starter",
      icon: Zap,
      name: "Starter",
      tagline: "Affordable start",
      commission: "15% + VAT",
      commissionNote: "of net accommodation receipts (actual Booking/Airbnb payout), excluding cleaning and linen fees",
      highlight: false,
      features: [
        { text: "Listing on Airbnb & Booking.com", included: true },
        { text: "Standard check-in", included: true },
        { text: "Guest response under 1 hour (08:00–22:00) and 24/7 escalation/emergency support", included: true },
        { text: "Monthly financial report", included: true },
        { text: "Professional photography (50% owner, 50% RealTrust)", included: true },
        { text: "Cleaning coordination between stays", included: false },
        { text: "Automatic dynamic pricing", included: false },
        { text: "24/7 self check-in with smart lock", included: false },
        { text: "Listing on 10+ premium channels", included: false },
        { text: "Dedicated property manager", included: false },
      ],
      cta: "Request evaluation",
    },
    {
      id: "essential",
      icon: Shield,
      name: "Essential",
      tagline: "Stress-free start",
      commission: "18% + VAT",
      commissionNote: "of net accommodation receipts (actual Booking/Airbnb payout), excluding cleaning and linen fees",
      highlight: false,
      features: [
        { text: "Listing on Airbnb & Booking.com", included: true },
        { text: "Basic professional photography (50% owner, 50% RealTrust)", included: true },
        { text: "Standard check-in", included: true },
        { text: "Cleaning coordination between stays", included: true },
        { text: "Guest response under 1 hour (08:00–22:00) and 24/7 escalation/emergency support", included: true },
        { text: "Monthly financial report", included: true },
        { text: "Automatic dynamic pricing", included: false },
        { text: "24/7 self check-in with smart lock", included: false },
        { text: "Listing on 10+ premium channels", included: false },
        { text: "Dedicated property manager", included: false },
      ],
      cta: "Request evaluation",
    },
    {
      id: "standard",
      icon: TrendingUp,
      name: "Standard",
      tagline: "Most popular",
      commission: "20% + VAT",
      commissionNote: "of net accommodation receipts (actual Booking/Airbnb payout), excluding cleaning and linen fees",
      highlight: true,
      features: [
        { text: "Listing on Airbnb & Booking.com", included: true },
        { text: "HD professional photography (50% owner, 50% RealTrust)", included: true },
        { text: "24/7 self check-in with smart lock", included: true },
        { text: "Professional cleaning coordination between stays", included: true },
        { text: "Guest response under 1 hour (08:00–22:00) and 24/7 escalation/emergency support", included: true },
        { text: "Real-time financial reports", included: true },
        { text: "Automatic dynamic pricing", included: true },
        { text: "Listing on 10+ premium channels", included: true },
        { text: "Dedicated property manager", included: false },
        { text: "ROI analysis & advanced optimization", included: false },
      ],
      cta: "Choose Standard",
    },
    {
      id: "premium", icon: Star, name: "Premium", tagline: "Dedicated property care",
      commission: "25% + VAT", commissionNote: "of net accommodation receipts (actual Booking/Airbnb payout), excluding cleaning and linen fees", highlight: false,
      features: [
        { text: "All Standard package services", included: true },
        { text: "Dedicated property manager", included: true },
        { text: "ROI analysis & advanced optimization", included: true },
      ],
      cta: "Choose Premium",
    },
  ],
};

const guarantees = {
  ro: [
    { icon: "💰", title: "Fără costuri ascunse", desc: "Comision 15–25% + TVA din încasările nete din cazare (ce virează efectiv Booking/Airbnb), fără taxa de curățenie și lenjerie. Utilitățile sunt costuri ale proprietarului, fără reducerea bazei comisionului. Menaj separat." },
    { icon: "📊", title: "Transparență totală", desc: "Încasare la proprietar la Starter, Esențial și Standard; cont colector la Premium. Rapoarte în timp real la Standard și Premium." },
    { icon: "📋", title: "Contract clar", desc: "Contract de 12 luni în total: primele 90 de zile perioadă inițială de lansare, apoi 9 luni, cu prelungire automată pentru perioade de 12 luni. Perioada de lansare nu este o perioadă de probă. Preaviz scris 30 de zile." },
    { icon: "🏆", title: "Performanță urmărită lunar", desc: "Urmărim ocuparea, tariful mediu și încasările în raportul lunar, fără promisiuni de venit garantat." },
  ],
  en: [
    { icon: "💰", title: "No hidden costs", desc: "15–25% + VAT of net accommodation receipts (actual Booking/Airbnb payout), excluding cleaning and linen fees. Owner-paid utilities do not reduce the commission base. Cleaning is separate." },
    { icon: "📊", title: "Total transparency", desc: "Owner collects with Starter, Essential and Standard; collector account with Premium. Real-time reports with Standard and Premium." },
    { icon: "📋", title: "Clear contract", desc: "12-month contract in total: the first 90 days are the initial launch period, followed by 9 months, with automatic renewal for 12-month periods. The launch period is not a trial period. 30 days' written notice." },
    { icon: "🏆", title: "Performance tracked monthly", desc: "We track occupancy, average rate and receipts in the monthly report, with no guaranteed-income promises." },
  ],
};

const Preturi = () => {
  const { language } = useLanguage();
  const { ref: heroRef, isVisible: heroVisible } = useScrollAnimation({ threshold: 0.1 });

  const lang = (language as keyof typeof packages) in packages ? (language as keyof typeof packages) : "ro";
  const pkgs = packages[lang].map((pkg) => ({ ...pkg, features: [...pkg.features, { text: ownerPackageSummary[lang][pkg.id as keyof typeof ownerPackageSummary.ro], included: true }, { text: guestServiceText[lang], included: true }] }));
  const guar = guarantees[lang];

  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parsePricingTab(searchParams.get("serviciu"));
  const setTab = (v: string) => {
    const next = new URLSearchParams(searchParams);
    if (v === "intermediere") next.set("serviciu", "intermediere"); else next.delete("serviciu");
    setSearchParams(next, { replace: true, preventScrollReset: true });
  };
  const handleBrokerageWhatsApp = (kind: "sale" | "rent") => {
    const ro = lang === "ro";
    const text = kind === "sale"
      ? (ro ? "Bună ziua! Vreau să vând o proprietate și aș dori o evaluare gratuită." : "Hello! I want to sell a property and would like a free valuation.")
      : (ro ? "Bună ziua! Vreau să închiriez o proprietate și aș dori detalii despre intermediere." : "Hello! I want to rent out a property and would like brokerage details.");
    window.open(`https://wa.me/40799069256?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleWhatsApp = () => {
    const msg = encodeURIComponent(
      lang === "ro"
        ? "Bună ziua! Sunt interesat de pachetele de administrare și aș dori o evaluare gratuită."
        : "Hello! I'm interested in the management packages and would like a free evaluation."
    );
    window.open(`https://wa.me/40799069256?text=${msg}`, '_blank', 'noopener,noreferrer');
  };

  const seo = {
    ro: {
      title: "Prețuri Administrare Apartamente Timișoara | RealTrust",
      description: "Administrare Timișoara: Starter 15%, Esențial 18%, Standard 20%, Premium 25%, toate + TVA din încasările nete Booking/Airbnb. Utilități la proprietar.",
    },
    en: {
      title: "Apartment Management Pricing Timișoara | RealTrust",
      description: "Timișoara management: Starter 15%, Essential 18%, Standard 20%, Premium 25%, all + VAT on net Booking/Airbnb receipts. Utilities are owner costs.",
    },
  };

  const s = seo[lang];
  const breadcrumbs = [{ label: lang === "ro" ? "Prețuri" : "Pricing" }];

  const pricingFaqItems = {
    ro: [
    {
      question: "Ce costuri implică administrarea unui imobil în Timișoara?",
      answer: "Comisionul se aplică din încasările nete din cazare (ce virează efectiv Booking/Airbnb), fără taxa de curățenie și lenjerie: Starter 15%, Esențial 18%, Standard 20%, Premium 25%, toate + TVA. Utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului. Serviciile incluse depind de pachet; menajul este suportat de oaspete ca taxă separată, în afara încasărilor din cazare și a bazei comisionului.",
    },
    {
      question: "Care este tariful de administrare proprietăți în Timișoara?",
      answer: "Tariful este 15–25% + TVA din încasările nete din cazare (ce virează efectiv Booking/Airbnb), fără taxa de curățenie și lenjerie. Exemplu ilustrativ: 1.800 € brut − 270 € canale = 1.530 € încasări nete. Standard 20%: 306 € + TVA; utilități proprietar: 120 €; venit rămas: 1.104 €, înainte de TVA pe comision, impozite și alte costuri. Premium 25%: 382,50 € + TVA; venit rămas: 1.027,50 € înainte de TVA. Ocupare anuală 65–75%, implicit 70% în calculatoare.",
    },
    {
      question: "Care sunt pachetele de administrare regim hotelier disponibile?",
      answer: "Oferim 4 pachete: Starter 15%, Esențial 18%, Standard 20% și Premium 25%, toate + TVA din încasările nete Booking/Airbnb. Premium include toate serviciile Standard, manager dedicat proprietate și analiză de randament cu optimizare avansată. Utilitățile sunt costuri ale proprietarului; menajul este separat.",
    },
    {
      question: "Administrați apartamente în zone cu cerere ridicată (Continental, Hella, Piața 700)?",
      answer: "Da. Avem expertiză specifică pe zonele cu cerere business: apartamente lângă Continental Timișoara (Calea Aradului), cazare lângă Hella Timișoara (Ghiroda/Aeroport) și închirieri Piața 700 (ultracentral, lângă Iulius Town). Aceste zone generează ocupare suplimentară din business travel — ideal pentru pachetele Standard și Premium.",
    },
    {
      question: "Sunt prețurile pachetelor negociabile sau există costuri de setup?",
      answer: `Comisioanele sunt fixe, transparente și aceleași pentru toți proprietarii — nu negociem cu unii și ascundem la alții. Ce include setup-ul în comision depinde de pachet, cu o regulă comună: la toate pachetele (Starter 15%, Esențial 18%, Standard 20%, Premium 25%), fotografiile profesionale se plătesc 50% de proprietar și 50% de RealTrust — nu sunt niciodată incluse integral în comision și nici suportate integral de proprietar. Starter 15% acoperă listarea pe Airbnb & Booking.com, check-in standard și raport financiar lunar, fără smart lock și fără listarea pe 10+ canale; Esențial 18% adaugă coordonarea curățeniei între sejururi; Standard 20% și Premium 25% includ în comision self check-in 24/7 cu smart lock și listarea pe 10+ canale premium. Contract de 12 luni în total: primele 90 de zile perioadă inițială de lansare, apoi 9 luni, cu prelungire automată pentru perioade de 12 luni. Perioada de lansare nu este o perioadă de probă. Preaviz scris 30 de zile. În primele 90 de zile: 250 EUR + TVA, sumă fixă care recuperează costurile de lansare suportate efectiv (configurare listări, fotografii, onboarding), nu o penalitate; nu se datorează la culpa RealTrust, la neîndeplinirea repetată a angajamentelor, la forță majoră de peste 60 de zile, la vânzarea dovedită a apartamentului sau la neprelungirea la termen. După 90 de zile: denunțare fără nicio taxă de ieșire. Neprelungirea notificată cu cel puțin 30 de zile înainte nu atrage nicio taxă. Fotografii profesionale: ${professionalPhotoPricingText("ro")} Starter 15%: ${ownerPackageSummary.ro.starter} Esențial 18%: ${ownerPackageSummary.ro.essential} Standard 20%: ${ownerPackageSummary.ro.standard} Premium 25%: ${ownerPackageSummary.ro.premium} ${guestServiceText.ro}.`,
    },
    ],
    en: [
      {
        question: "What costs are involved in managing a property in Timișoara?",
        answer: "Commission applies to net receipts (actual Booking/Airbnb payout): Starter 15%, Essential 18%, Standard 20%, Premium 25%, all + VAT. Owner utilities do not reduce the fee base. Included services depend on the package; cleaning is guest-paid separately, outside accommodation revenue and the commission base.",
      },
      {
        question: "What is the property management fee in Timișoara?",
        answer: "The fee is 15–25% + VAT of net accommodation receipts (actual Booking/Airbnb payout), excluding cleaning and linen fees. Illustrative example: €1,800 gross − €270 channels = €1,530 net receipts. Standard 20%: €306 + VAT; owner utilities: €120; remaining income: €1,104, before VAT on the commission, taxes and other costs. Premium 25%: €382.50 + VAT; remaining income: €1,027.50 before VAT. Annual occupancy 65–75%, default 70% in the calculators.",
      },
      {
        question: "What short-term rental management packages are available?",
        answer: "We offer 4 packages: Starter 15%, Essential 18%, Standard 20% and Premium 25%, all + VAT of net Booking/Airbnb receipts. Premium includes all Standard services, a dedicated property manager and yield analysis with advanced optimization. Utilities are owner costs; cleaning is separate.",
      },
      {
        question: "Do you manage apartments in high-demand areas (Continental, Hella, Piața 700)?",
        answer: "Yes. We have specific expertise in areas with corporate demand: apartments near Continental Timișoara (Calea Aradului), accommodation near Hella Timișoara (Ghiroda/Airport), and rentals in Piața 700 (downtown core, near Iulius Town). These areas drive extra occupancy from business travel — ideal for our Standard and Premium packages.",
      },
      {
        question: "Are package prices negotiable or are there setup costs?",
        answer: `Commissions are fixed, transparent, and identical for all owners — we don't negotiate with some and hide from others. What the setup includes in the commission depends on the package, with one common rule: for all packages (Starter 15%, Essential 18%, Standard 20%, Premium 25%), professional photos are paid 50% by the owner and 50% by RealTrust — they are never fully included in the commission and never fully at the owner's cost. Starter 15% covers listing on Airbnb & Booking.com, standard check-in and a monthly financial report, without a smart lock or listing on 10+ channels; Essential 18% adds cleaning coordination between stays; Standard 20% and Premium 25% include 24/7 self check-in with a smart lock and listing on 10+ premium channels in the commission. 12-month contract in total: the first 90 days are the initial launch period, followed by 9 months, with automatic renewal for 12-month periods. The launch period is not a trial period. 30 days' written notice. During the first 90 days: EUR 250 + VAT, a fixed sum recovering the launch costs actually incurred (listing setup, photos, onboarding), not a penalty; it is not due in case of RealTrust's fault, repeated failure to meet its commitments, force majeure lasting over 60 days, a proven sale of the apartment or timely non-renewal. After 90 days: termination with no exit fee. Non-renewal notified at least 30 days in advance carries no fee. Professional photography: ${professionalPhotoPricingText("en")} Starter 15%: ${ownerPackageSummary.en.starter} Essential 18%: ${ownerPackageSummary.en.essential} Standard 20%: ${ownerPackageSummary.en.standard} Premium 25%: ${ownerPackageSummary.en.premium} ${guestServiceText.en}.`,
      },
    ],
  }[lang];

  useRegisterFAQs("preturi-administrare", pricingFaqItems);

  const BASE_URL = "https://realtrust.ro";

  const realEstateAgentSchema = {
    ...REAL_ESTATE_AGENT_SCHEMA,
    "@type": ["RealEstateAgent", "LocalBusiness"],
    "url": `${BASE_URL}/preturi`,
    "priceRange": "15%–25% + TVA din încasările nete Booking/Airbnb",
  };

  // alias used by servicePriceSchema.provider below
  const PRETURI_ORG_ID = REAL_ESTATE_AGENT_SCHEMA["@id"];

  const servicePriceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    "serviceType": lang === "ro" ? "Administrare apartamente regim hotelier" : "Short-term rental property management",
    "name": lang === "ro" ? "Tarife administrare imobiliare Timișoara" : "Property management pricing Timișoara",
    "provider": { "@id": PRETURI_ORG_ID },
    "areaServed": { "@type": "City", "name": "Timișoara" },
    "offers": pkgs.map((p) => ({
      "@type": "Offer",
      "name": p.name,
      "description": `${p.tagline}. ${p.commission} ${p.commissionNote}. ${lang === "ro" ? "Utilitățile sunt costuri ale proprietarului, fără reducerea bazei comisionului." : "Owner utilities do not reduce the commission base."}`,
      "priceSpecification": {
        "@type": "UnitPriceSpecification",
        "unitText": `${p.commission} ${p.commissionNote}`,
        "valueAddedTaxIncluded": false,
        "description": `${p.commission} ${p.commissionNote}`,
      },
    })),
  };

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title={s.title}
        description={s.description}
        url={`${BASE_URL}/preturi`}
        breadcrumbItems={[
          { name: "Acasă", url: BASE_URL },
          { name: "Prețuri", url: `${BASE_URL}/preturi` },
        ]}
        jsonLd={[realEstateAgentSchema, servicePriceSchema]}
      />
      <Header />

      {/* Hero */}
      <section className="relative pt-40 pb-16 bg-gradient-to-b from-blue-950/60 via-blue-900/20 to-background overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,hsl(45_93%_58%/0.08),transparent_70%)]" />
        <div
          ref={heroRef}
          className={`container mx-auto px-6 relative z-10 transition-all duration-1000 ${heroVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-12"}`}
        >
          <div className="container mx-auto px-6 mb-4">
            <PageBreadcrumb items={breadcrumbs} />
          </div>
          <div className="text-center max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-900/40 border border-amber-500/30 mb-6">
              <Zap className="w-4 h-4 text-amber-400" />
              <span className="text-sm font-medium text-amber-300">
                {lang === "ro" ? "Comision transparent, fără surprize" : "Transparent commission, no surprises"}
              </span>
            </div>
            <h1 className="text-4xl md:text-5xl font-serif font-bold text-foreground mb-4">
              {lang === "ro" ? (
                <>Prețuri & Servicii de <span className="text-gradient-gold">Administrare Proprietăți Timișoara</span></>
              ) : (
                <>Pricing & <span className="text-gradient-gold">Property Management Timișoara</span></>
              )}
            </h1>
            <p className="text-base font-semibold text-amber-400 mb-2 tracking-wide">
              {lang === "ro" ? "— Tarife administrare imobiliare Timișoara, transparente —" : "— Transparent property management Timișoara pricing —"}
            </p>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              {lang === "ro"
                ? "Alege pachetul potrivit proprietății tale. Solicită o ofertă preț administrare apartament personalizată — serviciile incluse depind de pachet, iar fotografiile se plătesc separat 50/50, fără taxe ascunse. Servicii disponibile și în engleză pentru investitori internaționali (property management Timișoara)."
                : "Choose the right package for your property. Request a custom pricing offer — included services depend on the package and photography is paid separately 50/50, no hidden fees. Services available in English for international investors."}
            </p>

            {/* Table of Contents */}
            <nav aria-label={lang === "ro" ? "Cuprins pagină" : "Page contents"} className="mt-8 p-4 bg-muted/30 border rounded-xl text-left">
              <p className="text-sm font-semibold mb-2">{lang === "ro" ? "Sari direct la:" : "Jump to:"}</p>
              <ul className="grid sm:grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <li><a href="#pachete" className="text-primary hover:underline">{lang === "ro" ? "💼 Pachete & Comisioane" : "💼 Packages & Commissions"}</a></li>
                <li><a href="#alte-servicii" className="text-primary hover:underline">{lang === "ro" ? "🏠 Alte servicii (vânzări, închirieri)" : "🏠 Other services"}</a></li>
                <li><a href="#zone-business" className="text-primary hover:underline">{lang === "ro" ? "🏢 Zone business (Continental, Hella)" : "🏢 Business areas"}</a></li>
                <li><a href="#garantii" className="text-primary hover:underline">{lang === "ro" ? "🛡️ Garanțiile noastre" : "🛡️ Our guarantees"}</a></li>
                <li><a href="#evaluare" className="text-primary hover:underline">{lang === "ro" ? "📊 Evaluare gratuită" : "📊 Free evaluation"}</a></li>
                <li><a href="#faq" className="text-primary hover:underline">{lang === "ro" ? "❓ Întrebări frecvente" : "❓ FAQ"}</a></li>
              </ul>
            </nav>
          </div>
        </div>
      </section>

      {/* Pricing Cards */}
      <section id="pachete" className="py-16 px-6 scroll-mt-24">
        <div className="container mx-auto max-w-6xl">
          <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid w-full max-w-2xl mx-auto grid-cols-2 h-auto mb-10 p-1">
            <TabsTrigger value="administrare" className="min-h-12 whitespace-normal text-sm">{lang === "ro" ? "Administrare Regim Hotelier" : "Short-Term Rental Management"}</TabsTrigger>
            <TabsTrigger value="intermediere" className="min-h-12 whitespace-normal text-sm">{lang === "ro" ? "Intermediere Imobiliară Clasică" : "Classic Real Estate Brokerage"}</TabsTrigger>
          </TabsList>
          <TabsContent value="administrare">
          <p className="mb-6 text-sm text-muted-foreground">{lang === "ro" ? "Fotografii profesionale: " : "Professional photography: "}{professionalPhotoPricingText(lang)}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {pkgs.map((pkg) => {
              const Icon = pkg.icon;
              return (
                <div
                  key={pkg.id}
                  className={`relative rounded-2xl border p-6 flex flex-col transition-all duration-300 hover:-translate-y-1 hover:shadow-xl ${
                    pkg.highlight
                      ? "border-amber-500/60 bg-gradient-to-b from-blue-950/40 to-card shadow-lg shadow-amber-500/10"
                      : "border-border bg-card"
                  }`}
                >
                  {pkg.highlight && (
                    <div className="absolute -top-4 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-blue-950 text-xs font-bold shadow-lg whitespace-nowrap">
                      ⭐ {lang === "ro" ? "Cel mai ales" : "Most chosen"}
                    </div>
                  )}

                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${pkg.highlight ? "bg-amber-500/20" : "bg-primary/10"}`}>
                    <Icon className={`w-6 h-6 ${pkg.highlight ? "text-amber-400" : "text-primary"}`} />
                  </div>

                  <h2 className="text-xl font-serif font-bold text-foreground">{pkg.name}</h2>
                  <p className="text-sm text-muted-foreground mb-4">{pkg.tagline}</p>

                  <div className="mb-6">
                    <span className={`text-5xl font-serif font-bold ${pkg.highlight ? "text-gradient-gold" : "text-foreground"}`}>
                      {pkg.commission.split(" + ")[0]}
                    </span>
                    <span className="ml-2 text-sm font-semibold text-muted-foreground">+ {lang === "ro" ? "TVA" : "VAT"}</span>
                    <p className="text-sm text-muted-foreground mt-1">{pkg.commissionNote}</p>
                  </div>

                  <ul className="space-y-3 flex-1 mb-8">
                    {pkg.features.map((f, i) => (
                      <li key={i} className="flex items-start gap-3">
                        {f.included ? (
                          <CheckCircle2 className={`w-4 h-4 mt-0.5 shrink-0 ${pkg.highlight ? "text-amber-400" : "text-primary"}`} />
                        ) : (
                          <X className="w-4 h-4 mt-0.5 shrink-0 text-muted-foreground/40" />
                        )}
                        <span className={`text-sm ${f.included ? "text-foreground" : "text-muted-foreground/50"}`}>{f.text}</span>
                      </li>
                    ))}
                  </ul>

                  <Button
                    variant={pkg.highlight ? "hero" : "heroOutline"}
                    size="lg"
                    className={`w-full ${pkg.highlight ? "bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-blue-950 font-bold border-0" : ""}`}
                    onClick={handleWhatsApp}
                  >
                    <MessageCircle className="w-4 h-4 mr-2" />
                    {pkg.cta}
                  </Button>
                </div>
              );
            })}
          </div>

          {/* Note */}
          <p className="text-center text-sm text-muted-foreground mt-8">
            {lang === "ro"
              ? "* Comisioane + TVA din încasările nete din cazare (ce virează efectiv Booking/Airbnb), fără taxa de curățenie și lenjerie. Utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului; menaj separat. Cifrele din estimări nu includ TVA pe comision. Fără încasări, nu se percepe comision."
              : "* Commissions + VAT of net accommodation receipts (actual Booking/Airbnb payout), excluding cleaning and linen fees. Owner utilities do not reduce the commission base; cleaning is separate. Estimates exclude VAT on the fee. No receipts, no commission."}
          </p>
          </TabsContent>
          <TabsContent value="intermediere">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-4xl mx-auto">
              <div className="rounded-2xl border border-border bg-card p-6 flex flex-col">
                <h2 className="text-xl font-serif font-bold text-foreground">{lang === "ro" ? "Vânzări" : "Sales"}</h2>
                <p className="text-sm text-muted-foreground mb-4">{lang === "ro" ? "Intermediere la vânzarea proprietății tale" : "Brokerage for selling your property"}</p>
                <span className="text-5xl font-serif font-bold text-foreground">{BROKERAGE_FEES.sale.commission}</span>
                <p className="text-sm text-muted-foreground mt-1 mb-4">{lang === "ro" ? "comision, plătit doar la rezultat" : "commission, paid only on success"}</p>
                <p className="flex items-center gap-2 text-sm text-foreground mb-8 flex-1"><CheckCircle2 className="w-4 h-4 text-primary shrink-0" />{lang === "ro" ? "Evaluare: " : "Valuation: "}<strong>{BROKERAGE_FEES.sale.evaluation}</strong></p>
                <div className="flex flex-col gap-3">
                  <Button asChild variant="hero" size="lg" className="w-full"><Link to="/evaluare-gratuita">{lang === "ro" ? "Cere evaluarea gratuită" : "Request free valuation"} <ArrowRight className="w-4 h-4 ml-2" /></Link></Button>
                  <Button variant="heroOutline" size="lg" className="w-full" onClick={() => handleBrokerageWhatsApp("sale")}><MessageCircle className="w-4 h-4 mr-2" />WhatsApp</Button>
                </div>
              </div>
              <div className="rounded-2xl border border-border bg-card p-6 flex flex-col">
                <h2 className="text-xl font-serif font-bold text-foreground">{lang === "ro" ? "Închirieri" : "Rentals"}</h2>
                <p className="text-sm text-muted-foreground mb-4">{lang === "ro" ? "Găsim chiriașul potrivit pentru proprietatea ta" : "We find the right tenant for your property"}</p>
                <span className="text-5xl font-serif font-bold text-foreground">{BROKERAGE_FEES.rent.commission}</span>
                <p className="text-sm text-muted-foreground mt-1 mb-8 flex-1">{lang === "ro" ? "din prima chirie" : "of the first month's rent"}</p>
                <Button variant="heroOutline" size="lg" className="w-full" onClick={() => handleBrokerageWhatsApp("rent")}><MessageCircle className="w-4 h-4 mr-2" />{lang === "ro" ? "Discută pe WhatsApp" : "Chat on WhatsApp"}</Button>
              </div>
            </div>
          </TabsContent>
          </Tabs>
        </div>
      </section>

      {/* Other Services */}
      <section id="alte-servicii" className="py-16 bg-muted/20 scroll-mt-24">
        <div className="container mx-auto px-6 max-w-5xl">
          <h2 className="text-2xl md:text-3xl font-serif font-bold text-center text-foreground mb-4">
            {lang === "ro" ? "Alte servicii" : "Other services"}
          </h2>
          <p className="text-center text-muted-foreground mb-10 max-w-2xl mx-auto">
            {lang === "ro"
              ? "Pe lângă administrarea în regim hotelier, oferim și următoarele servicii:"
              : "In addition to short-term rental management, we also offer:"}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                emoji: "🏠",
                title: lang === "ro" ? "Intermediere tranzacții imobiliare" : "Real estate brokerage",
                commission: "2–4%",
                note: lang === "ro" ? "din valoarea tranzacției" : "of transaction value",
                services: [] as string[],
              },
              {
                emoji: "🔑",
                title: lang === "ro" ? "Administrare închiriere normală (termen mediu & lung)" : "Long-term rental management (mid & long-term)",
                commission: lang === "ro" ? "10% + TVA" : "10% + VAT",
                note: lang === "ro" ? "/lună, din chiria încasată — distinct de pachetele de regim hotelier 15/18/20/25% + TVA" : "/month, of collected rent — separate from the 15/18/20/25% + VAT short-term rental packages",
                services: lang === "ro"
                  ? ["Colectarea chiriei", "Relația cu chiriașul", "Coordonarea mentenanței", "Raportare financiară lunară", "Verificarea plăților: chirie, utilități, cheltuieli asociație", "Raportul reparațiilor necesare", "Găsirea chiriașului: 50–100% din chirie, intermediere separată", "Durată minim 1 an; ieșire posibilă la vânzarea imobilului, cu preluarea contractelor de noul proprietar"]
                  : ["Rent collection", "Tenant relations", "Maintenance coordination", "Monthly financial reporting", "Payment checks: rent, utilities, association fees", "Necessary-repairs report", "Finding the tenant: 50–100% of the rent, separate brokerage", "Minimum 1-year term; exit possible on sale of the property, with the new owner taking over the contracts"],
              },
              {
                emoji: "📋",
                title: lang === "ro" ? "Serviciu de închiriere" : "Leasing service",
                commission: "50–100%",
                note: lang === "ro" ? "din valoarea unei chirii lunare" : "of one month's rent value",
                services: [] as string[],
              },
            ].map((svc, i) => (
              <div key={i} className="bg-card border border-border rounded-xl p-6 text-center hover:border-primary/30 transition-colors">
                <div className="text-3xl mb-3">{svc.emoji}</div>
                <h3 className="font-semibold text-foreground mb-2">{svc.title}</h3>
                <span className="text-2xl font-serif font-bold text-gradient-gold">{svc.commission}</span>
                <p className="text-sm text-muted-foreground mt-1">{svc.note}</p>
                {svc.services.length > 0 && (
                  <ul className="mt-4 space-y-1.5 text-left text-sm text-foreground">
                    {svc.services.map((s) => (
                      <li key={s} className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-primary shrink-0" />{s}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Business / Industrial Areas — Continental, Hella, Draxlmaier */}
      <section id="zone-business" className="py-16 bg-background scroll-mt-24">
        <div className="container mx-auto px-6 max-w-4xl">
          <h2 className="text-2xl md:text-3xl font-serif font-bold text-center text-foreground mb-4">
            {lang === "ro" ? "Apartamente pentru Angajați Corporate — Zone Industriale Timișoara" : "Apartments for Corporate Employees — Timișoara Industrial Areas"}
          </h2>
          <p className="text-center text-muted-foreground max-w-2xl mx-auto mb-8">
            {lang === "ro"
              ? "Administrăm apartamente cu cerere ridicată din partea angajaților marilor corporații din Timișoara — segment cheie pentru închirieri pe termen lung și mediu."
              : "We manage apartments with strong demand from major corporate employers in Timișoara — a key segment for long- and mid-term rentals."}
          </p>
          <div className="grid sm:grid-cols-3 gap-4 text-sm">
            <div className="p-5 bg-card border rounded-xl">
              <h3 className="font-semibold text-foreground mb-1">{lang === "ro" ? "Închirieri lângă Continental Timișoara" : "Rentals near Continental Timișoara"}</h3>
              <p className="text-muted-foreground">{lang === "ro" ? "Calea Aradului, Ghiroda — 5–15 min de fabrica Continental." : "Calea Aradului, Ghiroda — 5–15 min from the Continental plant."}</p>
            </div>
            <div className="p-5 bg-card border rounded-xl">
              <h3 className="font-semibold text-foreground mb-1">{lang === "ro" ? "Apartamente aproape de Hella" : "Apartments near Hella"}</h3>
              <p className="text-muted-foreground">{lang === "ro" ? "Zona Aeroport / Ghiroda — convenabil pentru R&D Hella." : "Airport / Ghiroda area — convenient for Hella R&D staff."}</p>
            </div>
            <div className="p-5 bg-card border rounded-xl">
              <h3 className="font-semibold text-foreground mb-1">{lang === "ro" ? "Cazare lângă Draxlmaier" : "Stays near Draxlmaier"}</h3>
              <p className="text-muted-foreground">{lang === "ro" ? "Pol industrial est — chiriași stabili pe termen lung." : "Eastern industrial pole — stable long-term tenants."}</p>
            </div>
          </div>
          <p className="text-center text-xs text-muted-foreground mt-6">
            {lang === "ro"
              ? "Solicită o ofertă preț administrare apartament personalizată pentru zona ta — răspundem în 24h."
              : "Request a custom apartment management pricing offer for your area — we reply within 24h."}
          </p>
        </div>
      </section>

      {/* Guarantees */}
      <section id="garantii" className="py-16 bg-muted/30 scroll-mt-24">
        <div className="container mx-auto px-6 max-w-5xl">
          <h2 className="text-2xl md:text-3xl font-serif font-bold text-center text-foreground mb-10">
            {lang === "ro" ? "Garanțiile noastre" : "Our guarantees"}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {guar.map((g, i) => (
              <div key={i} className="bg-card border border-border rounded-xl p-6 text-center hover:border-primary/30 transition-colors">
                <div className="text-3xl mb-3">{g.icon}</div>
                <h3 className="font-semibold text-foreground mb-2">{g.title}</h3>
                <p className="text-sm text-muted-foreground">{g.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section id="evaluare" className="py-20 bg-gradient-to-r from-primary/10 via-primary/5 to-primary/10 scroll-mt-24">
        <div className="container mx-auto px-6 text-center max-w-2xl">
          <h2 className="text-3xl font-serif font-bold text-foreground mb-4">
            {lang === "ro" ? "Evaluare gratuită pentru proprietatea ta" : "Free evaluation for your property"}
          </h2>
          <p className="text-muted-foreground mb-8">
            {lang === "ro"
              ? "Îți spunem în 24h ce randament poți obține și ce pachet ți se potrivește cel mai bine."
              : "We'll tell you in 24h what yield you can achieve and which package suits you best."}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button variant="hero" size="xl" onClick={handleWhatsApp} className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-blue-950 font-bold border-0">
              <MessageCircle className="w-5 h-5 mr-2" />
              WhatsApp
            </Button>
            <Button asChild variant="heroOutline" size="xl">
              <Link to="/pentru-proprietari">
                {lang === "ro" ? "Vezi serviciile pentru proprietari" : "View owner services"}
                <ArrowRight className="w-5 h-5 ml-2" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* FAQ — pricing & costs */}
      <section id="faq" className="py-16 bg-background scroll-mt-24">
        <div className="container mx-auto px-6 max-w-3xl">
          <div className="flex items-center gap-2 mb-6">
            <HelpCircle className="w-5 h-5 text-primary" />
            <h2 className="text-2xl md:text-3xl font-serif font-semibold text-foreground">
              {lang === "ro" ? "Întrebări frecvente — costuri & pachete" : "FAQ — costs & packages"}
            </h2>
          </div>
          <Accordion type="single" collapsible className="rounded-2xl border border-border bg-card px-6">
            {pricingFaqItems.map((item, idx) => (
              <AccordionItem key={idx} value={`pricing-faq-${idx}`} className="last:border-b-0">
                <AccordionTrigger className="text-left text-foreground">{item.question}</AccordionTrigger>
                <AccordionContent className="text-muted-foreground">{item.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      <Suspense fallback={null}><PageSeoGuide path="/preturi" /></Suspense>
      <Footer />
      <GlobalConversionWidgets />
      <BackToTop />
    </div>
  );
};

export default Preturi;
