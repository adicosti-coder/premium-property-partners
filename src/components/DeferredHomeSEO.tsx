import { Helmet } from "react-helmet-async";
import { BRAND } from "@/lib/orgIdentity";
import { generateHomepageSchemas, generateSpeakableSchema } from "@/utils/schemaGenerators";

import { useRegisterFAQs } from "@/hooks/useFAQSchema";
import { GUEST_REPUTATION } from "@/lib/businessFacts";
import { enrichLodgingBusinessSchema } from "@/utils/lodgingSchema";

const DeferredHomeSEO = ({ language }: { language: string }) => {
  const homepageFaqItems = [
    { question: language === "ro" ? "Care este profitul real pe care îl pot obține din apartamentul meu?" : "What is the real profit I can get from my apartment?",
      answer: language === "ro" ? "Estimăm veniturile pe baza datelor de piață actuale, unde un preț mediu pe noapte (ADR) este de aproximativ 55€, cu o rată de ocupare medie de 65%." : "We estimate revenues based on current market data, where the average nightly rate (ADR) is approximately €55, with an average occupancy rate of 65%." },
    { question: language === "ro" ? "Ce servicii sunt incluse în comisionul de management?" : "What services are included in the management fee?",
      answer: language === "ro" ? "Oferim un pachet complet care include administrarea rezervărilor pe toate platformele (Airbnb, Booking), comunicarea cu oaspeții și coordonarea curățeniei." : "We offer a complete package that includes booking management across all platforms (Airbnb, Booking), guest communication, and cleaning coordination." },
    { question: language === "ro" ? "Cum asigurați transparența veniturilor și a costurilor?" : "How do you ensure transparency of revenues and costs?",
      answer: language === "ro" ? "Proprietarii primesc rapoarte lunare detaliate, unde comisioanele sunt explicate clar (15–25% + TVA comision management + 15-23% comision platforme)." : "Owners receive detailed monthly reports, where commissions are clearly explained (15–25% + VAT management fee + 15-23% platform fee)." },
    { question: language === "ro" ? "Cât durează procesul de administrare a unui apartament în regim hotelier?" : "How long does the process of managing an apartment in hotel regime take?",
      answer: language === "ro" ? "Onboarding-ul complet durează 7-14 zile: evaluare proprietate, fotografie profesională, listare pe Booking & Airbnb, configurare sistem de check-in. Apoi administrarea este continuă și 100% gestionată de echipa RealTrust." : "Full onboarding takes 7-14 days: property evaluation, professional photography, listing on Booking & Airbnb, check-in system setup. Then management is continuous and 100% handled by the RealTrust team." },
    { question: language === "ro" ? "Care sunt costurile reale de administrare a unui apartament în regim hotelier Timișoara?" : "What are the real costs of managing a hotel-regime apartment in Timișoara?",
      answer: language === "ro" ? "Costurile sunt transparente: 15–25% + TVA comision management RealTrust + 15-23% comision platforme (Booking, Airbnb) + curățenie (35-50€/sejur, recuperată de la oaspete). Fără costuri ascunse, fără taxă de setup." : "Costs are transparent: 15–25% + VAT RealTrust management fee + 15-23% platform fees (Booking, Airbnb) + cleaning (€35-50/stay, recovered from guest). No hidden costs, no setup fee." },
    { question: language === "ro" ? "Ce cartiere din Timișoara sunt cele mai profitabile pentru investiții imobiliare?" : "Which neighborhoods in Timișoara are most profitable for real estate investments?",
      answer: language === "ro" ? "Cele mai profitabile cartiere pentru regim hotelier sunt: Cetate / Centrul Vechi (ocupare anuală asumată 65–75%), Complex Studențesc (cerere constantă de la UVT, UPT, UMF) și Iosefin (mix turism + business). Randament net estimat 6,5–9,4% pe an." : "The most profitable neighborhoods for hotel regime are: Cetate / Old Town (65–75% assumed annual occupancy), Complex Studențesc (constant demand from UVT, UPT, UMF) and Iosefin (tourism + business mix). Estimated net yield 6.5–9.4% per year." },
    { question: language === "ro" ? "Care sunt prețurile apartamentelor noi din Timișoara în 2026?" : "What are the prices of new apartments in Timișoara in 2026?",
      answer: language === "ro" ? "Apartamente noi Timișoara prețuri 2026: garsoniere de la 65.000€, 2 camere între 95.000–145.000€, 3 camere între 140.000–220.000€. Ansamblurile premium (Openville, Take Ionescu) pornesc de la 1.800€/mp, iar zonele emergente (Calea Aradului, Girocului) de la 1.400€/mp." : "New apartment prices in Timișoara 2026: studios from €65,000, 2-room from €95,000–145,000, 3-room from €140,000–220,000. Premium developments (Openville, Take Ionescu) start at €1,800/sqm, emerging areas (Calea Aradului, Girocului) from €1,400/sqm." },
    { question: language === "ro" ? "Ce păreri au clienții despre agenția imobiliară RealTrust Timișoara?" : "What do clients say about RealTrust real estate agency Timișoara?",
      answer: language === "ro" ? `Agenție imobiliară Timișoara păreri RealTrust: scor ${String(GUEST_REPUTATION.ratingValue).replace(".", ",")}/10 pe Booking.com din peste ${GUEST_REPUTATION.reviewCount} de recenzii verificate. Clienții apreciază transparența comisioanelor, comunicarea promptă și rezultatele financiare predictibile pentru proprietari.` : `RealTrust real estate agency Timișoara reviews: ${GUEST_REPUTATION.ratingValue}/10 score on Booking.com from over ${GUEST_REPUTATION.reviewCount} verified reviews. Clients value commission transparency, prompt communication and predictable financial results for owners.` },
    { question: language === "ro" ? "Aveți apartamente de închiriat aproape de UPT Politehnica Timișoara?" : "Do you have apartments for rent near UPT Politehnica Timișoara?",
      answer: language === "ro" ? "Da — apartamente de închiriat lângă UPT Timișoara în Complex Studențesc, la 3-7 minute pe jos de Politehnica Timișoara, UVT și UMF. Garsoniere de la 280€/lună, 2 camere 380-550€/lună, contracte pe an universitar pentru studenți români și Erasmus." : "Yes — apartments for rent near UPT Timișoara in Complex Studențesc, 3-7 min walk from Politehnica, UVT and UMF. Studios from €280/month, 2-room €380-550/month, academic year contracts for Romanian and Erasmus students." },
  ];

  // Register FAQ items via centralized context instead of inline FAQPage schema
  useRegisterFAQs("homepage", homepageFaqItems);

  const speakableSchema = generateSpeakableSchema("RealTrust", "https://realtrust.ro", [".page-summary", "h1", "h2", ".faq-section"]);
  const homepageSchemas = [...generateHomepageSchemas(), speakableSchema];

  enrichLodgingBusinessSchema(homepageSchemas, BRAND.sameAs);

  // RealEstateAgent & Organization schemas are now injected globally by
  // SEOHead.tsx on every page. DeferredHomeSEO only injects homepage-specific
  // schemas (aggregate rating, FAQ, speakable, WebSite SearchAction).
  const allSchemas = [...homepageSchemas];


  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(allSchemas)}</script>
    </Helmet>
  );
};

export default DeferredHomeSEO;
