import SEOHead from "@/components/SEOHead";
import PageBreadcrumb from "@/components/PageBreadcrumb";
import UnifiedCalculator from "@/components/UnifiedCalculator";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useRegisterFAQs } from "@/hooks/useFAQSchema";
import { REAL_ESTATE_AGENT_REF, FINANCIAL_SERVICE_SCHEMA } from "@/lib/orgIdentity";
import { Link } from "react-router-dom";
import { Coins, Home, Wrench, Receipt, BedDouble, TrendingUp, Wallet, BookOpen, HelpCircle } from "lucide-react";
import { lazy, Suspense } from "react";
import { GUEST_SCORE_RO } from "@/lib/businessFacts";
import { useLazyVisible } from "@/hooks/useLazyVisible";
import { CALCULATOR_PAGE_INTRO } from "@/lib/calculatorPageIntro";
const Header = lazy(() => import("@/components/Header"));
const Footer = lazy(() => import("@/components/Footer"));
const BackToTop = lazy(() => import("@/components/BackToTop"));
const PageSeoGuide = lazy(() => import("@/components/PageSeoGuide"));

const GlobalConversionWidgets = lazy(() => import("@/components/GlobalConversionWidgets"));

const CalculatorROI = () => {
  const [footerRef, footerVisible] = useLazyVisible("400px");
  const breadcrumbItems = [
    { label: "Acasă", href: "/" },
    { label: "Calculator de randament imobiliar" },
  ];

  const tocItems = [
    { id: "calculator", label: "Calculator" },
    { id: "achizitie", label: "Costuri achiziție" },
    { id: "venituri", label: "Venituri" },
    { id: "operationale", label: "Costuri operaționale" },
    { id: "taxe", label: "Taxe & impozite" },
    { id: "ocupare", label: "Rata de ocupare" },
    { id: "cashflow", label: "Cash flow & amortizare" },
    { id: "glosar", label: "Glosar" },
    { id: "faq", label: "FAQ" },
  ];

  const faqItems = [
    {
      question: "Ce randament (ROI) este considerat bun pentru o investiție imobiliară în Timișoara?",
      answer: "Pentru chirie clasică în Timișoara, un randament net de 6-8% este considerat solid. În regim hotelier administrat de RealTrust, randamentul net estimat este între 6,5% și 9,4% pe an, calculat pe ipoteze publice (ocupare 70%, costuri și taxe).",
    },
    {
      question: "Cum afectează impozitul pe proprietate randamentul?",
      answer: "Impozitul anual local pentru un apartament în Timișoara variază între 0,08% și 0,2% din valoarea impozabilă. Pentru un apartament de 80.000€, costul anual este 80-160€ — un impact de aproximativ 0,1-0,2% pe randament net, deja inclus în calcul.",
    },
    {
      question: "Care este diferența între randament și cash flow?",
      answer: "Randament măsoară randamentul anual ca procent din investiția totală (de ex. 6,5–9,4%). Cash flow-ul este venitul net lunar sau anual disponibil după toate costurile. O proprietate poate avea randament bun și cash flow mai mic dacă există rată ipotecară.",
    },
    {
      question: "În cât timp se amortizează o investiție imobiliară?",
      answer: "La un randament net între 6,5% și 9,4%, recuperarea capitalului propriu se face în aproximativ 10–15 ani. Aprecierea proprietății, dacă există, este un câștig de capital separat și nu este inclusă în randamentul net estimat.",
    },
    {
      question: "Ce costuri operaționale sunt incluse în calcul?",
      answer: "Calculatorul instant folosește canale estimate 15%, utilități proprietar estimate 120 €/lună și administrare Standard 20% + TVA din încasările nete (ce virează efectiv Booking/Airbnb). Utilitățile nu reduc baza comisionului. Menajul separat este suportat de oaspete; venitul net include impozitul ilustrativ 7% (chiria clasică netă: costuri/goluri 5% + impozit ilustrativ 8%); TVA pe comision, taxa de ședere și reparațiile nu sunt incluse. Comisionul contractual este 15–25% + TVA.",
    },
    {
      question: "Chirie vs hotelier în Timișoara: ce aduce mai mult?",
      answer: "Depinde de zonă. În City of Mara, în ansamblurile din zona Iulius Town (NordOne, Monarch, XCity) și în centru, regimul hotelier aduce de obicei un venit net estimat mai mare decât chiria clasică, datorită cererii turistice și de business. În zone cu puțini turiști, chiria pe termen lung poate fi mai stabilă. Calculatorul compară ambele variante pe chirii și prețuri reale din zona ta.",
    },
    {
      question: "Care este randamentul imobiliar în Timișoara în 2026?",
      answer: "Pentru chirie clasică, randamentul brut tipic este de 4,5–6% pe an. În regim hotelier administrat de RealTrust, randamentul este de 6,5–9,4% net estimat, în funcție de zonă, ocupare și dotări.",
    },
  ];

  useRegisterFAQs("calculator-roi", faqItems);

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="Randament imobiliar Timișoara | Calculator RealTrust"
        description="Calculator de randament imobiliar Timișoara: compară chiria vs regimul hotelier pe chirii reale din fiecare zonă. Afli venitul net lunar estimat în 3 pași."
        url="https://realtrust.ro/calculator-randament"
        breadcrumbItems={[
          { name: "Acasă", url: "https://realtrust.ro" },
          { name: "Calculator de randament imobiliar", url: "https://realtrust.ro/calculator-randament" },
        ]}
        jsonLd={[FINANCIAL_SERVICE_SCHEMA as unknown as Record<string, unknown>, {
          "@context": "https://schema.org",
          "@type": "FinancialProduct",
          name: "Calculator de randament imobiliar Timișoara — regim hotelier vs. chirie clasică",
          description: "Calculator gratuit de randament imobiliar: compară venitul lunar net între regim hotelier și chirie clasică, pe chirii reale din Timișoara.",
          url: "https://realtrust.ro/calculator-randament",
          provider: {
            ...REAL_ESTATE_AGENT_REF,
            areaServed: ["Timișoara", "Dumbrăvița", "Ghiroda", "Moșnița Nouă", "Giroc"],
          },
          feesAndCommissionsSpecification: "Comision de administrare 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb)",
        }, {
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "Calculator de randament imobiliar Timișoara",
          alternateName: ["Calculator chirie vs hotelier Timișoara", "Randament imobiliar Timișoara"],
          url: "https://realtrust.ro/calculator-randament",
          applicationCategory: "FinanceApplication",
          operatingSystem: "Web",
          inLanguage: "ro-RO",
          isAccessibleForFree: true,
          offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
          areaServed: { "@type": "City", name: "Timișoara" },
        }]}
      />
      <Suspense fallback={null}><Header /></Suspense>

      <main className="pt-24 pb-16">
        <div className="container mx-auto px-4 max-w-4xl">
          <PageBreadcrumb items={breadcrumbItems} className="hidden md:block" />

          <div className="text-center mb-4 md:mb-6">
            <h1 className="text-xl md:text-4xl font-serif font-semibold text-foreground mb-2">
              {CALCULATOR_PAGE_INTRO.title}
            </h1>
            <p className="text-sm md:text-lg text-muted-foreground max-w-2xl mx-auto">
              {CALCULATOR_PAGE_INTRO.description} <strong>{CALCULATOR_PAGE_INTRO.promise}</strong>
            </p>
            <ul className="mt-4 flex flex-wrap justify-center gap-2 text-xs md:text-sm" aria-label="Avantaje">
              <li className="rounded-full border border-primary/30 bg-primary/5 px-3 py-1 text-foreground">6,5–9,4% net estimat</li>
              <li className="rounded-full border border-primary/30 bg-primary/5 px-3 py-1 text-foreground">12 luni total: 90 de zile lansare, apoi 9 luni</li>
              <li className="rounded-full border border-primary/30 bg-primary/5 px-3 py-1 text-foreground">{GUEST_SCORE_RO}/10 recenzii oaspeți</li>
            </ul>
          </div>

          <div id="calculator" className="scroll-mt-24">
            <UnifiedCalculator focused />
          </div>

          <nav aria-label="Cuprins pagină" className="mt-10 rounded-2xl border border-border bg-card/60 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground mb-3">Cuprins</p>
            <ul className="flex flex-wrap gap-2">
              {tocItems.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className="inline-flex items-center rounded-full border border-border bg-background px-3 py-1.5 text-sm text-foreground hover:border-primary/40 hover:text-primary transition-colors"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <section className="mt-12 rounded-2xl border border-primary/20 bg-primary/5 p-6">
            <div className="grid gap-5 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <h2 className="text-2xl font-serif font-semibold text-foreground">Următorul pas după calcul</h2>
                <p className="mt-2 text-muted-foreground">Alege direcția potrivită pentru proprietatea ta. Un consultant RealTrust verifică cifrele pe apartamentul tău, fără obligații.</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Vrei mai multe detalii? Cere o <Link to="/analiza-roi-apartament" className="text-primary hover:underline">analiză de randament personalizată</Link> sau vezi <Link to="/catalog-investitii" className="text-primary hover:underline">catalogul de investiții</Link>.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to="/pentru-proprietari" className="inline-flex min-h-12 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">Vreau administrare în regim hotelier / ApArt Hotel</Link>
                <Link to="/servicii-imobiliare" className="inline-flex min-h-12 items-center rounded-md border border-input bg-background px-5 text-sm font-semibold text-foreground hover:bg-accent hover:text-accent-foreground">Vreau consultanță pentru vânzare / achiziție clasică</Link>
              </div>
            </div>
          </section>

          {/* Variabile calculator — explicații */}
          <section className="mt-16 space-y-10">
            <div id="achizitie">
              <div className="flex items-center gap-2 mb-3">
                <Coins className="w-5 h-5 text-primary" />
                <h2 className="text-2xl font-serif font-semibold text-foreground">Costuri de achiziție</h2>
              </div>
              <p className="text-muted-foreground">
                Prețul de achiziție al unui apartament în Timișoara variază în funcție de cartier și ansamblu. Conform indicilor de piață din octombrie 2026: ansamblurile din zona Iulius Town — NordOne, Monarch, XCity — aproximativ 2.180-2.380 €/mp, City of Mara și zona Torontalului aproximativ 2.250-2.290 €/mp, <Link to="/imobiliare-timisoara/complex-studentesc" className="text-primary hover:underline">Complex Studențesc</Link> (1.900-2.200 €/mp), Dumbrăvița și Giroc (1.800-2.100 €/mp). La preț se adaugă: notar (~1%), comision agenție (1-3%), TVA (dacă este cazul), mobilier și amenajare (5.000-15.000€).
              </p>
            </div>

            <div id="venituri">
              <div className="flex items-center gap-2 mb-3">
                <Home className="w-5 h-5 text-primary" />
                <h2 className="text-2xl font-serif font-semibold text-foreground">Venituri: chirie clasică vs. regim hotelier</h2>
              </div>
              <p className="text-muted-foreground mb-3">
                <strong>Chirie clasică:</strong> 350-700 €/lună pentru 1-2 camere în Timișoara, cu chiriaș pe termen lung. Venit predictibil, cu randament limitat (4-6% brut).
              </p>
              <p className="text-muted-foreground mb-3">
                <strong>Regim hotelier:</strong> tarif mediu ilustrativ 50-90 €/noapte × 70% ocupare × 30 nopți = 1.050-1.890 €/lună brut. Diferența față de chiria clasică se situează tipic între 1,6× și 2,5×, în funcție de locație și sezon.
              </p>
              <p className="text-muted-foreground">
                <strong>Cum citești rezultatul:</strong> calculatorul pornește de la prețurile și chiriile reale din zona aleasă și îți arată, una lângă alta, chiria clasică și venitul net estimat în regim hotelier. Cifrele sunt estimări orientative, nu venituri garantate; un consultant le verifică pe apartamentul tău înainte de orice decizie.
              </p>
            </div>

            <div id="operationale">
              <div className="flex items-center gap-2 mb-3">
                <Wrench className="w-5 h-5 text-primary" />
                <h2 className="text-2xl font-serif font-semibold text-foreground">Costuri operaționale (mentenanță, utilități)</h2>
              </div>
              <p className="text-muted-foreground">
                Pentru regim hotelier intră în calcul: curățenie și lenjerie coordonate și suportate de oaspete separat, în afara încasărilor din cazare și a bazei comisionului (fără tarif fix public), consumabile (săpun, hârtie, cafea), utilități incluse (curent, gaz, apă, internet — 100-180 €/lună), mentenanță preventivă și fond de reparații. Calculatorul instant include canale estimate 15%, utilități estimate 120 €/lună și administrare Standard 20% + TVA din încasările nete (ce virează efectiv Booking/Airbnb). Utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului; cifrele nu includ TVA pe comision. Menajul este suportat de oaspete separat, în afara încasărilor din cazare și a bazei comisionului. Impozitele personale și reparațiile necesită calcul separat.
              </p>
            </div>

            <div id="taxe">
              <div className="flex items-center gap-2 mb-3">
                <Receipt className="w-5 h-5 text-primary" />
                <h2 className="text-2xl font-serif font-semibold text-foreground">Taxe și impozite — proprietate Timișoara</h2>
              </div>
              <p className="text-muted-foreground">
                Impozit anual pe clădire în Timișoara: 0,08-0,2% din valoarea impozabilă (80-160 €/an pentru un apartament de 80.000€). Pentru regim hotelier se adaugă: impozit pe venit (10% pe norma de venit sau pe venit real), CASS (10%) și taxa de ședere (taxa de promovare turistică). Declarațiile fiscale și taxa de ședere revin proprietarului, ca operator al structurii de cazare; RealTrust nu le colectează și nu le virează, cu excepția sumelor colectate și virate direct de platformele de rezervări.
              </p>
            </div>

            <div id="ocupare">
              <div className="flex items-center gap-2 mb-3">
                <BedDouble className="w-5 h-5 text-primary" />
                <h2 className="text-2xl font-serif font-semibold text-foreground">Rata de ocupare</h2>
              </div>
              <p className="text-muted-foreground">
                Calculatorul folosește conservator <strong>70%</strong>, în intervalul anual asumat 65–75% (aproximativ 20–23 nopți/lună). Distribuția este influențată de evenimente locale (UVT, Iulius Town, festivaluri), business travel (Continental, Hella) și turism cultural în Centru.
              </p>
            </div>

            <div id="cashflow">
              <div className="flex items-center gap-2 mb-3">
                <Wallet className="w-5 h-5 text-primary" />
                <h2 className="text-2xl font-serif font-semibold text-foreground">Cash flow și amortizare</h2>
              </div>
              <p className="text-muted-foreground mb-3">
                <strong>Cash flow lunar</strong> = încasări nete (ce virează efectiv Booking/Airbnb) − management − utilități proprietar − mentenanță − rată credit (dacă există) − taxe. Managementul se calculează înainte de scăderea utilităților; cifrele calculatorului nu includ TVA pe comision.
              </p>
              <p className="text-muted-foreground">
                <strong>Amortizarea investiției:</strong> la un randament net între 6,5% și 9,4%, recuperarea capitalului se face în aproximativ 10–15 ani. Aprecierea proprietății, dacă există, este un câștig de capital separat și nu este inclusă în randamentul net estimat.
              </p>
            </div>

            <div id="glosar">
              <div className="flex items-center gap-2 mb-3">
                <BookOpen className="w-5 h-5 text-primary" />
                <h2 className="text-2xl font-serif font-semibold text-foreground">Glosarul investitorului imobiliar</h2>
              </div>
              <dl className="space-y-3 text-muted-foreground">
                <div><dt className="font-semibold text-foreground inline">ROI (Return on Investment): </dt><dd className="inline">Randament anual ca % din capitalul investit.</dd></div>
                <div><dt className="font-semibold text-foreground inline">Yield brut: </dt><dd className="inline">venit anual / preț achiziție × 100.</dd></div>
                <div><dt className="font-semibold text-foreground inline">Yield net: </dt><dd className="inline">venit anual după toate costurile / preț achiziție × 100.</dd></div>
                <div><dt className="font-semibold text-foreground inline">Cash flow: </dt><dd className="inline">flux de numerar net lunar/anual disponibil investitorului.</dd></div>
                <div><dt className="font-semibold text-foreground inline">Amortizare: </dt><dd className="inline">perioada de recuperare a investiției inițiale prin venituri.</dd></div>
                <div><dt className="font-semibold text-foreground inline">DAE: </dt><dd className="inline">Dobânda Anuală Efectivă — costul total al unui credit ipotecar.</dd></div>
                <div><dt className="font-semibold text-foreground inline">ADR: </dt><dd className="inline">Average Daily Rate — tarif mediu pe noapte în regim hotelier.</dd></div>
                <div><dt className="font-semibold text-foreground inline">RevPAR: </dt><dd className="inline">Revenue per Available Room — venit per noapte disponibilă.</dd></div>
              </dl>
            </div>

            <div id="faq">
              <div className="flex items-center gap-2 mb-4">
                <HelpCircle className="w-5 h-5 text-primary" />
                <h2 className="text-2xl font-serif font-semibold text-foreground">Întrebări frecvente despre randament imobiliar</h2>
              </div>
              <Accordion type="single" collapsible className="rounded-2xl border border-border bg-card px-6" itemScope itemType="https://schema.org/FAQPage">
                {faqItems.map((item, idx) => (
                  <AccordionItem key={idx} value={`faq-${idx}`} className="last:border-b-0" itemScope itemProp="mainEntity" itemType="https://schema.org/Question">
                    <AccordionTrigger className="text-left text-foreground" itemProp="name">{item.question}</AccordionTrigger>
                    <AccordionContent className="text-muted-foreground" itemScope itemProp="acceptedAnswer" itemType="https://schema.org/Answer"><span itemProp="text">{item.answer}</span></AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </section>
        </div>
      </main>

      <div ref={footerRef} className="min-h-24">
        {footerVisible && <Suspense fallback={null}>
          <PageSeoGuide path="/calculator-randament" />
          <Footer />
          <BackToTop />
        </Suspense>}
      </div>
      <Suspense fallback={null}><GlobalConversionWidgets showMobileCTA={false} showExitIntent={false} showVoiceWidget={false} showEngagement={false} /></Suspense>
    </div>
  );
};

export default CalculatorROI;
