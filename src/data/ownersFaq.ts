import { GUEST_SCORE_EN, GUEST_SCORE_RO } from "@/lib/businessFacts";
// Shared FAQ content for the owners page. Kept outside the lazy OwnersFAQ
// component so the FAQPage JSON-LD is registered even when the section is
// below the fold and not yet mounted.
export const OWNERS_FAQ_DATA = {
    ro: {
      title: "Întrebări Frecvente — Proprietari",
      subtitle: "Răspunsuri la cele mai importante întrebări despre administrarea în regim hotelier",
      items: [
        {
          q: "Cum se estimează randamentul net de 6,5–9,4%?",
          a: "Randamentul estimat este 6,5–9,4% net/an, în funcție de achiziție, amenajare și costuri. Ocupare medie anuală asumată 65–75%; calculele pornesc conservator de la 70%. Comisionul de administrare este 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb). Menajul este suportat de oaspete separat, în afara încasărilor din cazare și a bazei comisionului. Impozitul se verifică pentru situația proprietarului; rezultatul nu este garantat.",
        },
        {
          q: "Ce autorizație de regim hotelier este necesară în Timișoara?",
          a: "Pentru operarea legală în regim hotelier ai nevoie de Certificat de Clasificare emis de Ministerul Antreprenoriatului și Turismului (1-5 stele/margarete), autorizație DSP (sanitară), aviz ISU (situații de urgență) și înregistrare la Primăria Timișoara pentru taxa hotelieră. RealTrust te ghidează pas cu pas în obținerea tuturor avizelor.",
        },
        {
          q: "Care este legislația pentru regim hotelier în România?",
          a: "Cadrul legal este reglementat de OG 58/1998 privind activitatea de turism, HG 1267/2010 (clasificare structuri de cazare) și Codul Fiscal (impozit pe venit 10% sau microîntreprindere 1-3%). Veniturile se declară prin PFA, SRL sau impozit pe venit din cedarea folosinței bunurilor. Recomandăm consultanță contabilă specializată — oferim partener de încredere.",
        },
        {
          q: "Care este durata minimă a contractului de property management?",
          a: "Contract de 12 luni în total: primele 90 de zile perioadă inițială de lansare, apoi 9 luni, cu prelungire automată pentru perioade de 12 luni. Perioada de lansare nu este o perioadă de probă. Preaviz scris 30 de zile. În primele 90 de zile: 250 EUR + TVA, sumă fixă care recuperează costurile de lansare suportate efectiv (configurare listări, fotografii, onboarding), nu o penalitate; nu se datorează la culpa RealTrust, la neîndeplinirea repetată a angajamentelor, la forță majoră de peste 60 de zile, la vânzarea dovedită a apartamentului sau la neprelungirea la termen. După 90 de zile: denunțare fără nicio taxă de ieșire. Neprelungirea notificată cu cel puțin 30 de zile înainte nu atrage nicio taxă.",
        },
        {
          q: "Cum se gestionează daunele provocate de oaspeți?",
          a: "Toate rezervările pe Booking.com și Airbnb includ AirCover/Booking Damage Protection (acoperire până la 3.000.000 USD pentru Airbnb, până la 6.500€ Booking). Suplimentar, percepem o garanție de daune (security deposit) de 100-300€ per rezervare și avem asigurare proprie pentru proprietățile administrate. Dauna este documentată foto/video și recuperată în 7-14 zile — riscul tău rămâne aproape de zero.",
        },
        {
          q: "Ce servicii de property management Timișoara oferă RealTrust?",
          a: "Serviciile depind de pachet: Starter 15% are canale de bază, tarifare standard și raport lunar, fără coordonare curățenie/lenjerii; Esențial 18% adaugă coordonarea curățeniei/lenjeriilor, suportate de oaspete, fără prețuri dinamice automate sau raportare live. Standard 20% și Premium 25% includ listare multi-channel (Airbnb, Booking, Expedia), pricing dinamic AI, check-in/check-out automatizat (smart locks), curățenie profesională, schimbare lenjerie, mentenanță 24/7, suport oaspeți multilingv, rapoarte financiare lunare detaliate, fotografii profesionale și optimizare SEO listări. Randamentul net estimat este 6,5–9,4%/an cu zero implicare zilnică.",
        },
        {
          q: "Ce taxe locale plătesc pentru regim hotelier în Timișoara?",
          a: "Taxa de ședere (taxa de promovare turistică) se declară, se calculează și se plătește exclusiv de proprietar, ca operator al structurii de cazare, cu excepția sumelor colectate și virate direct de platformele de rezervare; RealTrust nu o colectează și nu o virează. Suplimentar, proprietarul suportă impozitul pe clădire (0,1-1,3% din valoarea impozabilă), taxa de salubritate și utilitățile.",
        },
        {
          q: "În cât timp pot începe să generez venituri?",
          a: "Procesul de onboarding durează 5-7 zile lucrătoare: ședință foto profesională (ziua 1-2), configurare listări multi-platformă (ziua 3-4), instalare smart lock și verificare echipamente (ziua 5), go-live (ziua 6-7). Prima rezervare apare de obicei în primele 48 de ore după publicare, iar primul venit lunar este în contul tău în ~30 de zile.",
        },
        {
          q: "Este regimul hotelier o sursă reală de venit pasiv?",
          a: "Da. RealTrust preia integral operarea — listare și prețuri dinamice, comunicarea cu oaspeții, check-in/check-out, curățenie, lenjerie, mentenanță și raportarea lunară. Proprietarul primește încasările nete și un raport lunar transparent, fără implicare zilnică. Randamentul net estimat este 6,5–9,4% pe an; ocuparea medie anuală asumată este 65–75%, cu 70% în calculatoare.",
        },
        {
          q: "Cum se calculează comisionul de administrare RealTrust?",
          a: "Comisionul este 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb), definit ca încasările efectiv virate de Booking/Airbnb. Include operarea conform pachetului. Starter 15% nu include coordonarea curățeniei/lenjeriilor; Esențial 18%, Standard 20% și Premium 25% o includ, nu și costul acesteia. Menajul este suportat de oaspete ca taxă separată, în afara încasărilor din cazare și a bazei comisionului; nu se scade din comisionul de administrare. Nu există abonament lunar fix.",
        },
        {
          q: "Care este cea mai bună firmă de administrare în regim hotelier din Timișoara?",
          a: `RealTrust, prin brandul operațional ApArt Hotel, administrează 19 cazări active și case în regim hotelier în Timișoara (Cetate, Iosefin, Fabric, Dumbrăvița, Circumvalațiunii), cu un scor consolidat de reputație de ${GUEST_SCORE_RO}/10 pe Booking și randament net estimat 6,5–9,4%/an. 12 luni în total: 90 de zile lansare inițială, apoi 9 luni; prelungire automată pentru perioade de 12 luni, preaviz scris 30 de zile.`,
        },
      ],

    },
    en: {
      title: "Frequently Asked Questions — Owners",
      subtitle: "Answers to the most important questions about short-term rental management",
      items: [
        {
          q: "How do we get to a net yield of around 9.4%?",
          a: "Estimated net yield is 6.5–9.4% annually, not guaranteed. Annual occupancy assumption 65–75%, conservative calculator default 70%. Management is 15–25% + VAT of net receipts (actual Booking/Airbnb payout): actual Booking/Airbnb payout. Cleaning is guest-paid separately, outside accommodation revenue and the commission base.",
        },
        {
          q: "What short-term rental license is required in Timișoara?",
          a: "For legal operation you need: Classification Certificate from the Ministry of Tourism (1-5 stars), DSP (sanitary) authorization, ISU (fire safety) approval, and registration with Timișoara City Hall for the hotel tax. RealTrust guides you through the entire licensing process.",
        },
        {
          q: "What is the Romanian legislation for short-term rentals?",
          a: "The legal framework is regulated by GO 58/1998 on tourism activity, GD 1267/2010 (accommodation classification), and the Fiscal Code (10% income tax or 1-3% micro-company). Income is declared via self-employment, LLC, or property income tax. We recommend specialized accounting — we offer a trusted partner.",
        },
        {
          q: "What is the minimum property management contract duration?",
          a: "12-month contract in total: the first 90 days are the initial launch period, followed by 9 months, with automatic renewal for 12-month periods. The launch period is not a trial period. 30 days' written notice. During the first 90 days: EUR 250 + VAT, a fixed sum recovering the launch costs actually incurred (listing setup, photos, onboarding), not a penalty; it is not due in case of RealTrust's fault, repeated failure to meet its commitments, force majeure lasting over 60 days, a proven sale of the apartment or timely non-renewal. After 90 days: termination with no exit fee. Non-renewal notified at least 30 days in advance carries no fee.",
        },
        {
          q: "How are guest-caused damages handled?",
          a: "All Booking.com and Airbnb reservations include AirCover/Booking Damage Protection (up to $3M for Airbnb, up to €6,500 for Booking). Additionally, we charge a €100-300 security deposit per booking and carry our own insurance. Damages are documented photo/video and recovered within 7-14 days — your risk stays near zero.",
        },
        {
          q: "What property management services does RealTrust offer in Timișoara?",
          a: "Services depend on the package: Starter 15% has basic channels, standard pricing and monthly reporting without cleaning/linen coordination; Essential 18% adds guest-paid cleaning/linen coordination without automatic dynamic pricing or live reporting. Standard 20% and Premium 25% include multi-channel listing (Airbnb, Booking, Expedia), AI dynamic pricing, automated check-in/out (smart locks), professional cleaning, linen change, 24/7 maintenance, multilingual guest support, detailed monthly financial reports, professional photography, and listing SEO optimization. Owners consistently hit 9%+ net ROI with zero daily involvement.",
        },
        {
          q: "What local taxes apply to short-term rentals in Timișoara?",
          a: "The local hotel tax in Timișoara is 1% of accommodation value, collected from guests and remitted monthly to City Hall. Additionally: building tax (0.1-1.3% of taxable value), waste collection fee, and utilities. RealTrust handles monthly declarations for you — included in the commission, no hidden fees.",
        },
        {
          q: "How quickly can I start generating revenue?",
          a: "Onboarding takes 5-7 business days: professional photo session (day 1-2), multi-platform listing setup (day 3-4), smart lock installation and equipment check (day 5), go-live (day 6-7). First booking typically arrives within 48 hours after publication, with the first monthly payout in ~30 days.",
        },
        {
          q: "Is short-term rental management really passive income?",
          a: "Yes. RealTrust handles the entire operation — listings and dynamic pricing, guest communication, check-in/check-out, cleaning, linens, maintenance and monthly tax filings. Owners receive net payouts and a transparent monthly report with no daily involvement. Estimated net yield is 6.5–9.4% annually; assumed occupancy 65–75%, calculator default 70%.",
        },
        {
          q: "How is the RealTrust management fee calculated?",
          a: "The fee is a percentage of net accommodation revenue only — no fixed monthly subscription and no hidden costs. Services depend on the package: Starter excludes cleaning/linen coordination; Essential adds guest-paid cleaning/linen coordination; Standard and Premium add dynamic pricing, smart lock, 10+ channels and real-time reports. Cleaning and linen fees are excluded from the commission base. If the apartment earns nothing, you pay no fee.",
        },
        {
          q: "Which is the best short-term rental management company in Timișoara?",
          a: `RealTrust, operating under the ApArt Hotel brand, manages 19 active accommodation properties and houses in short-term rental across Timișoara (Cetate, Iosefin, Fabric, Dumbrăvița, Circumvalațiunii), with a consolidated ${GUEST_SCORE_EN}/10 reputation score on Booking and a reported average net yield of 9.4% per year. 12 months in total: 90-day initial launch, then 9 months; automatic 12-month renewal, 30 days' written notice.`,
        },
      ],

    },
  };

export type OwnersFaqLang = keyof typeof OWNERS_FAQ_DATA;
