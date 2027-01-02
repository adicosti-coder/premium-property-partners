/**
 * Custom Vite plugin that generates static HTML files for SEO-critical routes
 * at build time. Uses neighborhoods.ts as the Single Source of Truth for
 * neighborhood data (slugs, titles, descriptions, FAQs).
 * 
 * Also fetches active property listings from the database to generate
 * individual static HTML files for each property URL.
 */
import type { Plugin } from 'vite';
import fs from 'fs';
import path from 'path';
import { PUBLIC_ROUTE_SEO } from '../src/lib/publicRouteSeo';
import { LOW_SCORE_PAGE_SEO } from '../src/lib/lowScorePageSeo';
import { readComplexLandingNames } from '../src/lib/complexLandingSeo';
import { isTranslatedStaticPath, normalizeSeoPath, prerenderHeadLinks, prerenderLanguageScript, SITE_ORIGIN } from '../src/lib/seoLanguagePolicy';
import { CONSOLIDATED_ARTICLE_REDIRECTS, isConsolidatedArticle } from '../src/data/consolidatedArticleRedirects';
import { LEGACY_PROPERTY_REDIRECTS } from '../src/data/legacyPropertyPaths';
import { REMOVED_ZONE_REDIRECTS } from '../src/data/removedZonePaths';
import { buildAggregateRating, brandAggregateRating } from '../src/lib/reviewStructuredData';
import { AUTHOR_REF, ORGANIZATION_REF, ORGANIZATION_SCHEMA, REAL_ESTATE_AGENT_SCHEMA, LODGING_BUSINESS_SCHEMA } from '../src/lib/orgIdentity';
import { CONTACT_HOURS, HOST_TRUST, REAL_ESTATE_SINCE } from '../src/lib/businessFacts';
import { CALCULATOR_PAGE_INTRO } from '../src/lib/calculatorPageIntro';
import ownerAdsPhoto from '../src/assets/sunset-booking/sunset-studio-01.webp.asset.json';
import ownerAdsPhotoMobile from '../src/assets/sunset-booking/sunset-studio-01-640.webp.asset.json';
import { HOMEPAGE_SEO } from '../src/constants/homepageSeo';
import { ANALYSIS_PRERENDER_BODY, HOMEPAGE_PRERENDER_BODY } from '../src/lib/prioritySeoContent';
import {
  fetchPublicArticles,
  fetchComplexes,
  buildArticleRoutes,
  buildBlogHubRoutes,
  buildComplexRoutes,
  buildRemainingStaticRoutes,
  readComplexLandingSlugs,
} from './prerender-extra-routes';

interface PrerenderRoute {
  path: string;
  title: string;
  description: string;
  h1: string;
  jsonLd: Record<string, unknown> | Record<string, unknown>[];
  canonical: string;
  /** Optional rich SEO body content (HTML string) injected in the prerendered block.
   *  Used to give crawlers like Firecrawl/Bing dense local-SEO content even
   *  before React hydrates. Safe HTML — built from trusted constants only. */
  seoBody?: string;
  /** Optional social-preview overrides (Andrei AI). */
  ogTitle?: string;
  ogDescription?: string;
  /** Optional absolute image URL used for og:image / twitter:image. */
  image?: string;
  /** Emits `<meta name="robots" content="noindex, follow">` for gated pages. */
  noindex?: boolean;
  /** Real English translation exists → self-canonical `?lang=en` + hreflang en. */
  englishAvailable?: boolean;
  /** English head values applied before React when `?lang=en` is requested. */
  english?: { title?: string; description?: string };
}

/**
 * ENTITY SEO / GEO — canonical "Ce este RealTrust?" answer.
 * MUST stay byte-identical to ENTITY_ANSWER.ro in src/lib/entityDefinition.ts
 * (this plugin runs standalone at build time and cannot import from src).
 */
const ENTITY_ANSWER_RO = 'RealTrust este o companie imobiliară din Timișoara specializată în investiții imobiliare, vânzare, închiriere și administrare de apartamente și case în regim hotelier. Este operată de entitatea juridică SC Imo Business Centrum SRL (CUI RO14380627), prezentă neîntrerupt pe piața imobiliară din Timișoara din 2001, și activează în Timișoara și județul Timiș, inclusiv în ansambluri partenere precum City of Mara, Monarch, XCity și zona Torontalului. Se adresează proprietarilor, investitorilor și oaspeților. Abordarea este 360°: de la intermediere imobiliară și investiții sigure, până la property management pe termen lung și regim hotelier. Serviciile de cazare pe termen scurt sunt gestionate sub brandul ApArt Hotel by RealTrust și includ promovare, curățenie, mentenanță și tarifare dinamică ajustată zilnic. Colaborarea se face pe bază de contracte clare, cu transparență și raportare financiară detaliată. Contact: +40 799 069 256, info@realtrust.ro.';

const ENTITY_DEFINITION_HTML = `
  <h2>Ce este RealTrust?</h2>
  <p>${ENTITY_ANSWER_RO}</p>
`;

const ENTITY_QUESTION_SCHEMA = (pageUrl: string) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': `${pageUrl}#what-is-realtrust`,
  mainEntity: [
    {
      '@type': 'Question',
      name: 'Ce este RealTrust?',
      acceptedAnswer: { '@type': 'Answer', text: ENTITY_ANSWER_RO },
    },
  ],
});

/**
 * Rich, dense local-SEO HTML for the homepage. Mirrors SEOLocalEntitiesBlock.tsx
 * but injected into the static HTML so crawlers without JS still see it.
 * Includes all 27 local entities tracked by seo-ai-optimizer/localGeo.ts.
 */
const HOMEPAGE_AUTHORITY_BODY = `
  <h2>Ce este RealTrust?</h2>
  <p>${ENTITY_ANSWER_RO}</p>

  <h2>Investiții imobiliare</h2>
  <p>Analizăm proprietăți din perspectiva randamentului: preț de achiziție, costuri de amenajare, tarife realizabile pe noapte și grad de ocupare estimat. Fiecare estimare este prezentată ca scenariu, cu ipotezele afișate; randamentul mediu raportat pentru apartamentele administrate este de 9,4% net. Detalii pe pagina de investiții.</p>

  <h2>Vânzare și închiriere proprietăți</h2>
  <p>Intermediem vânzări și închirieri pe termen lung în Timișoara și zona metropolitană: evaluare, pregătirea proprietății, promovare, negociere și asistență până la semnarea actelor. Comisioanele sunt comunicate înainte de începerea colaborării.</p>

  <h2>Administrare proprietăți în regim hotelier</h2>
  <p>Administrăm apartamente în regim hotelier sub brandul ApArt Hotel: listare pe Booking și Airbnb, comunicarea cu oaspeții, check-in, curățenie, mentenanță și raport financiar lunar. În prezent gestionăm ${HOST_TRUST.managedProperties} proprietăți administrate, cu un scor consolidat de reputație de 9,7/10 raportat pe Booking.</p>

  <h2>Contact</h2>
  <p>RealTrust Timișoara, județul Timiș, România. Telefon +40 799 069 256, e-mail info@realtrust.ro.</p>
`;

const HOMEPAGE_SEO_BODY = `
  <h2>Servicii imobiliare și regim hotelier în toate cartierele Timișoarei</h2>
  <p>RealTrust &amp; ApArt Hotel Timișoara este partenerul tău pentru <strong>investiții imobiliare profitabile</strong>, <strong>vânzări apartamente Timișoara</strong>, <strong>închirieri pe termen lung</strong> și <strong>administrare apartamente regim hotelier</strong> cu un randament net estimat 6,5–9,4% anual. Acoperim toate cartierele importante ale orașului și zonele metropolitane: Complex Studențesc (lângă UVT — Universitatea de Vest, UPT — Politehnica Timișoara și UMF Medicină), Iosefin, Elisabetin (lângă Parcul Rozelor și Parcul Botanic), Fabric, Cetate și Centrul Vechi (Piața Unirii, Piața Victoriei, Catedrala Mitropolitană), Take Ionescu, Soarelui, Dâmbovița, Calea Aradului, Calea Girocului, Calea Șagului, Circumvalațiunii, Calea Lipovei, precum și zonele metropolitane <strong>imobiliare Dumbrăvița</strong>, <strong>apartamente Ghiroda</strong> (acces rapid la Aeroport și zona industrială) și <strong>case Moșnița Nouă</strong> pentru investitorii interesați de vile și case noi.</p>

  <h2>Ansambluri rezidențiale Timișoara — colaborări cu dezvoltatori</h2>
  <p>Lucrăm cu cele mai importante <strong>ansambluri rezidențiale Timișoara</strong>: ATENEO, City of Mara, Fructus Plaza, XCity Towers, Openville Residential, Vox Park și complexele noi din Dumbrăvița și Ghiroda. Selecție premium de <strong>apartamente noi Timișoara</strong> — eficiență energetică clasa A, finisaje moderne, smart-home și apreciere a capitalului peste media pieței.</p>

  <h2>Credit ipotecar Timișoara — consultanță financiară pentru cumpărători</h2>
  <p>Oferim consultanță gratuită pentru <strong>credit ipotecar Timișoara</strong> prin parteneriatele noastre cu brokerii de credite și principalele bănci active local (BCR, BRD, Raiffeisen, ING, Banca Transilvania). Te ajutăm să compari ofertele, să optimizezi avansul și să obții cea mai bună rată DAE pentru achiziția apartamentului tău în Timișoara, Dumbrăvița sau Ghiroda.</p>

  <h2>Comision agenție imobiliară Timișoara — transparență totală</h2>
  <p><strong>Comision agenție imobiliară Timișoara</strong> RealTrust: structură transparentă pentru tranzacții — 2% comision standard la vânzări (negociabil pentru proprietăți premium), o chirie pentru închirieri pe termen lung, fără costuri ascunse. Pentru administrare regim hotelier comisionul este 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb), plătit doar din încasările reale.</p>

  <h3>Apartamente regim hotelier Complex Studențesc Timișoara</h3>
  <p>Apartamente regim hotelier în Complex Studențesc Timișoara, la 5 minute pe jos de UVT (Universitatea de Vest din Timișoara), Politehnica Timișoara (UPT) și UMF Medicină „Victor Babeș". Cazare lângă universități, ideală pentru studenți, părinți care vizitează studenții, profesori și participanți la evenimente academice și conferințe medicale.</p>

  <h3>Apartamente Iosefin și Elisabetin Timișoara</h3>
  <p>Apartamente de închiriat și regim hotelier în Iosefin Timișoara — cartier istoric și rezidențial central, aproape de malul Bega și de Centrul Vechi. În Elisabetin Timișoara oferim apartamente într-un cartier rezidențial liniștit, lângă Parcul Rozelor și Parcul Botanic, la câțiva pași de Catedrala Mitropolitană.</p>

  <h3>Cazare lângă Iulius Town, Shopping City Timișoara, Aeroport Timișoara și Spitalul Județean</h3>
  <p>Proprietățile noastre sunt situate la 5–15 minute de Iulius Town / Iulius Mall Openville, Shopping City Timișoara (Auchan), Vox Park, <strong>Aeroport Timișoara</strong> / Aeroportul Internațional Timișoara „Traian Vuia" și Gara de Nord Timișoara. Oferim <strong>apartamente de închiriat Timișoara Aeroport</strong>, <strong>cazare Timișoara Spitalul Județean</strong> și opțiuni de <strong>regim hotelier Timișoara Gara de Nord</strong> — ideale pentru pasageri în tranzit, familiile pacienților, medici, personal medical și călători business.</p>

  <h3>Investiții imobiliare în Centru Timișoara și zonele premium</h3>
  <p>Pentru investitori, propunem oportunități verificate în Cetate / Centru, Take Ionescu și Soarelui — zone cu randament net estimat de 6,5–9,4% pe an în regim hotelier și apreciere a capitalului peste media pieței. Avem inclusiv <strong>apartamente de vânzare Timișoara Openville</strong>, proprietăți premium lângă hub-ul de business Iulius Town / Openville și <strong>apartamente Timișoara Piața Unirii</strong> pentru cumpărători care caută Centru Vechi și randament excelent.</p>

  <h3>Apartamente de vânzare Timișoara — proprietăți de vânzare în toate cartierele</h3>
  <p>Ca <strong>agenție imobiliară Timișoara</strong> de încredere, oferim <strong>apartamente de vânzare Timișoara</strong> și <strong>proprietăți de vânzare Timișoara</strong> verificate în toate cartierele importante: garsoniere, apartamente cu 2 camere, 3 camere și 4 camere de vânzare în Centru, Iosefin, Elisabetin, Complex Studențesc, Take Ionescu, Calea Aradului, Calea Lipovei și Circumvalațiunii. Consultanță completă pentru cumpărătorii de apartamente în Timișoara, evaluare gratuită, negociere și asistență la actele notariale.</p>

  <h3>Apartamente de închiriat Timișoara — închirieri pe termen lung</h3>
  <p>Pentru chiriași și proprietari oferim <strong>apartamente de închiriat Timișoara</strong> și <strong>închirieri apartamente Timișoara pe termen lung</strong> (contracte 12 luni sau mai mult) — apartamente mobilate și utilate în Centru, Iosefin, Elisabetin, Complex Studențesc, Iulius Town, Calea Aradului și zona universitară (UVT, UPT, UMF). Verificare chiriași, contracte standardizate și gestionare profesională pe toată durata închirierii.</p>

  <h3>Administrare proprietăți Timișoara — servicii complete pentru proprietari</h3>
  <p><strong>Administrare proprietăți Timișoara</strong> oferită de RealTrust acoperă tot ciclul: marketing pe Booking, Airbnb și directe, check-in / check-out 24/7, curățenie hotelieră, mentenanță, raportare lunară financiară transparentă și optimizare yield management. <strong>Administrare apartamente regim hotelier Timișoara</strong> cu randament net estimat 6,5–9,4% anual — partener de încredere pentru proprietari și investitori.</p>

  <h3>Servicii oferite</h3>
  <p>Investiții imobiliare Timișoara cu randament net estimat 6,5–9,4%, vânzări apartamente Timișoara, închirieri pe termen lung Timișoara, evaluare gratuită proprietate, calculator de randament imobiliar online, consultanță investiții imobiliare și administrare profesională pentru proprietari, investitori și oaspeți.</p>

  <h3>Proximitate landmark-uri Timișoara și acces transport public</h3>
  <p>Toate proprietățile noastre sunt aproape de universități (UVT, UPT, UMF), mall-uri (Iulius Town, Shopping City Timișoara), parcuri (Parcul Central, Parcul Rozelor, Parcul Botanic), Catedrala Mitropolitană, malul Bega, Spitalul Județean Timișoara, Aeroportul Internațional și Gara de Nord — la 5, 10 sau 15 minute pe jos sau cu transport public. Acces facil la stația de tramvai (linii 1, 2, 4, 8) și autobuz (E1, E4, 33, 40), cu mijloc de transport în comun la sub 100m de fiecare proprietate.</p>

  <h3>Apartamente de lux Timișoara Centru și apartamente noi Timișoara</h3>
  <p><strong>Apartamente de lux Timișoara Centru</strong> și <strong>apartamente noi Timișoara</strong> — selecție premium în Piața Unirii, Take Ionescu, City of Mara Circumvalațiunii și Openville. Dezvoltări moderne 2022–2026, eficiență energetică clasa A, finisaje de top, smart-home și amenajări de design pentru investitori și cumpărători exigenți.</p>

  <h3>Închirieri apartamente studenți Timișoara — Complex Studențesc</h3>
  <p><strong>Închirieri apartamente studenți Timișoara</strong> în Complexul Studențesc, la 5 minute pe jos de UVT, UPT (Politehnica) și UMF Medicină „Victor Babeș" — garsoniere și apartamente cu 2 camere mobilate, contracte 9–12 luni, utilități incluse, internet de mare viteză și verificare proprietar pentru siguranță.</p>

  <h3>Administrare proprietăți Timișoara — prețuri transparente</h3>
  <p><strong>Administrare proprietăți Timișoara prețuri</strong> transparente: comision 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb) + 15–23% comision platforme (Booking, Airbnb). Pachet complet care include marketing pe toate platformele, check-in / check-out 24/7, curățenie hotelieră, mentenanță, raportare lunară financiară și optimizare yield management. randament net estimat 6,5–9,4% anual.</p>

  <h3>Cazare temporară Timișoara Centru și apartamente lângă Iulius Town</h3>
  <p><strong>Cazare temporară Timișoara Centru</strong>, <strong>închirieri apartamente Timișoara termen scurt</strong> și <strong>apartamente de închiriat lângă Iulius Town</strong> — soluții flexibile pentru sejururi de 1 noapte până la 1 lună, ideale pentru turism business, conferințe, vizite medicale și relocare temporară. Proprietăți premium la 5–15 minute de Iulius Mall, Openville, Piața Unirii și Piața Victoriei.</p>

  <h3>Proprietăți de vânzare Zona Aradului</h3>
  <p><strong>Proprietăți de vânzare Zona Aradului</strong> Timișoara — apartamente cu 2, 3 și 4 camere în zone cu acces rapid la Aeroportul Internațional „Traian Vuia", Iulius Town și Openville. Profil de chiriași cu venituri ridicate, apreciere a capitalului peste media pieței.</p>

  <h3>Cazare evenimente Timișoara — FEST-FDR, Festivalul Inimilor și conferințe</h3>
  <p>Cazare pentru evenimente locale majore: <strong>cazare FEST-FDR Timișoara</strong> (Festivalul European al Spectacolului), <strong>apartamente închiriere Festivalul Inimilor</strong>, Timișoara Jazz Festival, Plai Festival, Revolution Festival și conferințe medicale UMF — apartamente disponibile cu rezervare anticipată în Centru, Iosefin și Complex Studențesc.</p>

  <h3>Zona metropolitană extinsă — Giarmata Vii, Săcălaz, Moșnița Nouă, Ghiroda</h3>
  <p>Acoperim întreaga zonă metropolitană Timișoara, inclusiv comunele în expansiune rapidă: <strong>imobiliare Giarmata Vii</strong> (case noi și ansambluri rezidențiale lângă Aeroportul „Traian Vuia", profil cumpărători tineri profesioniști IT și piloți Wizz Air / TAROM), <strong>case Moșnița Nouă</strong>, <strong>apartamente Ghiroda</strong> și <strong>terenuri intravilane Săcălaz</strong>. Aceste zone metropolitane oferă raport calitate-preț excelent (1.350–1.680 €/mp), clasa A energetică și acces direct la centura Timișoara.</p>

  <h3>Hub-uri de business Timișoara — Olympia Business Park, Vox Park, City Business Centre</h3>
  <p>Apartamente regim hotelier și închirieri corporate lângă cele mai importante hub-uri de business din Timișoara: <strong>Olympia Business Park</strong> (zona de nord, sediu pentru companii multinaționale și relocări corporate pe termen mediu), <strong>Vox Park</strong>, Iulius Town &amp; Openville, City Business Centre, Continental Automotive (Calea Aradului) și Nokia Campus. Proprietățile noastre acomodează business travelers cu sejururi de 1–4 săptămâni, expați și echipe de proiect.</p>

  <h3>Bulevardul Vasile Pârvan — închirieri studenți Complex Studențesc</h3>
  <p><strong>Închirieri apartamente studenți Bulevardul Vasile Pârvan</strong> — artera principală care traversează Complexul Studențesc Timișoara, oferind acces direct (sub 5 minute pe jos) la UVT — Universitatea de Vest, Politehnica Timișoara (UPT) și UMF „Victor Babeș". Apartamente cu 1, 2 și 3 camere mobilate, contracte 9–12 luni cu utilități incluse, internet de mare viteză și verificare proprietar pentru siguranța studenților și părinților.</p>

  <h3>Randament chirie Timișoara — comparație termen lung vs regim hotelier</h3>
  <p><strong>Randament chirie Timișoara</strong>: chirie clasică pe termen lung oferă 4,5–6% anual brut (după impozit 8% și ANAF rămân 4–5,5% net), în timp ce regimul hotelier administrat de RealTrust generează un <strong>randament net estimat de 6,5–9,4%</strong> anual datorită ocupării 78–88% și ADR de 55–95 €/noapte. Vezi <a href="https://realtrust.ro/calculator-randament">calculatorul de randament</a> pentru o comparație personalizată pe proprietatea ta.</p>

  <h3>Evaluator ANEVAR Timișoara — evaluări oficiale acreditate</h3>
  <p>Pentru tranzacțiile bancare, succesiuni, partaje sau credite ipotecare colaborăm cu <strong>evaluator ANEVAR Timișoara</strong> acreditat (Asociația Națională a Evaluatorilor Autorizați din România). Rapoarte de evaluare oficiale acceptate de toate băncile (BCR, BRD, Raiffeisen, ING, Banca Transilvania), notari și instanțe — livrare 3–5 zile lucrătoare, prețuri transparente.</p>

  <h3>Piața imobiliară Timișoara — evoluție și analize trimestriale</h3>
  <p>Monitorizăm continuu <strong>piața imobiliară Timișoara evoluție</strong>: rapoarte trimestriale pe micro-zone (Complex Studențesc, Iosefin, Dumbrăvița, Giroc), date despre prețul mediu pe metru pătrat, randamentul chiriilor, viteza de tranzacționare și impactul proiectelor majore (Iulius Town, Openville, Parcul Industrial Timișoara). Vezi <a href="https://realtrust.ro/piata-imobiliara-timisoara">analiza completă a pieței imobiliare Timișoara</a>.</p>
`;

const BASE_URL = 'https://realtrust.ro';


/** Curs orientativ EUR→RON folosit pentru prețul dual din datele structurate. */
const EUR_TO_RON = 5.05;
const SUPABASE_URL = 'https://mvzssjyzbwccioqvhjpo.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im12enNzanl6YndjY2lvcXZoanBvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjQxNjIsImV4cCI6MjA4MjAwMDE2Mn0.60JJMqMaDwIz1KXi3AZNqOd0lUU9pu2kqbg3Os3qbC8';
const PROTECTED_HEAD_PATTERNS = [
  /<!-- GA4 Global Site Tag -->[\s\S]*?<!-- \/GA4 Global Site Tag -->/i,
  /<meta name="google-site-verification" content="[^"]*"\s*\/?>/i,
];

/**
 * Neighborhood data mirrored from src/data/neighborhoods.ts.
 * This is the canonical source — keep in sync when adding zones.
 */
const neighborhoods = [
  { slug: 'zona-girocului', name: 'Zona Girocului', fullName: 'Zona Girocului', avgPrice: 1650, faq: [
    { q: 'Care este prețul mediu pe metru pătrat în zona Girocului?', a: 'Prețul mediu în zona Girocului este de aproximativ 1.650 €/mp, cu 10-15% sub media orașului Timișoara.' },
    { q: 'Ce facilități sunt disponibile în zona Girocului?', a: 'Shopping City Timișoara la 5 minute, parcuri, școli, grădinițe și linii de autobuz frecvente.' },
    { q: 'Este Girocului potrivit pentru investiții în regim hotelier?', a: 'Da, prețuri accesibile și cerere ridicată. RealTrust oferă administrare completă cu randamente de 7-9% net.' },
  ]},
  { slug: 'zona-aradului', name: 'Zona Aradului', fullName: 'Zona Aradului', avgPrice: 1780, faq: [
    { q: 'Cât de aproape este zona Aradului de aeroport?', a: 'Aeroportul Internațional Timișoara este la aproximativ 10 minute cu mașina.' },
    { q: 'Care sunt avantajele zonei Aradului?', a: 'Acces rapid la aeroport, proximitatea Iulius Town și Openville, profil de chiriași cu venituri ridicate.' },
  ]},
  { slug: 'circumvalatiunii', name: 'Circumvalațiunii', fullName: 'Circumvalațiunii', avgPrice: 1920, faq: [
    { q: 'Ce rată de ocupare au apartamentele din Circumvalațiunii?', a: 'Peste 90% ocupare în Complex City of Mara, gestionate de RealTrust.' },
    { q: 'Ce facilități sunt în zona Circumvalațiunii?', a: 'Parcul Rozelor, Bega Shopping Center, Universitatea de Vest, tramvai și autobuz la sub 100m.' },
  ]},
  { slug: 'sagului', name: 'Șagului', fullName: 'Zona Șagului', avgPrice: 1580, faq: [
    { q: 'Cât costă un apartament pe Calea Șagului?', a: 'Prețul mediu este 1.580 €/mp, cu 15-20% sub media orașului.' },
    { q: 'Ce atracții sunt în zona Șagului?', a: 'Amazonia Aquapark la 5 minute, parcuri, școli și tramvai spre centru (15 min).' },
  ]},
  { slug: 'complex-studentesc', name: 'Complex Studențesc', fullName: 'Complexul Studențesc', avgPrice: 1720, faq: [
    { q: 'Ce randament oferă o investiție în Complexul Studențesc?', a: 'Randament net estimat de 6,5–9,4% pe an în regim hotelier, susținut de cererea celor peste 40.000 de studenți. Cifra exactă depinde de apartament.' },
  ]},
  { slug: 'calea-lipovei', name: 'Calea Lipovei', fullName: 'Calea Lipovei', avgPrice: 1550, faq: [
    { q: 'De ce sunt prețurile mai mici pe Calea Lipovei?', a: 'Zonă în curs de modernizare (1.550 €/mp), cu potențial mare de apreciere.' },
  ]},
  { slug: 'iosefin', name: 'Iosefin', fullName: 'Iosefin', avgPrice: 1850, faq: [
    { q: 'Care este prețul mediu pe metru pătrat în Iosefin Timișoara?', a: 'Prețurile apartamentelor în Iosefin variază între 1.700 și 2.100 €/mp (medie 1.850 €/mp). Garsonierele se tranzacționează între 60.000 și 75.000 €.' },
    { q: 'De ce să investesc în Iosefin?', a: 'Arhitectură habsburgică, Piața Iosefin, Sinagoga din Iosefin, acces 8 min pe jos spre Piața Unirii. Randament regim hotelier 8–9% net.' },
    { q: 'Cum evoluează piața imobiliară Iosefin?', a: 'Creștere de ~7% în 2025, susținută de cererea expaților și aprecierea clădirilor istorice renovate.' },
    { q: 'Sunt disponibile garsoniere de vânzare Iosefin?', a: 'Da, 60.000–75.000 €, atât în clădiri istorice renovate, cât și în proiecte noi pe malul Begăi.' },
  ], seoBody: `
    <h2>Apartamente de vânzare în Iosefin, Timișoara — cartier istoric pe malul Begăi</h2>
    <p>Cartierul <strong>Iosefin</strong> este una dintre cele mai vechi și emblematice zone ale Timișoarei, recunoscut pentru arhitectura habsburgică, <strong>Piața Iosefin</strong> (reper comercial vital), <strong>Sinagoga din Iosefin</strong> (monument istoric emblematic) și acces pietonal de 8 minute spre Piața Unirii. <strong>Bulevardul 16 Decembrie 1989</strong> traversează cartierul și asigură legături excelente de tramvai (liniile 1, 2) către UVT și Iulius Town (10 minute).</p>
    <h2>Prețuri apartamente Iosefin Timișoara — analiză 2026</h2>
    <p><strong>Prețurile apartamentelor în Iosefin Timișoara</strong> variază între 1.700 și 2.100 €/mp (medie 1.850 €/mp). Clădirile istorice renovate ating 2.000–2.100 €/mp, iar cele cu lucrări necesare 1.700–1.800 €/mp. Factori de influență: starea structurală (clădiri monument vs. blocuri noi), proximitatea față de malul Begăi și nivelul de finisaje. Față de Cetate (2.300+ €/mp), Iosefin oferă același acces ultracentral la prețuri cu 15–20% mai mici.</p>
    <h3>Garsoniere de vânzare Iosefin Timișoara</h3>
    <p><strong>Garsonierele de vânzare în Iosefin</strong> sunt o tipologie foarte căutată în zona centrală — preț 60.000–75.000 €, suprafețe 28–38 mp. Cerere ridicată pentru regim hotelier (turism cultural) și pentru chirie pe termen lung din partea studenților UVT și a tinerilor profesioniști.</p>
    <h3>Piața imobiliară Iosefin — tendințe și investitori</h3>
    <p><strong>Piața imobiliară Iosefin</strong> a crescut cu ~7% în 2025, susținută de cererea pentru închirieri pe termen lung din partea expaților și a profesioniștilor creativi, plus apreciere de capital constantă pentru clădirile istorice renovate. Profil tipic investitor: cumpărător 35–55 ani, focus pe randament regim hotelier (8–9% net) și apreciere capital pe 5–10 ani.</p>
    <h3>Puncte de interes lângă Iosefin</h3>
    <p><strong>Piața Iosefin</strong> (reper comercial, 2 min), <strong>Sinagoga din Iosefin</strong> (monument istoric, 5 min), Catedrala Romano-Catolică (3 min), malul Begăi (1 min), Piața Unirii (8 min pe jos), Gara de Nord (5 min), UVT (10 min cu tramvaiul de pe Bulevardul 16 Decembrie 1989), Iulius Town (10 min).</p>
    <h3>Apartamente de închiriat Iosefin Timișoara</h3>
    <p>Pentru chirie clasică, Iosefin atrage expați, profesioniști creativi și familii tinere. Chirie medie 1 cameră: 380–480 €/lună; 2 camere: 520–680 €/lună. Pentru regim hotelier, ocupare 78–85% și ADR 55–80€/noapte. Vezi <a href="https://realtrust.ro/calculator-randament">calculatorul de randament</a> și <a href="https://realtrust.ro/piata-imobiliara-timisoara">analiza pieței Timișoara</a>.</p>
  ` },
  { slug: 'elisabetin', name: 'Elisabetin', fullName: 'Elisabetin', avgPrice: 1820, faq: [
    { q: 'Ce face Elisabetin un cartier premium?', a: 'Elisabetin se distinge prin arhitectura interbelică, vile elegante, Parcul Rozelor și o densitate ridicată de cafenele și restaurante de autor. Atmosferă rezidențială liniștită la 10 minute pietonal de Piața Victoriei.' },
    { q: 'Sunt apartamentele din Elisabetin potrivite pentru investiții?', a: 'Da. Cererea constantă din partea familiilor tinere și a turiștilor premium asigură ocupare ridicată în regim hotelier, cu randamente nete de 7-9%. Prețul mediu este 1.820 €/mp.' },
    { q: 'Cât de aproape este Elisabetin de universități?', a: 'Tramvaiul direct leagă Elisabetin de Universitatea de Vest (UVT) și Universitatea Politehnica (UPT) în 8-12 minute, atrăgând și chiriași academici.' },
  ], seoBody: `
    <h2>Apartamente în Elisabetin, Timișoara — cartier rezidențial premium</h2>
    <p><strong>Elisabetin</strong> este unul dintre cele mai elegante cartiere rezidențiale ale Timișoarei, recunoscut pentru vilele interbelice, străzile umbrite și atmosfera liniștită. Situat la sud de centrul istoric, oferă acces pietonal de 10 minute spre Piața Victoriei și legătură directă de tramvai către UVT și UPT.</p>
    <h3>Prețuri și randament</h3>
    <p>Prețul mediu este de aproximativ 1.820 €/mp. Zona include Parcul Rozelor și o densitate ridicată de cafenele specialty, ceea ce susține ocuparea în regim hotelier și randamente nete de 7–9%. Vezi <a href="https://realtrust.ro/calculator-randament">calculatorul de randament</a> și <a href="https://realtrust.ro/cartiere">celelalte cartiere</a>.</p>
  ` },
  { slug: 'dumbravita', name: 'Dumbrăvița', fullName: 'Dumbrăvița', avgPrice: 1680, faq: [
    { q: 'Care este prețul mediu pe metru pătrat în Dumbrăvița?', a: 'Apartamente noi 1.680 €/mp, cu 15–20% sub media Timișoara. Case și vile între 180.000 și 380.000 €.' },
    { q: 'Ce ansambluri rezidențiale sunt disponibile în Dumbrăvița?', a: 'Iris Residence, Lipovei Residence, Cetatea Veche Residence — apartamente clasa A energetică cu parcare inclusă.' },
    { q: 'Sunt disponibile case de vânzare în Dumbrăvița?', a: 'Da, vile P+1, duplex-uri și case individuale între 180.000 și 380.000 €, aproape de Pădurea Verde și școli.' },
    { q: 'Cum este accesul din Dumbrăvița spre centură și aeroport?', a: 'Acces centura Timișoara direct (3 min), Aeroportul „Traian Vuia" la 8 min. Autobuze E1, E4, 33 spre Iulius Town și Centru.' },
    { q: 'Există terenuri intravilane de vânzare Dumbrăvița?', a: 'Da, teren intravilan Dumbrăvița 80–150 €/mp, pentru case, duplex-uri sau ansambluri mici.' },
  ], seoBody: `
    <h2>Imobiliare Dumbrăvița — apartamente noi, case și vile lângă Pădurea Verde</h2>
    <p><strong>Dumbrăvița</strong> este cea mai dinamică zonă metropolitană a Timișoarei, situată la nord-est, cu <strong>acces centura Timișoara</strong> direct (3 minute) și Aeroportul Internațional „Traian Vuia" la 8 minute. Profil cumpărători: familii tinere 28–45 ani, profesioniști IT din Iulius Town &amp; Openville, navetiști care preferă liniștea suburbană.</p>

    <h2>Tipuri de proprietăți în Dumbrăvița</h2>
    <h3>Apartamente noi în ansambluri rezidențiale</h3>
    <p>Apartamente noi în <strong>ansamblu rezidențial Dumbrăvița</strong> — Iris Residence, Lipovei Residence, Cetatea Veche Residence și dezvoltări 2024–2026. Prețuri 65.000–145.000 € (1.680 €/mp medie), clasa A energetică, finisaje moderne, locuri de parcare incluse, lifturi, intercom video.</p>
    <h3>Case de vânzare Dumbrăvița</h3>
    <p><strong>Case de vânzare Dumbrăvița</strong> — vile P+1, duplex-uri și case individuale între 180.000 și 380.000 €, în zone rezidențiale liniștite. Construcții 2018–2026, terenuri 250–500 mp, finisaje premium, garaj inclus.</p>
    <h3>Teren intravilan Dumbrăvița</h3>
    <p><strong>Teren intravilan Dumbrăvița</strong> 80–150 €/mp, ideal pentru construcții rezidențiale (case, duplex-uri) sau pentru dezvoltatori interesați de ansambluri mici. Parcele 400–800 mp cu utilități la limită.</p>

    <h2>Stil de viață și facilități în Dumbrăvița</h2>
    <p><strong>Pădurea Verde</strong> — parc natural protejat la marginea cartierului, spațiu unic de recreere pentru familii cu copii (jogging, ciclism, picnic). Supermarketuri Lidl și Kaufland în zonă, Selgros la 3 minute, plus restaurante locale și cafenele de specialitate.</p>

    <h3>Educație și facilități pentru familii — școli și grădinițe Dumbrăvița</h3>
    <p><strong>Școli și grădinițe Dumbrăvița</strong>: Școala Gimnazială „Dimitrie Țichindeal", grădinițele Smart Kids și Happy Kids, Liceul Spectrum (particular), creșe private. Infrastructură educațională completă pentru segmentul demografic principal — familii cu copii.</p>

    <h3>Transport și accesibilitate</h3>
    <p>Autobuze E1, E4 și 33 leagă Dumbrăvița de Iulius Town (10 min) și Centru (15 min). <strong>Acces centura Timișoara</strong> permite navigarea rapidă către Aeroport, zona industrială Calea Aradului și DN6 spre Arad.</p>

    <h3>Piața imobiliară Dumbrăvița — analiză 2026</h3>
    <p>Dumbrăvița a crescut cu ~6% în 2025, susținută de cererea familiilor tinere și a profesioniștilor IT relocați. Preț mediu apartamente noi: 1.680 €/mp (vs. 2.000+ €/mp în Centru). Comparativ cu Giroc (1.650 €/mp) și Moșnița Nouă (1.580 €/mp), Dumbrăvița oferă cea mai bună infrastructură și acces la aeroport.</p>

    <p>Vezi <a href="https://realtrust.ro/calculator-randament">calculatorul de randament</a> și <a href="https://realtrust.ro/evaluare-gratuita">evaluarea gratuită</a> pentru proprietățile tale din Dumbrăvița.</p>
  ` },
  { slug: 'giroc', name: 'Giroc', fullName: 'Giroc', avgPrice: 1620, faq: [
    { q: 'Care este prețul mediu pe metru pătrat în Giroc?', a: 'Apartamente 1.500–1.800 €/mp (medie 1.620 €/mp). Case 165.000–320.000 €. Terenuri intravilane 70–130 €/mp.' },
    { q: 'Ce ansambluri rezidențiale sunt în Giroc?', a: 'Green Forest Residence, Pădurea Verde Giroc, Lake View Residence, City Garden Giroc — apartamente clasa A cu parcare.' },
    { q: 'Ce școli sunt în Giroc?', a: 'Școala Gimnazială Giroc, Liceul Tehnologic și 5+ grădinițe publice și private.' },
    { q: 'Cum este transportul în comun Giroc Timișoara?', a: 'Autobuze 33 și 40 spre Piața Maria și UVT, frecvență 15 min. Drum 12–25 min în funcție de oră.' },
    { q: 'Ce magazine sunt în Giroc?', a: 'Lidl, Penny Market, supermarket-uri locale, plus Shopping City Timișoara (Auchan) la 5 min.' },
  ], seoBody: `
    <h2>Apartamente de vânzare și închiriat Giroc — comuna metropolitană la 10 minute de Centru</h2>
    <p><strong>Giroc</strong> este una dintre cele mai căutate comune metropolitane de la sud de Timișoara, situată la 10 minute de Centru și la 5 minute de Shopping City Timișoara (Auchan). Pol rezidențial premium pentru familii tinere și profesioniști care lucrează la Continental, Hella și în zona industrială Calea Șagului.</p>

    <h2>Tipuri de proprietăți în Giroc</h2>
    <h3>Apartamente de vânzare Giroc</h3>
    <p><strong>Apartamente de vânzare în Giroc</strong> — prețuri 1.500–1.800 €/mp (medie 1.620 €/mp). Garsoniere 55.000–72.000 €, 2 camere 80.000–105.000 €, 3 camere 120.000–145.000 €. Apartamente noi clasa A energetică în ansamblurile principale.</p>
    <h3>Case noi Giroc</h3>
    <p><strong>Case noi Giroc</strong> între 165.000 și 320.000 € — vile P+1, duplex-uri și case individuale. Construcții 2020–2026, terenuri 300–600 mp, finisaje moderne, garaj inclus.</p>
    <h3>Ansamblu rezidențial Giroc</h3>
    <p>Principalele <strong>ansambluri rezidențiale Giroc</strong>: Green Forest Residence, Pădurea Verde Giroc, Lake View Residence, City Garden Giroc — apartamente clasa A energetică, parcare inclusă, locuri de joacă pentru copii.</p>
    <h3>Teren intravilan Giroc</h3>
    <p><strong>Teren intravilan Giroc</strong> 70–130 €/mp, parcele 400–800 mp ideale pentru construcții familiale. Utilități la limită.</p>

    <h2>Ghidul cumpărătorului în Giroc — facilități și viață locală</h2>
    <h3>Școli Giroc și grădinițe</h3>
    <p><strong>Școli Giroc</strong>: Școala Gimnazială Giroc, Liceul Tehnologic, plus 5+ grădinițe publice și private — infrastructură educațională completă pentru familii cu copii.</p>
    <h3>Magazine Giroc și viață cotidiană</h3>
    <p><strong>Magazine Giroc</strong>: Lidl, Penny Market, supermarket-uri locale, farmacii. Shopping City Timișoara (Auchan) la 5 min. Stadion comunal renovat, lacul Giroc și parcuri.</p>
    <h3>Transport în comun Giroc Timișoara</h3>
    <p><strong>Transport în comun Giroc Timișoara</strong>: autobuzele 33 și 40 leagă Giroc de Piața Maria și UVT (frecvență 15 min). Drum 12 min în afara orelor de vârf, 25–30 min la ora de vârf pe DJ595.</p>
    <h3>Administrație locală — Primăria Giroc</h3>
    <p><strong>Primăria Giroc</strong> oferă servicii moderne pentru rezidenți: certificate de urbanism rapide (5 zile), taxe locale cu 20% sub Timișoara, programe de modernizare a infrastructurii.</p>

    <h3>Avantaje și dezavantaje Giroc</h3>
    <p><strong>Avantaje</strong>: liniște, spațiu verde abundent (lacul Giroc, parcuri), aer curat, taxe locale mai mici, școli bune. <strong>Dezavantaje</strong>: trafic aglomerat dimineața pe DJ595, distanță față de Centrul Vechi (10–25 min).</p>

    <p>Vezi <a href="https://realtrust.ro/calculator-randament">calculatorul de randament</a> și <a href="https://realtrust.ro/evaluare-gratuita">evaluarea gratuită</a> pentru proprietățile tale din Giroc.</p>
  ` },
];

// Map for type-safety on optional seoBody
type Neighborhood = (typeof neighborhoods)[number] & { seoBody?: string };

interface DbProperty {
  slug: string;
  name: string;
  location: string;
  bedrooms: number | null;
  size: number | null;
  floor: string | null;
  roi_percentage: string | null;
  capital_necesar: number | null;
  listing_type: string | null;
  year_built: number | null;
  base_price_per_night: number | null;
  booking_url: string | null;
}

/**
 * Fetches active properties with slugs from the database at build time.
 */
async function fetchActiveProperties(): Promise<DbProperty[]> {
  try {
    const url = `${SUPABASE_URL}/rest/v1/properties?is_active=eq.true&slug=not.is.null&select=slug,name,location,bedrooms,size,floor,roi_percentage,capital_necesar,listing_type,year_built,base_price_per_night,booking_url,seo_title,seo_description,og_title,og_description,image_path&order=display_order.asc`;
    const res = await fetch(url, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      },
    });
    if (!res.ok) {
      console.warn(`[prerender-seo] Failed to fetch properties: ${res.status}`);
      return [];
    }
    return await res.json() as DbProperty[];
  } catch (err) {
    console.warn('[prerender-seo] Could not fetch properties from DB:', err);
    return [];
  }
}

/**
 * Extracts a clean zone from location.
 */
function extractZone(location: string): string {
  if (!location || location.startsWith('http')) return 'Timișoara';
  return location.replace(/,?\s*(Timișoara|Timisoara|Timiș|Timis)\s*/gi, '').replace(/^Strada\s+/i, 'Str. ').trim() || 'Timișoara';
}

function getPropertyType(bedrooms: number | null): string {
  if (bedrooms === 1) return 'Garsonieră';
  if (bedrooms && bedrooms >= 2) return `Apartament ${bedrooms} camere`;
  return 'Apartament';
}

function buildPropertyRoutes(properties: DbProperty[]): PrerenderRoute[] {
  return properties.map((p) => {
    const zone = extractZone(p.location);
    const type = getPropertyType(p.bedrooms);
    const rooms = p.bedrooms || 1;
    const pricePart = p.capital_necesar
      ? `${p.capital_necesar.toLocaleString('ro-RO')}€`
      : p.base_price_per_night
      ? `${p.base_price_per_night}€/noapte`
      : '';

    const title = pricePart
      ? `${type} în ${zone}, Timișoara | ${pricePart} | RealTrust`
      : `${type} în ${zone}, Timișoara | RealTrust`;

    const descParts: string[] = [];
    descParts.push(`Descoperă acest ${type.toLowerCase()} situat în ${zone}`);
    if (p.floor) descParts[0] += `, etaj ${p.floor}`;
    descParts[0] += '.';
    if (p.roi_percentage) {
      descParts.push(`Ideal pentru investiție cu un randament estimat de ${p.roi_percentage}.`);
    }
    descParts.push('Administrare prin RealTrust inclusă.');
    const seoT = (p as { seo_title?: string | null }).seo_title?.trim();
    const seoD = (p as { seo_description?: string | null }).seo_description?.replace(/[✓\s]+/g, ' ').trim();
    const description = (seoD || descParts.join(' ')).slice(0, 160);
    const pp = p as { og_title?: string | null; og_description?: string | null; image_path?: string | null };
    const social = {
      ogTitle: pp.og_title?.trim() || undefined,
      ogDescription: pp.og_description?.trim() || undefined,
      ...(pp.image_path && /^https?:\/\//.test(pp.image_path) ? { image: pp.image_path } : {}),
    };
    const finalTitle = seoT ? `${seoT} | RealTrust`.slice(0, 70) : title;

    const canonical = `${BASE_URL}/proprietate/${p.slug}`;

    // Motorul real de rezervări (Pynbooking) pentru această unitate.
    const rawDbBookingUrl = (p.booking_url || '').trim();
    const bookingUrl = /^https?:\/\/\S+$/i.test(rawDbBookingUrl) ? rawDbBookingUrl : '';

    const reserveAction = bookingUrl
      ? {
          '@type': 'ReserveAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: bookingUrl,
            inLanguage: 'ro-RO',
            actionPlatform: [
              'http://schema.org/DesktopWebPlatform',
              'http://schema.org/MobileWebPlatform',
            ],
          },
          result: { '@type': 'LodgingReservation', name: p.name },
        }
      : null;

    // Regim hotelier (cazare) listings need a guest-facing title and
    // LodgingBusiness + HotelRoom structured data, not a sale listing.
    if ((p.listing_type || '').trim().toLowerCase() === 'cazare') {
      const cazareDescRaw = `Cazare regim hotelier în ${zone}, Timișoara. ${p.base_price_per_night ? `De la ${p.base_price_per_night}€/noapte. ` : ''}Parcare, Wi-Fi, self check-in. Rezervare directă, fără comision.`;
      const cazareBase = seoD || cazareDescRaw;
      const cazareDesc = cazareBase.length > 158 ? `${cazareBase.slice(0, 155).trimEnd()}…` : cazareBase;
      return {
        ...social,
        path: `/proprietate/${p.slug}`,
        title: seoT ? `${seoT} | RealTrust`.slice(0, 70) : `${p.name} - Cazare Regim Hotelier Timișoara | RealTrust`,
        description: cazareDesc,
        h1: `${p.name} — cazare regim hotelier în ${zone}, Timișoara`,
        canonical,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'LodgingBusiness',
            name: p.name,
            description: cazareDesc,
            url: canonical,
            priceRange: '€€',
            address: {
              '@type': 'PostalAddress',
              streetAddress: zone,
              addressLocality: 'Timișoara',
              addressRegion: 'Timiș',
              addressCountry: 'RO',
            },
          },
          {
            '@context': 'https://schema.org',
            '@type': 'HotelRoom',
            name: p.name,
            description: cazareDesc,
            url: canonical,
            numberOfRooms: rooms,
            ...(p.size && { floorSize: { '@type': 'QuantitativeValue', value: p.size, unitCode: 'MTK' } }),
            ...(p.base_price_per_night && {
              offers: {
                '@type': 'Offer',
                price: p.base_price_per_night,
                priceCurrency: 'EUR',
                availability: 'https://schema.org/InStock',
                url: `${canonical}#disponibilitate`,
              },
            }),
            ...(bookingUrl && { sameAs: bookingUrl }),
            ...(reserveAction && { potentialAction: reserveAction }),
          },
        ],
      };
    }

    return {
      ...social,
      path: `/proprietate/${p.slug}`,
      title: finalTitle,
      description,
      h1: `${type} de vânzare în ${zone}, Timișoara`,
      canonical,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'RealEstateListing',
          name: p.name,
          url: canonical,
          description,
          ...(p.capital_necesar && {
            offers: {
              '@type': 'Offer',
              price: p.capital_necesar,
              priceCurrency: 'EUR',
              availability: 'https://schema.org/InStock',
              url: canonical,
            },
          }),
          numberOfRooms: rooms,
          ...(p.size && { floorSize: { '@type': 'QuantitativeValue', value: p.size, unitCode: 'MTK' } }),
          address: {
            '@type': 'PostalAddress',
            addressLocality: 'Timișoara',
            addressRegion: 'Timiș',
            addressCountry: 'RO',
            ...(zone !== 'Timișoara' && { streetAddress: zone }),
          },
          ...(p.year_built && { yearBuilt: p.year_built }),
          ...(bookingUrl && { sameAs: bookingUrl }),
          ...(reserveAction && { potentialAction: reserveAction }),
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Acasă', item: `${BASE_URL}/` },
            { '@type': 'ListItem', position: 2, name: 'Proprietăți Timișoara', item: `${BASE_URL}/imobiliare` },
            { '@type': 'ListItem', position: 3, name: p.name, item: canonical },
          ],
        },
      ],
    };
  });
}

/**
 * Guest apartments live in src/data/properties.ts (static, not in the DB).
 * Parse the minimal SEO fields out of the source so each unit gets a
 * prerendered page with a "cazare regim hotelier" title, RO description and
 * LodgingBusiness + HotelRoom structured data.
 */
interface StaticGuestProperty {
  slug: string;
  name: string;
  location: string;
  capacity: number;
  bedrooms: number;
  bathrooms: number;
  size: number;
  pricePerNight: number;
  bookingUrl: string;
  rating: number;
  reviews: number;
  checkInTime: string;
  checkOutTime: string;
  amenities: string[];
  image?: string;
  images: string[];
  isActive: boolean;
}

/** slug → [lng, lat] parsed from src/utils/propertyGeo.ts */
function parseGuestGeo(): Record<string, [number, number]> {
  const file = path.resolve(process.cwd(), 'src/utils/propertyGeo.ts');
  if (!fs.existsSync(file)) return {};
  const src = fs.readFileSync(file, 'utf-8');
  const out: Record<string, [number, number]> = {};
  for (const m of src.matchAll(/'([a-z0-9-]+)':\s*\[\s*(-?[0-9.]+)\s*,\s*(-?[0-9.]+)\s*\]/g)) {
    out[m[1]] = [Number(m[2]), Number(m[3])];
  }
  return out;
}

export function parseStaticGuestProperties(): StaticGuestProperty[] {
  const file = path.resolve(process.cwd(), 'src/data/properties.ts');
  if (!fs.existsSync(file)) return [];
  const src = fs.readFileSync(file, 'utf-8');
  // Each property object is delimited by its `slug:` field; slice from one
  // slug declaration to the next.
  const slugPositions = Array.from(src.matchAll(/\n\s*slug:\s*"/g)).map((m) => m.index ?? 0);
  const blocks = slugPositions.map((start, i) =>
    src.slice(start, i + 1 < slugPositions.length ? slugPositions[i + 1] : src.length)
  );
  const num = (block: string, key: string): number => {
    const m = block.match(new RegExp(`${key}:\\s*([0-9.]+)`));
    return m ? Number(m[1]) : 0;
  };
  const str = (block: string, key: string): string => {
    const m = block.match(new RegExp(`${key}:\\s*"([^"]*)"`));
    return m ? m[1] : '';
  };
  const cdn = (folder: string, hotel: string, img: string) =>
    `https://d3hj7i5wny7p5d.cloudfront.net/upload/hotel/${folder}/${hotel}/${img}-m.jpg`;
  const out: StaticGuestProperty[] = [];
  for (const block of blocks) {
    const slug = str(block, 'slug');
    const name = str(block, 'name');
    if (!slug || !name) continue;
    const amenitiesMatch = block.match(/amenities:\s*\[([\s\S]*?)\]/);
    const amenities = amenitiesMatch
      ? Array.from(amenitiesMatch[1].matchAll(/"([^"]+)"/g)).map((m) => m[1])
      : [];
    const imagesMatch = block.match(/images:\s*\[([\s\S]*?)\]/);
    const images: string[] = [];
    if (imagesMatch) {
      for (const m of imagesMatch[1].matchAll(/pyn\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/g)) {
        images.push(cdn(m[1], m[2], m[3]));
      }
      for (const m of imagesMatch[1].matchAll(/"(https?:[^"]+)"/g)) images.push(m[1]);
    }
    out.push({
      slug,
      name,
      location: str(block, 'location'),
      capacity: num(block, 'capacity'),
      bedrooms: num(block, 'bedrooms'),
      bathrooms: num(block, 'bathrooms'),
      size: num(block, 'size'),
      pricePerNight: num(block, 'pricePerNight'),
      bookingUrl: str(block, 'bookingUrl'),
      rating: num(block, 'rating'),
      reviews: num(block, 'reviews'),
      checkInTime: str(block, 'checkInTime'),
      checkOutTime: str(block, 'checkOutTime'),
      amenities,
      image: images[0],
      images: images.slice(0, 6),
      isActive: !/\n\s{4}isActive:\s*false/.test(block),
    });
  }
  return out;
}

export function buildGuestPropertyRoutes(taken: Set<string>): PrerenderRoute[] {
  const geo = parseGuestGeo();
  return parseStaticGuestProperties()
    .filter((p) => p.isActive && !taken.has(`/proprietate/${p.slug}`))
    .map((p) => {
      const zone = extractZone(p.location);
      const canonical = `${BASE_URL}/proprietate/${p.slug}`;
      const shortName = p.name.replace(/\s+by RealTrust$/i, '').trim();
      const priceBit = p.pricePerNight ? ` de la ${p.pricePerNight}€` : '';
      // Titlu RO orientat pe intenția de căutare "cazare regim hotelier Timișoara".
      // Fără tăieturi în mijlocul cuvintelor: alegem varianta care încape în 60 car.
      const titleCandidates = [
        `${shortName} — Cazare Timișoara${priceBit}/noapte`,
        `${shortName} — Cazare Regim Hotelier Timișoara`,
        `${shortName} — Cazare Timișoara${priceBit}`,
        `${shortName} — Cazare Timișoara`,
      ];
      const title = titleCandidates.find((t) => t.length <= 60) || titleCandidates[3];
      const amenityBlob = p.amenities.join(' | ').toLowerCase();
      const highlights = [
        ['parcare', /parcare|parking|garaj/],
        ['Wi-Fi', /wi-?fi|internet/],
        ['self check-in', /self ?check|check-?in autonom|acces autonom|auto check|keybox|cutie cu chei/],
        ['aer condiționat', /aer condi/],
      ]
        .filter(([, re]) => (re as RegExp).test(amenityBlob))
        .map(([label]) => label as string);
      const amenityText = (highlights.length ? highlights : ['parcare', 'Wi-Fi', 'self check-in'])
        .slice(0, 2)
        .join(', ');
      const specs = [
        p.size ? `${p.size} mp` : '',
        p.bedrooms ? `${p.bedrooms} ${p.bedrooms === 1 ? 'dormitor' : 'dormitoare'}` : '',
        p.capacity ? `${p.capacity} oaspeți` : '',
      ].filter(Boolean).join(', ');
      // Descriere RO completă, sub 160 caractere, fără trunchiere la mijloc de frază.
      const priceRon = p.pricePerNight ? Math.round(p.pricePerNight * EUR_TO_RON) : 0;
      const buildDesc = (z: string, withAmenities: boolean, withRon = true) =>
        `Cazare regim hotelier Timișoara, ${z}${specs ? `: ${specs}` : ''}.${withAmenities ? ` ${amenityText}.` : ''}${p.pricePerNight ? ` De la ${p.pricePerNight}€${withRon ? ` (${priceRon} lei)` : ''}/noapte,` : ''} rezervare directă.`;
      const zoneShort = zone.replace(/\s*nr\.\s*/i, ' ');
      const descCandidates = [
        buildDesc(zoneShort, true),
        buildDesc(zoneShort, false),
        buildDesc(zoneShort.split(/\s+/).slice(0, 3).join(' '), true),
        buildDesc(zoneShort, true, false),
        buildDesc(zoneShort, false, false),
      ];
      const description =
        descCandidates.find((d) => d.length <= 158) ||
        `${descCandidates[1].slice(0, 155).trimEnd()}…`;

      const coords = geo[p.slug];
      const geoNode = coords
        ? { geo: { '@type': 'GeoCoordinates', latitude: coords[1], longitude: coords[0] } }
        : {};
      // Same builder and 1–10 scale as the rendered page (src/lib/reviewStructuredData).
      const aggregateRating = buildAggregateRating(p.rating, p.reviews);
      const ratingNode = aggregateRating ? { aggregateRating } : {};
      const amenityFeature = p.amenities.slice(0, 15).map((a) => ({
        '@type': 'LocationFeatureSpecification',
        name: a,
        value: true,
      }));

      // Motorul real de rezervări (Pynbooking) al unității — legat explicit
      // în datele structurate, ca Google/AI să știe unde se rezervă direct.
      const rawBookingUrl = (p.bookingUrl || '').trim();
      // Doar URL-uri reale http(s); placeholder-urile ("-", "#") sunt ignorate.
      const bookingUrl = /^https?:\/\/\S+$/i.test(rawBookingUrl) ? rawBookingUrl : '';

      const bookingNodes = bookingUrl
        ? {
            sameAs: bookingUrl,
            potentialAction: {
              '@type': 'ReserveAction',
              target: {
                '@type': 'EntryPoint',
                urlTemplate: bookingUrl,
                inLanguage: 'ro-RO',
                actionPlatform: [
                  'http://schema.org/DesktopWebPlatform',
                  'http://schema.org/MobileWebPlatform',
                ],
              },
              result: { '@type': 'LodgingReservation', name: p.name },
            },
          }
        : {};

      return {
        path: `/proprietate/${p.slug}`,
        title,
        description,
        h1: `${p.name} — cazare regim hotelier în ${zone}, Timișoara`,
        canonical,
        image: p.image,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'LodgingBusiness',
            '@id': `${canonical}#lodgingbusiness`,
            name: p.name,
            description,
            url: canonical,
            ...(p.images.length > 0 && { image: p.images }),
            priceRange: p.pricePerNight ? `€${p.pricePerNight}/noapte` : '€€',
            currenciesAccepted: 'EUR, RON',
            address: {
              '@type': 'PostalAddress',
              streetAddress: zone,
              addressLocality: 'Timișoara',
              addressRegion: 'Timiș',
              addressCountry: 'RO',
            },
            ...geoNode,
            ...ratingNode,
            ...(p.checkInTime && { checkinTime: p.checkInTime }),
            ...(p.checkOutTime && { checkoutTime: p.checkOutTime }),
            ...(p.amenities.length > 0 && { amenityFeature }),
            ...bookingNodes,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'HotelRoom',
            '@id': `${canonical}#hotelroom`,
            name: p.name,
            description,
            url: canonical,
            ...(p.images.length > 0 && { image: p.images }),
            containedInPlace: { '@id': `${canonical}#lodgingbusiness` },
            ...(p.bedrooms && { numberOfRooms: p.bedrooms }),
            ...(p.bedrooms && {
              bed: { '@type': 'BedDetails', numberOfBeds: p.bedrooms, typeOfBed: 'Queen' },
            }),
            ...(p.bathrooms && { numberOfBathroomsTotal: p.bathrooms }),
            ...(p.size && { floorSize: { '@type': 'QuantitativeValue', value: p.size, unitCode: 'MTK' } }),
            ...(p.capacity && {
              occupancy: { '@type': 'QuantitativeValue', maxValue: p.capacity, unitCode: 'C62' },
            }),
            ...(p.amenities.length > 0 && { amenityFeature }),
            ...(p.pricePerNight && {
              // Ofertă dublă: EUR (referință) + RON (lei) pentru SERP-ul din România.
              offers: [
                {
                  '@type': 'Offer',
                  price: p.pricePerNight,
                  priceCurrency: 'EUR',
                  availability: 'https://schema.org/InStock',
                  url: `${canonical}#disponibilitate`,
                  priceSpecification: {
                    '@type': 'UnitPriceSpecification',
                    price: p.pricePerNight,
                    priceCurrency: 'EUR',
                    unitCode: 'DAY',
                    unitText: 'noapte',
                  },
                },
                {
                  '@type': 'Offer',
                  price: Math.round(p.pricePerNight * EUR_TO_RON),
                  priceCurrency: 'RON',
                  availability: 'https://schema.org/InStock',
                  url: `${canonical}#disponibilitate`,
                  priceSpecification: {
                    '@type': 'UnitPriceSpecification',
                    price: Math.round(p.pricePerNight * EUR_TO_RON),
                    priceCurrency: 'RON',
                    unitCode: 'DAY',
                    unitText: 'noapte',
                  },
                },
              ],
            }),
            ...bookingNodes,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Acasă', item: `${BASE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Cazare Timișoara', item: `${BASE_URL}/cazare` },
              { '@type': 'ListItem', position: 3, name: p.name, item: canonical },
            ],
          },
        ],
      } satisfies PrerenderRoute;
    });
}

/**
 * Bloc de conținut tranzacțional pentru paginile de cartier — acoperă
 * intențiile comerciale „vânzări apartamente Timișoara” și
 * „închirieri Timișoara” cu limbaj natural și legături interne.
 */
function neighborhoodTransactionBlock(zone: string): string {
  return `
    <h3>Vânzări apartamente Timișoara și închirieri în ${zone}</h3>
    <p>RealTrust intermediază <strong>vânzări apartamente Timișoara</strong> și <strong>închirieri Timișoara</strong> în ${zone}: evaluare corectă a prețului, promovare profesională, verificarea cumpărătorilor și a chiriașilor, plus asistență la semnarea contractului. Pentru proprietarii care preferă randament mai mare, aceeași locuință poate trece în administrare în regim hotelier.</p>
    <p>Vezi toate <a href="${BASE_URL}/servicii-imobiliare">serviciile imobiliare din Timișoara</a>, cere o <a href="${BASE_URL}/evaluare-gratuita">evaluare gratuită</a> sau compară randamentul cu <a href="${BASE_URL}/pentru-proprietari">administrarea în regim hotelier</a>.</p>
  `;
}

export function buildStaticRoutes(): PrerenderRoute[] {
  const routes: PrerenderRoute[] = [];

  // /servicii-imobiliare — pagina pilon pentru intențiile tranzacționale
  routes.push({
    path: '/servicii-imobiliare',
    title: 'Vânzări Apartamente Timișoara și Închirieri Timișoara | RealTrust',
    description: 'Servicii imobiliare în Timișoara: vânzări, închirieri, evaluare gratuită și administrare de proprietăți cu RealTrust.',
    h1: 'Servicii imobiliare în Timișoara — vânzări, închirieri și administrare',
    canonical: `${BASE_URL}/servicii-imobiliare`,
    seoBody: `
      <h2>Vânzări apartamente Timișoara</h2>
      <p>Intermediem <strong>vânzări apartamente Timișoara</strong> în Cetate, Iosefin, Fabric, Complex Studențesc, Dumbrăvița și zona Aradului: stabilirea prețului pe baza tranzacțiilor reale, fotografie și promovare profesională, filtrarea cumpărătorilor și asistență juridică până la notar.</p>
      <h2>Închirieri Timișoara</h2>
      <p>Pentru <strong>închirieri Timișoara</strong> gestionăm anunțul, vizionările, verificarea chiriașilor, contractul și predarea locuinței. Acoperim cererea din partea angajaților companiilor locale și a studenților, atât pe termen lung, cât și pe termen scurt.</p>
      <h2>Administrare în regim hotelier</h2>
      <p>Proprietarii care vor un randament mai mare pot trece apartamentul în administrare completă sub brandul ApArt Hotel by RealTrust: listare, tarifare dinamică, curățenie, mentenanță și raportare financiară lunară.</p>
      <p>Legături utile: <a href="${BASE_URL}/pentru-proprietari">pentru proprietari</a>, <a href="${BASE_URL}/investitii">investiții imobiliare</a>, <a href="${BASE_URL}/preturi">prețuri și comisioane</a>, <a href="${BASE_URL}/cartiere">apartamente pe cartiere</a>, <a href="${BASE_URL}/evaluare-gratuita">evaluare gratuită</a>, <a href="${BASE_URL}/contact">contact</a>.</p>
    `,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'RealEstateAgent',
        name: 'RealTrust — Servicii imobiliare Timișoara',
        url: `${BASE_URL}/servicii-imobiliare`,
        telephone: '+40799069256',
        areaServed: [
          { '@type': 'City', name: 'Timișoara' },
          { '@type': 'AdministrativeArea', name: 'Județul Timiș' },
        ],
        address: { '@type': 'PostalAddress', addressLocality: 'Timișoara', addressRegion: 'Timiș', addressCountry: 'RO' },
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: 'Servicii imobiliare RealTrust',
          itemListElement: [
            { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Vânzări apartamente Timișoara' } },
            { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Închirieri Timișoara' } },
            { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Administrare apartamente în regim hotelier' } },
            { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Evaluare gratuită proprietate' } },
          ],
        },
      },
    ],
  });

  // Homepage — overrides dist/index.html with rich SEO body so crawlers
  // (Firecrawl, Bingbot, AI Overviews) see local entities without JS.
  routes.push({
    path: '/',
    title: HOMEPAGE_SEO.ro.title,
    description: HOMEPAGE_SEO.ro.description,
    h1: HOMEPAGE_SEO.ro.h1,
    canonical: `${BASE_URL}/`,
    seoBody: `${HOMEPAGE_AUTHORITY_BODY}${HOMEPAGE_PRERENDER_BODY}`,
    // Entity nodes come verbatim from orgIdentity so the static HTML and the
    // runtime homepage describe the same legal organization, agency and hotel.
    jsonLd: [ORGANIZATION_SCHEMA, REAL_ESTATE_AGENT_SCHEMA, { ...LODGING_BUSINESS_SCHEMA, aggregateRating: brandAggregateRating() }],
  });

  // /cartiere
  routes.push({
    path: '/cartiere',
    title: 'Imobiliare Timișoara — Apartamente pe Zone | RealTrust',
    description: 'Explorează apartamentele de vânzare din Timișoara pe zone: Girocului, Aradului, Circumvalațiunii, Șagului, Complex Studențesc, Calea Lipovei.',
    h1: 'Apartamente de Vânzare în Timișoara',
    canonical: `${BASE_URL}/cartiere`,
    seoBody: HOMEPAGE_SEO_BODY,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'LocalBusiness',
      name: 'RealTrust Imobiliare Timișoara',
      description: 'Agenție imobiliară premium din Timișoara specializată în vânzări, investiții și administrare apartamente în regim hotelier.',
      url: `${BASE_URL}/cartiere`,
      telephone: '+40799069256',
      address: { '@type': 'PostalAddress', addressLocality: 'Timișoara', addressRegion: 'Timiș', addressCountry: 'RO' },
    },
  });


  // Neighborhood pages
  for (const n of neighborhoods) {
    const faqSchema = n.faq.length > 0 ? {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: n.faq.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    } : null;

    routes.push({
      path: `/imobiliare-timisoara/${n.slug}`,
      title: `Apartamente ${n.name} Timișoara | RealTrust Imobiliare`,
      description: `Apartamente de vânzare în ${n.fullName}, Timișoara. Prețuri de la ${n.avgPrice.toLocaleString('ro-RO')} €/mp, administrare RealTrust inclusă.`,
      h1: `Apartamente de vânzare în ${n.fullName}, Timișoara`,
      canonical: `${BASE_URL}/imobiliare-timisoara/${n.slug}`,
      seoBody: `${(n as Neighborhood).seoBody ?? ''}${neighborhoodTransactionBlock(n.fullName)}`,
      jsonLd: faqSchema ? [
        {
          '@context': 'https://schema.org',
          '@type': 'RealEstateListing',
          name: `Apartamente ${n.fullName} Timișoara`,
          url: `${BASE_URL}/imobiliare-timisoara/${n.slug}`,
          address: { '@type': 'PostalAddress', addressLocality: 'Timișoara', addressRegion: 'Timiș', addressCountry: 'RO' },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'RealEstateAgent',
          name: `RealTrust — ${n.fullName}, Timișoara`,
          url: `${BASE_URL}/imobiliare-timisoara/${n.slug}`,
          telephone: '+40799069256',
          areaServed: { '@type': 'Place', name: `${n.fullName}, Timișoara` },
          address: { '@type': 'PostalAddress', addressLocality: 'Timișoara', addressRegion: 'Timiș', addressCountry: 'RO' },
        },
        faqSchema,
      ] : {
        '@context': 'https://schema.org',
        '@type': 'RealEstateListing',
        name: `Apartamente ${n.fullName} Timișoara`,
        url: `${BASE_URL}/imobiliare-timisoara/${n.slug}`,
        address: { '@type': 'PostalAddress', addressLocality: 'Timișoara', addressRegion: 'Timiș', addressCountry: 'RO' },
      },
    });
  }

  // Calculator ROI
  routes.push({
    path: '/calculator-randament',
    title: 'Randament imobiliar Timișoara | Calculator RealTrust',
    description: 'Calculator de randament imobiliar Timișoara: compară chiria vs regimul hotelier pe chirii reale din fiecare zonă. Afli venitul net lunar estimat în 3 pași.',
    // Must match the React H1 in src/pages/CalculatorROI.tsx; H2/H3 mirror its sections.
    h1: 'Calculator de randament imobiliar Timișoara',
    canonical: `${BASE_URL}/calculator-randament`,
    seoBody: `
      <h2>Cât poate produce proprietatea ta?</h2>
      <p>Compară chiria clasică cu regimul hotelier pe chirii reale din zona ta. Randament net estimat în regim hotelier: 6,5–9,4% pe an (estimare, nu garanție).</p>
      <p>Alegi tipul proprietății, locația și suprafața cu dotările, apoi primești venitul net lunar estimat pentru ambele variante.</p>
      <h2>Costuri de achiziție</h2>
      <p>La prețul apartamentului se adaugă notarul, comisionul agenției, TVA-ul când este cazul și mobilarea.</p>
      <h2>Venituri: chirie clasică vs. regim hotelier</h2>
      <p>Chiria clasică aduce un venit predictibil; regimul hotelier depinde de tariful pe noapte, ocupare și sezon.</p>
      <h2>Costuri operaționale (mentenanță, utilități)</h2>
      <p>Calculatorul include canale estimate 15%, utilități estimate 120 €/lună și administrare 20% + TVA din încasările nete (ce virează efectiv Booking/Airbnb). Utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului; menaj separat. Cifrele nu includ TVA pe comision.</p>
      <h2>Taxe și impozite — proprietate Timișoara</h2>
      <p>Impozitul local pe clădire, impozitul pe venit, CASS și taxa turistică municipală.</p>
      <h2>Rata de ocupare</h2>
      <p>Calculatorul folosește 70%, în intervalul anual asumat 65–75%.</p>
      <h2>Cash flow și amortizare</h2>
      <p>Cash flow-ul lunar este venitul brut minus administrarea, utilitățile, mentenanța, rata creditului (dacă există) și taxele.</p>
      <h2>Glosarul investitorului imobiliar</h2>
      <p>ROI, yield brut și net, cash flow, amortizare, DAE, ADR și RevPAR, explicate pe scurt.</p>
      <h2>Întrebări frecvente despre randament imobiliar</h2>
      <p>Vezi și <a href="${BASE_URL}/analiza-roi-apartament" tabindex="-1">analiza de randament personalizată</a> și <a href="${BASE_URL}/catalog-investitii" tabindex="-1">catalogul de investiții</a>.</p>
    `,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Calculator de randament imobiliar Timișoara',
      description: 'Calculator randament imobiliar Timișoara: chirie vs hotelier, venit net lunar estimat pe zone',
      operatingSystem: 'Web',
      inLanguage: 'ro-RO',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
      url: `${BASE_URL}/calculator-randament`,
      applicationCategory: 'FinanceApplication',
    },
  });

  // Analiza ROI Apartament
  routes.push({
    path: '/analiza-roi-apartament',
    title: PUBLIC_ROUTE_SEO['/analiza-roi-apartament'].ro.title,
    description: PUBLIC_ROUTE_SEO['/analiza-roi-apartament'].ro.description,
    h1: PUBLIC_ROUTE_SEO['/analiza-roi-apartament'].ro.h1,
    canonical: `${BASE_URL}/analiza-roi-apartament`,
    seoBody: `
      <h2>Randament investiții imobiliare și analiză profit apartament România</h2>
      <p>Pagina de analiză a randamentului apartamentului oferă un calculator interactiv pentru investitori care vor să compare chiria clasică, administrarea în regim hotelier și aprecierea capitalului. Modelul folosește ocupare de 70%, administrare 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb); utilități la proprietar, fără reducerea bazei comisionului și scenarii de randament pentru apartamente standard, RealTrust standard și complex premium.</p>
      <h2>Complexe rezidențiale recomandate pentru randament</h2>
      <p>Analiza conectează direct investitorii cu <a href="${BASE_URL}/ansambluri-rezidentiale" tabindex="-1">secțiunea Complexe</a>, inclusiv City of Mara, Ateneo și Fructus Plaza — zone unde randamentul depinde de poziționare, cerere corporate, lichiditate și calitatea administrării.</p>
      ${ANALYSIS_PRERENDER_BODY}
    `,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'FinancialProduct',
        name: 'Analiză Randament Apartament România',
        description: 'Calculator pentru randament investiții imobiliare, profit apartament și evoluția prețurilor în România.',
        url: `${BASE_URL}/analiza-roi-apartament`,
        provider: { '@type': 'RealEstateAgent', name: 'RealTrust' },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          { '@type': 'Question', name: 'Cum se calculează randamentul unei investiții imobiliare?', acceptedAnswer: { '@type': 'Answer', text: 'Randamentul net se calculează împărțind venitul anual după costuri la valoarea totală a investiției.' } },
          { '@type': 'Question', name: 'De ce sunt importante complexele rezidențiale în analiză randament?', acceptedAnswer: { '@type': 'Answer', text: 'Complexele noi au cerere mai bună, costuri previzibile și poziționare mai ușor de promovat către chiriași sau oaspeți premium.' } },
        ],
      },
    ],
  });

  routes.push({
    path: '/complexe/city-of-mara',
    title: 'Apartamente City of Mara Timișoara | Vânzare apartamente noi',
    description: 'Apartamente City of Mara Timișoara: investiții imobiliare Timișoara centru, randament estimat, tipuri de apartamente și disponibilități actualizate.',
    h1: 'Apartamente City of Mara Timișoara pentru locuire premium și investiție',
    canonical: `${BASE_URL}/complexe/city-of-mara`,
    seoBody: `
      <h2>Apartamente City of Mara — investiții imobiliare Timișoara centru</h2>
      <p>City of Mara este un complex rezidențial central din Timișoara, potrivit pentru cumpărători care caută apartamente noi, parcare, acces rapid către Iulius Town și potențial de randament prin închiriere sau regim hotelier.</p>
      <h2>Vânzare apartamente noi City of Mara</h2>
      <p>RealTrust oferă consultanță pentru selecția unităților disponibile, analiză randament, comparație cu Ateneo și Fructus Plaza și solicitare rapidă a listei actualizate de disponibilități.</p>
    `,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'ApartmentComplex',
      name: 'City of Mara Timișoara',
      url: `${BASE_URL}/complexe/city-of-mara`,
      address: { '@type': 'PostalAddress', addressLocality: 'Timișoara', addressRegion: 'Timiș', addressCountry: 'RO' },
    },
  });

  // Piața imobiliară
  routes.push({
    path: '/piata-imobiliara-timisoara',
    title: 'Piața Imobiliară Timișoara 2026 — Prețuri și Tendințe | RealTrust',
    description: 'Prețuri medii pe metru pătrat în Timișoara, tendințe piață imobiliară 2026. Cele mai scumpe și accesibile cartiere. Date actualizate lunar.',
    h1: 'Piața Imobiliară Timișoara — Aprilie 2026',
    canonical: `${BASE_URL}/piata-imobiliara-timisoara`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: 'Piața Imobiliară Timișoara 2026',
      url: `${BASE_URL}/piata-imobiliara-timisoara`,
    },
  });

  // Evaluare gratuită
  routes.push({
    path: '/evaluare-gratuita',
    title: 'Evaluare Gratuită Proprietate Timișoara | RealTrust',
    description: 'Solicită o evaluare gratuită pentru proprietatea ta din Timișoara. Răspundem în maxim 24 de ore cu o estimare personalizată.',
    h1: 'Evaluare Gratuită a Proprietății',
    canonical: `${BASE_URL}/evaluare-gratuita`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: 'Evaluare Gratuită Proprietate',
      description: 'Evaluare gratuită a proprietății tale din Timișoara de către echipa RealTrust',
      url: `${BASE_URL}/evaluare-gratuita`,
      provider: { '@type': 'Organization', name: 'RealTrust' },
    },
  });

  // /despre-noi — page about the team and company (NOT a service pillar)
  routes.push({
    path: '/despre-noi',
    title: 'Despre RealTrust: Imobiliare & Regim Hotelier Timișoara',
    description: `Echipa RealTrust: experți în imobiliare și regim hotelier Timișoara. ${HOST_TRUST.managedProperties} proprietăți administrate cu randament net estimat 6,5–9,4%. Contactează-ne acum!`,
    h1: 'Echipa din spatele RealTrust Timișoara',
    canonical: `${BASE_URL}/despre-noi`,
    seoBody: `
      ${ENTITY_DEFINITION_HTML}
      <h2>Despre echipa RealTrust Timișoara</h2>
      <p>RealTrust este o echipă locală din Timișoara, coordonată de Adrian Costi (Fondator & CEO), specializată în <strong>consultanță imobiliară Timișoara</strong>, administrare proprietăți și regim hotelier.</p>
      <h3>Misiune, transparență și rezultate măsurabile</h3>
      <p>Oferim <strong>evaluare apartament Timișoara</strong> gratuită, analiză de <strong>randament chirie Timișoara</strong> versus regim hotelier, și comunicare transparentă pentru fiecare colaborare — randament net estimat 6,5–9,4% pe cele ${HOST_TRUST.managedProperties} proprietăți administrate.</p>
      <h3>Cuprins pagină</h3>
      <ul>
        <li>Misiunea noastră</li>
        <li>Povestea RealTrust & ApArt Hotel</li>
        <li>Două branduri, servicii complete</li>
        <li>Valorile companiei</li>
        <li>Date de contact</li>
        <li>Întrebări frecvente</li>
      </ul>
    `,
    jsonLd: [ENTITY_QUESTION_SCHEMA(`${BASE_URL}/despre-noi`), {
      '@context': 'https://schema.org',
      '@type': 'AboutPage',
      name: 'Despre RealTrust Timișoara',
      url: `${BASE_URL}/despre-noi`,
      mainEntity: {
        '@type': 'RealEstateAgent',
        name: 'RealTrust',
        url: `${BASE_URL}/despre-noi`,
        telephone: '+40799069256',
        areaServed: 'Timișoara',
        address: { '@type': 'PostalAddress', addressLocality: 'Timișoara', addressRegion: 'Timiș', addressCountry: 'RO' },
        founder: { '@type': 'Person', name: 'Adrian Costi', jobTitle: 'Fondator & CEO' },
      },
    }],
  });

  // /contact — NAP page (address, phone, hours) + entity definition
  routes.push({
    path: '/contact',
    title: 'Contact RealTrust & ApArt Hotel Timișoara | Telefon, WhatsApp',
    description: 'Contact RealTrust & ApArt Hotel Timișoara: telefon și WhatsApp +40 799 069 256, info@realtrust.ro. Consultanță la distanță, vizionări direct la proprietate.',
    // Must match the React H1 in src/pages/ContactPage.tsx.
    h1: 'Contact RealTrust & ApArt Hotel Timișoara',
    canonical: `${BASE_URL}/contact`,
    seoBody: `
      ${ENTITY_DEFINITION_HTML}
      <h2>Date de contact RealTrust Timișoara</h2>
      <p>Telefon și WhatsApp: +40 799 069 256. E-mail: info@realtrust.ro. ${CONTACT_HOURS.long.ro}. Suport oaspeți ApArt Hotel 24/7 prin WhatsApp.</p>
      <h2>Consultanță la distanță și vizionări la proprietate</h2>
      <p>Nu primim clienți într-un birou: evaluările, consultanța și administrarea se fac telefonic, pe WhatsApp sau online, iar vizionările se programează direct la proprietate.</p>
      <h2>Zonele din Timișoara în care lucrăm</h2>
      <p>Centru / Cetate, <a href="${BASE_URL}/imobiliare-timisoara/iosefin" tabindex="-1">Iosefin</a>, Fabric, <a href="${BASE_URL}/imobiliare-timisoara/dumbravita" tabindex="-1">Dumbrăvița</a> și <a href="${BASE_URL}/imobiliare-timisoara/zona-aradului" tabindex="-1">Zona Aradului</a>.</p>
      <h3>Proprietari</h3>
      <p>Administrare în regim hotelier, vânzare sau închiriere — <a href="${BASE_URL}/pentru-proprietari" tabindex="-1">detalii pentru proprietari</a>.</p>
      <h3>Cumpărători și chiriași</h3>
      <p>Apartamente de vânzare și închiriere în Timișoara — <a href="${BASE_URL}/imobiliare" tabindex="-1">vezi anunțurile</a>.</p>
      <h3>Oaspeți ApArt Hotel</h3>
      <p>Cazare în apartamente din Timișoara — <a href="${BASE_URL}/cazare" tabindex="-1">vezi cazarea</a>.</p>
      <p>Date juridice: SC Imo Business Centrum SRL, Timișoara, județul Timiș.</p>
    `,
    jsonLd: [
      ENTITY_QUESTION_SCHEMA(`${BASE_URL}/contact`),
      {
        '@context': 'https://schema.org',
        '@type': 'ContactPage',
        name: 'Contact RealTrust Timișoara',
        url: `${BASE_URL}/contact`,
        mainEntity: {
          '@type': 'RealEstateAgent',
          '@id': `${BASE_URL}/#realestateagent`,
          name: 'RealTrust',
          url: BASE_URL,
          telephone: '+40799069256',
          email: 'info@realtrust.ro',
          openingHours: CONTACT_HOURS.schemaText,
          areaServed: { '@type': 'City', name: 'Timișoara' },
          address: {
            '@type': 'PostalAddress',
            addressLocality: 'Timișoara',
            addressRegion: 'Timiș',
            postalCode: '300125',
            addressCountry: 'RO',
          },
          contactPoint: {
            '@type': 'ContactPoint',
            telephone: '+40799069256',
            email: 'info@realtrust.ro',
            contactType: 'customer service',
            areaServed: 'RO',
            availableLanguage: ['Romanian', 'English'],
          },
        },
      },
    ],
  });

  // /zone-investitii-timisoara — comparație zone pentru investiții
  routes.push({
    path: '/zone-investitii-timisoara',
    title: 'Cele mai bune zone pentru investiții imobiliare în Timișoara | RealTrust',
    description: 'Comparație între zonele din Timișoara pentru investiții: preț, chirie realizabilă, potențial de regim hotelier, cerere, lichiditate și risc, zonă cu zonă.',
    h1: 'Cele mai bune zone pentru investiții imobiliare în Timișoara',
    canonical: `${BASE_URL}/zone-investitii-timisoara`,
    seoBody: `
      <h2>Comparație între zonele din Timișoara</h2>
      <p>Analiză pe zone — Centru/Cetate, Iosefin, Fabric, Circumvalațiunii, Calea Aradului, Calea Lipovei, Complex Studențesc, Girocului, Calea Șagului, Dumbrăvița și Giroc — după preț de achiziție, chirie realizabilă, potențial de <strong>regim hotelier</strong>, intensitatea cererii, lichiditate la revânzare și riscuri specifice.</p>
      <p>Indicii de preț sunt estimări interne RealTrust, nu date oficiale de tranzacționare. Ipotezele de randament folosite sunt ocupare 70%, administrare 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb); utilități la proprietar, fără reducerea bazei comisionului și randament net de referință 9,4% pe an.</p>
    `,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: 'Cele mai bune zone pentru investiții imobiliare în Timișoara',
      url: `${BASE_URL}/zone-investitii-timisoara`,
      inLanguage: 'ro-RO',
      about: { '@type': 'Place', name: 'Timișoara, Timiș, România' },
    },
  });

  // /ghid-evaluare-apartament-timisoara — ghid metodologic de evaluare
  routes.push({
    path: '/ghid-evaluare-apartament-timisoara',
    title: 'Cum se evaluează un apartament în Timișoara — ghid pas cu pas | RealTrust',
    description: 'Ghid de evaluare pentru apartamentele din Timișoara: suprafață, etaj, an de construcție, compartimentare, parcare, finisaje, comparabile, venit potențial și randament net.',
    h1: 'Cum se evaluează un apartament în Timișoara',
    canonical: `${BASE_URL}/ghid-evaluare-apartament-timisoara`,
    seoBody: `
      <h2>Factorii care determină valoarea unui apartament</h2>
      <p>Suprafața utilă din cartea funciară, etajul, anul construcției și structura, poziționarea exactă, compartimentarea, parcarea, balconul sau terasa, orientarea, finisajele, eficiența energetică și costurile de întreținere.</p>
      <h3>De la valoare la randament</h3>
      <p>Comparabilele din același perimetru se corectează cu marja de negociere, iar pentru un apartament de investiție se estimează separat chiria clasică și venitul din <strong>regim hotelier</strong> (ocupare 70%, administrare 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb); utilități la proprietar, fără reducerea bazei comisionului), pentru a obține randamentul net raportat la capitalul total investit.</p>
    `,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: 'Cum se evaluează un apartament în Timișoara',
      url: `${BASE_URL}/ghid-evaluare-apartament-timisoara`,
      inLanguage: 'ro-RO',
      about: { '@type': 'Place', name: 'Timișoara, Timiș, România' },
    },
  });

  // /autor/adrian-costi — profil editorial (E-E-A-T)
  routes.push({
    path: '/autor/adrian-costi',
    title: 'Adrian Costi — Fondator RealTrust Timișoara | Autor articole imobiliare',
    description: `Adrian Costi, fondator și CEO RealTrust Timișoara, activ din ${REAL_ESTATE_SINCE} în tranzacții și administrare de proprietăți. Autorul ghidurilor despre investiții, regim hotelier și evaluare.`,
    h1: 'Adrian Costi',
    canonical: `${BASE_URL}/autor/adrian-costi`,
    seoBody: `
      <h2>Fondator &amp; CEO RealTrust</h2>
      <p>Adrian Costi este fondatorul și CEO-ul RealTrust (Imo Business Centrum SRL), companie imobiliară din Timișoara, activ din ${REAL_ESTATE_SINCE} în tranzacții și administrare de proprietăți în Timișoara și vestul României. Coordonează direct administrarea celor ${HOST_TRUST.managedProperties} proprietăți din portofoliu, operate în regim hotelier sub brandul ApArt Hotel.</p>
    `,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      url: `${BASE_URL}/autor/adrian-costi`,
      inLanguage: 'ro-RO',
      mainEntity: {
        '@type': 'Person',
        '@id': `${BASE_URL}/despre-noi#adrian-costi`,
        name: 'Adrian Costi',
        jobTitle: 'Fondator & CEO RealTrust',
        url: `${BASE_URL}/autor/adrian-costi`,
        sameAs: ['https://www.linkedin.com/in/costi-adrian-2b50931a'],
        worksFor: {
          '@type': 'Organization',
          name: 'RealTrust',
          legalName: 'Imo Business Centrum SRL',
          url: BASE_URL,
        },
      },
    },
  });

  // /intrebari-frecvente — FAQ hub (regim hotelier, administrare, ROI)
  routes.push({
    path: '/intrebari-frecvente',
    title: 'Întrebări Frecvente Regim Hotelier & Administrare Timișoara | RealTrust',
    description: 'Răspunsuri despre regim hotelier, administrare apartamente și randament (randament net estimat 6,5–9,4%) în Timișoara: autorizații, taxe, contract, daune și încasări.',
    h1: 'Întrebări frecvente despre regim hotelier, administrare și randament',
    canonical: `${BASE_URL}/intrebari-frecvente`,
    seoBody: `
      <h2>Regim hotelier, administrare și randament în Timișoara</h2>
      <p>Răspunsuri pentru proprietarii din Timișoara: ce este <strong>regimul hotelier</strong>, ce autorizații sunt necesare (clasificare, DSP, ISU, taxă hotelieră), ce include comisionul de <strong>administrare apartamente Timișoara</strong> și cum se ajunge la un randament net de 9,4% pe an.</p>
      <h3>Teme acoperite</h3>
      <ul>
        <li>Regim hotelier vs. chirie clasică</li>
        <li>Randament imobiliar realist și comisionul de administrare 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb)</li>
        <li>Autorizații și legislație</li>
        <li>Taxe locale în Timișoara</li>
        <li>Contract, preaviz și daune</li>
        <li>Curățenie, mentenanță și raportare</li>
      </ul>
    `,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Ce este regimul hotelier?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Regimul hotelier presupune închirierea apartamentului pe termen scurt (noapte/câteva nopți), cu servicii de tip hotel: curățenie, lenjerie, check-in și suport oaspeți.',
          },
        },
        {
          '@type': 'Question',
          name: 'Ce randament pot obține în Timișoara?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Randamentul net estimat este 6,5–9,4% pe an, calculat la o ocupare de 70% și după comisionul de administrare 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb) pentru management, taxe și costuri operaționale.',
          },
        },
        {
          '@type': 'Question',
          name: 'Ce include serviciul de administrare RealTrust?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Listare și optimizare pe platforme, dynamic pricing, comunicare cu oaspeții, check-in/check-out, curățenie și lenjerie, mentenanță, raportare lunară și încasări.',
          },
        },
      ],
    },
  });



  // /cazare is the canonical stays hub. /oaspeti is the older address for the
  // same page: it still ships HTML, but it self-declares /cazare as canonical
  // and is kept out of the index so the two don't compete.
  for (const path of ['/oaspeti', '/cazare']) {
    const isLegacy = path === '/oaspeti';
    routes.push({
      path,
      noindex: isLegacy,
      title: 'Cazare Premium Timișoara — Apartamente Regim Hotelier | RealTrust',
      description: 'Apartamente premium pentru cazare în Timișoara: check-in flexibil, rezervare directă, locații lângă Iulius Town, Centru, Spitalul Județean și Aeroport.',
      h1: 'Cazare Premium pentru Oaspeți în Timișoara',
      canonical: `${BASE_URL}/cazare`,
      seoBody: `
        <h2>Apartamente premium pentru oaspeți în Timișoara</h2>
        <p>Listăm apartamentele disponibile pentru cazare în <strong>regim hotelier Timișoara</strong>, cu check-in flexibil, rezervare directă și filtrare după locație, preț, rating și capacitate.</p>
        <h3>Cazare business, city break și sejururi medicale</h3>
        <p>Oferta include apartamente aproape de Iulius Town, Complex Studențesc, Centru, Spitalul Județean, <strong>Continental Automotive Timișoara</strong>, <strong>Nokia Timișoara</strong> și Aeroportul Internațional Timișoara — ideale pentru turiști, familii, expați și călători business.</p>
      `,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Cazare Premium Timișoara',
        url: `${BASE_URL}/cazare`,
      },
    });
  }

  // /investitii — investor-focused pillar page (distinct from /pentru-proprietari)
  routes.push({
    path: '/investitii',
    title: 'Investiții imobiliare Timișoara | RealTrust',
    description: 'Investiții imobiliare în Timișoara cu analiză de randament și administrare profesională. Randament net estimat de 6,5–9,4%, în funcție de proprietate și ocupare.',
    h1: 'Investiții Imobiliare Timișoara: Ghid Complet pentru Randament Profitabil',
    canonical: `${BASE_URL}/investitii`,
    seoBody: `
      <h2>Tipuri de investiții imobiliare în Timișoara</h2>
      <p>Ca <strong>consultant imobiliar Timișoara</strong>, RealTrust structurează portofoliul de oportunități pentru investitori pe trei direcții clare: <strong>investiții în regim hotelier</strong> (randament net estimat 6,5–9,4% anual), <strong>investiții buy-to-let</strong> pentru chirii pe termen lung (randament 6–7% brut) și <strong>flip imobiliar</strong> cu renovare strategică pentru revânzare (marjă 15–20% în 8–14 luni). Fiecare oportunitate include due diligence complet, proiecții randament conservative și administrare profesională inclusă.</p>

      <h2>Evoluție prețuri imobiliare Timișoara 2020–2026</h2>
      <p><strong>Evoluție prețuri imobiliare Timișoara</strong>: media €/mp a crescut de la 1.250 € (2020) la 1.890 € (Q1 2026), cu un CAGR de aproximativ 7,1%. Cele mai puternice creșteri s-au înregistrat în Circumvalațiunii / City of Mara (+48%) și Complex Studențesc (+41%). Prognoză 2026–2028: apreciere medie 5–8% anual, susținută de cererea din partea companiilor mari (Continental, Nokia, Hella, Flex, Atos) și de fluxul universitar (UVT, UPT, UMF — peste 40.000 studenți activi).</p>

      <h2>Analiza zonelor cheie din Timișoara pentru investitori</h2>
      <p>Cele mai performante micro-piețe pentru investitori în 2026: <strong>Centru / Cetate</strong> (apreciere capital + venit dual din business travel și turism), <strong>Complex Studențesc</strong> (cerere constantă în timpul anului universitar, randament net estimat 6,5–9,4%), <strong>Calea Aradului</strong> (proximitate Aeroport + Continental Automotive — chiriași business cu venituri mari) și <strong>Dumbrăvița / Ghiroda</strong> (case noi, profil familial, apreciere capital peste media orașului).</p>

      <h3>Investiții în regim hotelier — randament net estimat</h3>
      <p>Modelul nostru de <strong>regim hotelier Timișoara</strong> generează randament net estimat 6,5–9,4% pe portofoliul administrat (${HOST_TRUST.managedProperties} proprietăți). Include marketing pe Booking, Airbnb și platforme directe, check-in / check-out 24/7, curățenie hotelieră, mentenanță, raportare lunară și yield management dinamic. Comision 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb) + 15–23% comision platforme. Capital necesar de la 75.000 € pentru o garsonieră în Centru sau Complex Studențesc.</p>

      <h3>Calculator taxe notariale și costuri tranzacție</h3>
      <p>Costurile complete pentru cumpărarea unui apartament în Timișoara includ: <strong>onorariu notarial</strong> (~1% din valoarea tranzacției, conform grilei Camerei Notarilor Timiș), <strong>impozit pe tranzacție</strong> (3% peste 450.000 RON pentru proprietăți deținute sub 3 ani de vânzător; 1% peste 3 ani — suportat de vânzător), <strong>taxe ANCPI</strong> (intabulare ~0,15% + tarife fixe), <strong>comision agenție</strong> (2% RealTrust). Exemplu: pentru un apartament de 100.000 €, costurile suplimentare ale cumpărătorului sunt aproximativ 3.500–4.500 €. Folosește <a href="${BASE_URL}/calculator-randament" tabindex="-1">calculatorul randament imobiliar (ROI)</a> pentru proiecția completă a investiției.</p>

      <h3>Credit ipotecar Timișoara — finanțare investiții</h3>
      <p>Consultanță gratuită <strong>credit ipotecar Timișoara</strong> prin parteneriatele cu BCR, BRD, Raiffeisen, ING și Banca Transilvania. Pentru investiții optime: avans 25–35%, perioadă 25–30 ani, DAE competitiv 6,5–7,5% (aprilie 2026). Te ajutăm să compari ofertele și să optimizezi structura financiară pentru maximizarea cash-flow-ului lunar.</p>

      <h3>Consultant imobiliar Timișoara — due diligence complet</h3>
      <p>Ca <strong>consultant imobiliar Timișoara</strong> de top, RealTrust verifică pentru fiecare oportunitate: situația juridică (extras CF actualizat, sarcini, litigii), starea tehnică (expertiză structurală, instalații), eficiența energetică, istoricul tranzacțiilor și potențialul real de venit (analiză comparabilă cu portofoliul nostru de ${HOST_TRUST.managedProperties} proprietăți administrate). Raportul complet de due diligence este livrat în 5–7 zile.</p>

      <h3>Ghid investitor 2026 — descarcă gratuit</h3>
      <p>Ghidul investitorului 2026 (PDF, 40 pagini) include: analiză detaliată pe cartiere, calculator de randament imobiliar cu scenarii multiple, structură fiscală optimă (PFA vs SRL), checklist due diligence, top 5 ansambluri rezidențiale recomandate și studii de caz reale din portofoliul RealTrust.</p>
    `,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'RealEstateAgent',
        name: 'RealTrust — Investiții Imobiliare Timișoara',
        url: `${BASE_URL}/investitii`,
        telephone: '+40799069256',
        areaServed: 'Timișoara',
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Timișoara',
          addressRegion: 'Timiș',
          postalCode: '300125',
          addressCountry: 'RO',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: 'Investiții Imobiliare Timișoara: Ghid Complet pentru Randament Profitabil',
        description: 'Ghid complet de investiții imobiliare în Timișoara: randament net estimat 6,5–9,4%, analiză cartiere, evoluție prețuri 2020–2026 și calculator costuri tranzacție.',
        author: AUTHOR_REF,
        publisher: ORGANIZATION_REF,
        mainEntityOfPage: `${BASE_URL}/investitii`,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Care este randamentul mediu al investițiilor imobiliare în Timișoara?',
            acceptedAnswer: { '@type': 'Answer', text: `Pentru regim hotelier administrat de RealTrust, randament estimat este 6,5–9,4% net anual pe portofoliul de ${HOST_TRUST.managedProperties} proprietăți administrate. Pentru chirii pe termen lung, randamentul brut este 6–7%.` },
          },
          {
            '@type': 'Question',
            name: 'Ce capital minim este necesar pentru o investiție imobiliară în Timișoara?',
            acceptedAnswer: { '@type': 'Answer', text: 'De la 75.000 € pentru o garsonieră în Centru sau Complex Studențesc, cu finanțare bancară până la 70% din valoare prin credit ipotecar.' },
          },
          {
            '@type': 'Question',
            name: 'Care sunt taxele notariale pentru cumpărarea unui apartament în Timișoara?',
            acceptedAnswer: { '@type': 'Answer', text: 'Onorariu notarial ~1% din valoarea tranzacției, taxe ANCPI ~0,15%, comision agenție RealTrust 2%. Pentru un apartament de 100.000 €, costurile totale sunt aproximativ 3.500–4.500 €.' },
          },
        ],
      },
    ],
  });

  // /pentru-proprietari — pillar page for property owners
  routes.push({
    path: '/pentru-proprietari',
    title: 'Administrare regim hotelier Timișoara | RealTrust',
    description: 'Administrare regim hotelier în Timișoara: rezervări, curățenie, mentenanță și raportare lunară. Randament net estimat de 6,5–9,4%, în funcție de proprietate.',
    h1: 'Administrare apartamente și case în regim hotelier în Timișoara',
    canonical: `${BASE_URL}/pentru-proprietari`,
    seoBody: `
      ${ENTITY_DEFINITION_HTML}
      <h2>Property management Timișoara — operare hotelieră zilnică pentru proprietari</h2>
      <p>RealTrust este firmă specializată de <strong>property management Timișoara</strong> dedicată exclusiv proprietarilor care vor să externalizeze complet operarea apartamentului. Ne ocupăm de tot ce ține de exploatarea zilnică: listare multi-canal, comunicare cu oaspeții 24/7, check-in / check-out, curățenie hotelieră între rezervări, lenjerie, mentenanță, raportare lunară. Tu primești venitul; restul îl gestionăm noi cu o echipă locală de 12 persoane.</p>

      <h2>Onboarding proprietate — pașii de la semnare la prima rezervare</h2>
      <p>Procesul standard de preluare în administrare durează 7–10 zile lucrătoare: (1) vizionare și audit tehnic gratuit la apartament, (2) propunere comercială cu proiecție de venit personalizată, (3) semnarea contractului de mandat, (4) shooting foto profesional și redactare descriere bilingvă RO/EN, (5) configurare listing-uri pe Booking, Airbnb, Vrbo și site-ul direct, (6) instalare yală smart cu cod unic per oaspete, (7) primul transport de lenjerie și consumabile, (8) lansare cu tarife introductive pentru reviews rapide.</p>

      <h2>Marketing și distribuție — channel manager multi-platformă</h2>
      <p>Folosim un channel manager profesional (Hostaway / Smoobu) sincronizat în timp real cu Booking, Airbnb, Vrbo, Expedia și site-ul direct, pentru a evita dublele rezervări. Strategia de marketing include optimizare SEO listing (titlu, primele 3 fotografii, descriere bilingvă), repricing zilnic prin algoritmi de yield management (PriceLabs / Wheelhouse), promovarea pe canale de business travel pentru clienții corporate Continental, Hella, Atos, Flex, și retargeting pe rezervări directe pentru clienți recurenți.</p>

      <h2>Curățenie hotelieră și consumabile — standard 5 stele</h2>
      <p>Echipă internă de curățenie cu protocol hotelier standardizat (checklist de 47 puncte per turnover), schimb complet de lenjerie albă spălată profesional la 60°C, kit consumabile reaprovizionat (hârtie igienică, sare, ulei, cafea, ceai, zahăr, săpun lichid, șampon, gel duș), control calitate randomizat săptămânal de un supervisor. Costul curățeniei este suportat de oaspete (cleaning fee inclus în tarif), nu reduce încasările proprietarului.</p>

      <h2>Mentenanță 24/7 și gestiunea defecțiunilor</h2>
      <p>Linie unică de intervenție pentru oaspeți (telefon + WhatsApp), cu rețea de meseriași partener pre-aprobați: instalator, electrician, frigotehnist AC, lăcătuș, IT pentru WiFi/router. Intervenții minore (sub 200 RON) sunt rezolvate fără aprobare prealabilă, pentru a nu deranja proprietarul; pentru reparații majore primești foto + ofertă scrisă în maxim 4 ore. Toate cheltuielile sunt detaliate în raportul lunar cu factură atașată.</p>

      <h3>Raportare financiară lunară — transparență totală</h3>
      <p>Primești în primele 5 zile ale lunii un raport PDF cu: număr nopți rezervate, număr oaspeți, ADR (tarif mediu pe noapte), ocupare %, RevPAR, încasări brute pe canal (Booking, Airbnb, direct), comisioane platforme, costuri operaționale (curățenie, consumabile, mentenanță), comision management RealTrust, <strong>net plătit proprietarului</strong>. Plata se face prin transfer bancar până în data de 15 a lunii. Acces 24/7 la dashboard online cu istoric și calendar rezervări.</p>

      <h3>Verificare oaspeți și protecție proprietate</h3>
      <p>Filtrăm rezervările pentru a proteja apartamentul tău: blocare rezervări locale (Timișoara) pentru evitarea petrecerilor, verificare ID la check-in, garanție prin pre-autorizare card 200–500 €, contract de cazare semnat digital, monitorizare nivel decibeli prin senzor smart NoiseAware (nu camere — respectăm intimitatea). Asigurare suplimentară Booking AirCover și Airbnb Host Protection activate implicit.</p>

      <h3>Pachete de management — Lite, Standard, Premium</h3>
      <p>Pachete administrare: Starter 15%, Esențial 18%, Standard 20%, Premium 25%, toate + TVA din încasările nete (ce virează efectiv Booking/Airbnb). Premium include Standard, manager dedicat și analiză de randament cu optimizare avansată. Utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului; menaj separat.</p>

      <h3>Contract de mandat — model standard pentru proprietari</h3>
      <p>Contractul de mandat RealTrust pentru administrare are durată minimă 12 luni, exclusivitate pe canalele Booking/Airbnb (proprietarul își păstrează dreptul de utilizare personală cu rezervare prealabilă), comision flat din încasări (fără surprize), obligația noastră de raportare și plată lunară, posibilitate de reziliere amiabilă cu preaviz 30 zile. Modelul este redactat conform Codului Civil român (mandat cu reprezentare) și poate fi consultat înainte de semnare.</p>

      <h3>Asistență administrativă: ANAF, asociație, utilități</h3>
      <p>Te asistăm cu obligațiile administrative recurente: declarații lunare ANAF pentru veniturile din chirii și regim hotelier (formular 224 / 212), comunicare cu asociația de proprietari (cote întreținere, ședințe), gestiune contracte furnizori utilități (Enel, E-On, Aquatim, RetimGrup), reînnoire RAR/ITP pentru centralele termice, asigurare obligatorie PAD și asigurare facultativă conținut. Toate documentele sunt arhivate digital și accesibile în dashboard.</p>

      <h3>Repere geografice acoperite — Vasile Pârvan, City Business Centre, Continental, Spitalul Louis Țurcanu</h3>
      <p>Echipa noastră operațională acoperă apartamente situate pe <strong>Bulevardul Vasile Pârvan</strong> (Complex Studențesc — cerere academică UVT/UPT), în jurul polului <strong>City Business Centre</strong> (clienți corporate, business travel pe termen scurt — alături de Iulius Town și Vox Park), pe Calea Aradului în proximitatea sediului <strong>Continental Automotive Timișoara</strong> (chiriași expat și business travelers cu sejururi de 1–4 săptămâni), și în zona <strong>Spitalului de Copii Louis Țurcanu</strong> (cerere medicală constantă din partea familiilor pacienților). Pentru fiecare zonă avem o echipă mobilă de check-in și curățenie cu timp de răspuns sub 30 de minute.</p>

      <h3>Randament chirie Timișoara — comparație termen lung vs regim hotelier</h3>
      <p>Exemplu ilustrativ de <strong>randament chirie Timișoara</strong> pentru un apartament de 2 camere de 60 mp în Centru, evaluat la 95.000 €: chirie clasică 12 luni la 480 €/lună = 5.760 €/an brut (~6,1% brut raportat la valoarea apartamentului). La ADR 65 € și ocupare 78%, folosind 30 de zile/lună, venitul din regim hotelier este 18.252 €/an brut, înainte de comisioane, utilități, menaj și taxe. Venitul net și randamentul net necesită costuri și capital investit clarificate; aceste ipoteze nu reprezintă rezultate istorice documentate.</p>

      <h3>Consultanță imobiliară Timișoara — exit strategy și optimizare portofoliu</h3>
      <p>Pentru proprietarii care administrează cu noi mai multe apartamente oferim <strong>consultanță imobiliară Timișoara</strong> dedicată: analiză anuală a portofoliului, recomandări de upgrade pentru creșterea ADR (mobilier, smart-home, redecorare), strategie de exit (vânzare la momentul optim al ciclului de piață), reinvestire în proprietăți complementare (de ex. completare cu o garsonieră lângă un apartament de familie pentru a captura ambele segmente). Pentru investiții noi sau analiză detaliată de piață, consultă pagina dedicată <a href="${BASE_URL}/investitii" tabindex="-1">Investiții Imobiliare Timișoara</a>.</p>
    `,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'RealEstateAgent',
        name: 'RealTrust — Servicii Proprietari Timișoara',
        url: `${BASE_URL}/pentru-proprietari`,
        telephone: '+40799069256',
        areaServed: 'Timișoara',
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Timișoara',
          addressRegion: 'Timiș',
          postalCode: '300125',
          addressCountry: 'RO',
        },
        priceRange: '$$',
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Service',
        serviceType: 'Administrare apartamente regim hotelier',
        provider: { '@type': 'Organization', name: 'RealTrust' },
        areaServed: 'Timișoara',
        url: `${BASE_URL}/pentru-proprietari`,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Service',
        serviceType: 'Vânzare apartamente Timișoara',
        provider: { '@type': 'Organization', name: 'RealTrust' },
        areaServed: 'Timișoara',
        url: `${BASE_URL}/pentru-proprietari`,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Service',
        serviceType: 'Închirieri pe termen lung Timișoara',
        provider: { '@type': 'Organization', name: 'RealTrust' },
        areaServed: 'Timișoara',
        url: `${BASE_URL}/pentru-proprietari`,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Cât este comisionul agenției RealTrust pentru vânzarea unui apartament în Timișoara?',
            acceptedAnswer: { '@type': 'Answer', text: 'Comisionul standard este 2% din valoarea tranzacției, negociabil pentru proprietăți premium peste 200.000 €. Fără costuri ascunse sau taxe de listare.' },
          },
          {
            '@type': 'Question',
            name: 'Ce randament pot obține în regim hotelier față de chirie clasică?',
            acceptedAnswer: { '@type': 'Answer', text: 'randament net estimat de 6,5–9,4% anual în regim hotelier RealTrust, comparativ cu 4-5% pentru chirie clasică. Diferența medie netă este 60–80% în favoarea regimului hotelier.' },
          },
          {
            '@type': 'Question',
            name: 'Care este impozitul pe vânzarea unui imobil în Timișoara?',
            acceptedAnswer: { '@type': 'Answer', text: 'Pentru imobile deținute sub 3 ani: 3% din valoarea ce depășește 450.000 RON. Pentru cele peste 3 ani: 1%. Onorariu notarial conform grilelor Camerei Notarilor Publici Timișoara.' },
          },
          {
            '@type': 'Question',
            name: 'Ce tip de contract se semnează pentru administrarea proprietății?',
            acceptedAnswer: { '@type': 'Answer', text: 'Contract administrare imobil standard RealTrust pe minim 12 luni, cu comision 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb), raportare lunară transparentă, plată până în data de 15, reziliere amiabilă cu preaviz 30 zile. Conform legislației române.' },
          },
        ],
      },
    ],
  });

  // /ansambluri-rezidentiale — managed residential complexes (canonical short route)
  routes.push({
    path: '/ansambluri-rezidentiale',
    // Same audited metadata as the React page (PUBLIC_ROUTE_SEO).
    ...PUBLIC_ROUTE_SEO['/ansambluri-rezidentiale'].ro,
    canonical: `${BASE_URL}/ansambluri-rezidentiale`,
    seoBody: `
      <h2>Ansambluri rezidențiale din Timișoara: apartamente, prețuri și administrare</h2>
      <p>Ansamblurile rezidențiale din Timișoara în care RealTrust intermediază vânzări și închirieri și administrează apartamente în regim hotelier: <a href="${BASE_URL}/complexe/xcity-towers">XCity Towers</a>, <a href="${BASE_URL}/complexe/vivalia">Vivalia</a>, <a href="${BASE_URL}/complexe/city-of-mara">City of Mara</a>, <a href="${BASE_URL}/complexe/nord-one">NordOne</a>, <a href="${BASE_URL}/complexe/fructus-plaza">Fructus Plaza</a>, <a href="${BASE_URL}/complexe/ateneo">ATENEO</a>, <a href="${BASE_URL}/complexe/denya-forest">Denya Forest</a> și alte dezvoltări.</p>
      <p>Pentru fiecare ansamblu găsești anunțurile disponibile, prețul orientativ pe metru pătrat din zonă și o estimare de venit în regim hotelier, comparată cu chiria clasică.</p>
      <h3>Ansambluri rezidențiale Timișoara cu potențial investițional</h3>
      <p>Prezentăm zone, facilități și rezultate reale de ocupare pentru investitori interesați de apartamente noi, randament net estimat de 6,5–9,4% și administrare în regim hotelier în cele mai căutate micro-piețe din Timișoara.</p>
    `,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Ansambluri rezidențiale Timișoara',
      url: `${BASE_URL}/ansambluri-rezidentiale`,
    },
  });


  // Blog category hubs — prerender meta + JSON-LD so Google has them
  // immediately when discovering them via the new blog sitemap.
  const blogCategories: Array<{ slug: string; name: string; title: string; description: string; intro: string }> = [
    {
      slug: 'ghid-turistic-timisoara',
      name: 'Ghid Turistic Timișoara',
      title: 'Ghid Turistic Timișoara — Restaurante, Evenimente, Atracții 2026 | RealTrust',
      description: 'Ghidul complet pentru oaspeții Timișoarei: top restaurante, evenimente 2026, cartiere, transport public, cafenele specialty și excursii de o zi.',
      intro: 'Tot ce trebuie să știi pentru o vizită memorabilă în Timișoara — selectat de echipa ApArt Hotel pentru oaspeții noștri.',
    },
    {
      slug: 'investitii-imobiliare',
      name: 'Investiții Imobiliare',
      title: 'Investiții Imobiliare Timișoara — Randament, Analize, Studii de Caz | RealTrust',
      description: 'Analize de piață, randament net estimat 6,5–9,4%, studii de caz reale și ghiduri pentru investitori imobiliari în Timișoara — inclusiv regim hotelier.',
      intro: 'Strategii verificate de investiții imobiliare în Timișoara: de la calcul randament până la exit strategy.',
    },
    {
      slug: 'sfaturi-proprietari',
      name: 'Sfaturi Proprietari',
      title: 'Sfaturi pentru Proprietari — Administrare Regim Hotelier Timișoara | RealTrust',
      description: 'Ghiduri practice pentru proprietari de apartamente: revenue management, distribuție OTA, mentenanță, branding și amenajare pentru regim hotelier.',
      intro: 'Cum transformi un apartament din Timișoara într-un activ profitabil administrat profesionist.',
    },
    {
      slug: 'taxe-legislatie',
      name: 'Taxe & Legislație',
      title: 'Taxe & Legislație Imobiliară 2026 — Ghid Fiscal pentru Proprietari | RealTrust',
      description: 'Ghiduri actualizate despre fiscalitate, ANAF, e-Factura, e-TVA și obligațiile legale pentru proprietarii de apartamente în regim hotelier.',
      intro: 'Tot ce trebuie să știi despre obligațiile fiscale pentru veniturile din chirii și regim hotelier.',
    },
  ];

  for (const c of blogCategories) {
    routes.push({
      path: `/blog/categorie/${c.slug}`,
      title: c.title,
      description: c.description,
      h1: c.name,
      canonical: `${BASE_URL}/blog/categorie/${c.slug}`,
      seoBody: `<h2>${c.name}</h2><p>${c.intro}</p>`,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: c.title,
          description: c.description,
          url: `${BASE_URL}/blog/categorie/${c.slug}`,
          isPartOf: { '@type': 'Blog', name: 'Blog RealTrust', url: `${BASE_URL}/blog` },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Acasă', item: `${BASE_URL}/` },
            { '@type': 'ListItem', position: 2, name: 'Blog', item: `${BASE_URL}/blog` },
            { '@type': 'ListItem', position: 3, name: c.name, item: `${BASE_URL}/blog/categorie/${c.slug}` },
          ],
        },
      ],
    });
  }

  return routes;
}

function collectProtectedHeadNodes(template: string): string[] {
  return PROTECTED_HEAD_PATTERNS
    .map((pattern) => template.match(pattern)?.[0] ?? null)
    .filter((node): node is string => Boolean(node));
}

function ensureProtectedHeadNodes(html: string, protectedHeadNodes: string[]): string {
  const missingNodes = protectedHeadNodes.filter((node) => !html.includes(node));

  if (missingNodes.length === 0) {
    return html;
  }

  return html.replace(
    '</head>',
    `  ${missingNodes.join('\n  ')}\n</head>`
  );
}

/** Human labels for path segments used in breadcrumb trails. */
const SEGMENT_LABELS: Record<string, string> = {
  'pentru-proprietari': 'Pentru proprietari',
  'servicii-imobiliare': 'Servicii imobiliare',
  investitii: 'Investiții imobiliare',
  preturi: 'Prețuri',
  'hostscan-ai': 'HostScan AI',
  cazare: 'Cazare',
  'ansambluri-rezidentiale': 'Ansambluri rezidențiale',
  cartiere: 'Cartiere',
  blog: 'Blog',
  categorie: 'Categorii',
  'despre-noi': 'Despre noi',
  contact: 'Contact',
  'intrebari-frecvente': 'Întrebări frecvente',
  'zone-investitii-timisoara': 'Zone pentru investiții',
  'ghid-evaluare-apartament-timisoara': 'Ghid de evaluare apartament',
  autor: 'Autori',
  'adrian-costi': 'Adrian Costi',
  proprietate: 'Proprietăți',
  'imobiliare-timisoara': 'Cartiere',
  complexe: 'Ansambluri rezidențiale',
  'calculator-randament': 'Calculator de randament imobiliar',
  'analiza-roi-apartament': 'Analiză Randament apartament',
  'piata-imobiliara-timisoara': 'Piața imobiliară Timișoara',
  'evaluare-gratuita': 'Evaluare gratuită',
};

function segmentLabel(segment: string): string {
  if (SEGMENT_LABELS[segment]) return SEGMENT_LABELS[segment];
  const words = segment.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Builds a BreadcrumbList for any route from its path, so every prerendered
 * page ships hierarchical navigation markup. Returns null for the homepage
 * (a single-item trail adds nothing) — callers skip it there.
 */
function buildBreadcrumbJsonLd(route: PrerenderRoute): Record<string, unknown> | null {
  const clean = route.path.replace(/^\/+|\/+$/g, '');
  if (!clean) return null;
  const segments = clean.split('/');
  const items: Record<string, unknown>[] = [
    { '@type': 'ListItem', position: 1, name: 'Acasă', item: `${BASE_URL}/` },
  ];
  segments.forEach((segment, i) => {
    const isLast = i === segments.length - 1;
    items.push({
      '@type': 'ListItem',
      position: i + 2,
      name: isLast ? route.h1 || segmentLabel(segment) : segmentLabel(segment),
      item: isLast ? route.canonical : `${BASE_URL}/${segments.slice(0, i + 1).join('/')}`,
    });
  });
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items };
}

function hasBreadcrumb(jsonLd: PrerenderRoute['jsonLd']): boolean {
  const list = Array.isArray(jsonLd) ? jsonLd : [jsonLd];
  return list.some((s) => {
    if (s?.['@type'] === 'BreadcrumbList') return true;
    const graph = s?.['@graph'];
    return Array.isArray(graph) && graph.some((g) => (g as Record<string, unknown>)?.['@type'] === 'BreadcrumbList');
  });
}

/** Static permanent-redirect document for an address whose content moved. */
export function generateRedirectHtml(targetPath: string): string {
  const target = `${SITE_ORIGIN}${normalizeSeoPath(targetPath)}`;
  const safe = escapeHtml(target);
  return `<!doctype html>
<html lang="ro">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>RealTrust — pagina s-a mutat</title>
  <link rel="canonical" href="${safe}" />
  <meta http-equiv="refresh" content="0; url=${safe}" />
  <script>(function(){var en=(new URLSearchParams(location.search).get('lang')||'').toLowerCase()==='en';location.replace(${JSON.stringify(target)}+(en?'?lang=en':'')+location.hash);})();</script>
</head>
<body>
  <p>Conținutul s-a mutat la <a href="${safe}">${safe}</a>.</p>
</body>
</html>
`;
}

/** Preload the owner-ads page chunk in its own HTML so it loads in parallel
 *  with the app bundle instead of after it (ad clicks land here cold). */
export function injectOwnerAdsChunkPreload(html: string, chunkFile: string | null): string {
  if (!chunkFile || !/^ProprietariTimisoara-[\w-]+\.js$/.test(chunkFile)) return html;
  const tag = `<link rel="modulepreload" crossorigin href="/assets/${chunkFile}" />`;
  return html.includes(tag) ? html : html.replace('</head>', () => `  ${tag}\n</head>`);
}

export function generateHtml(template: string, route: PrerenderRoute, protectedHeadNodes: string[]): string {

  let html = template.replace(
    /<title>[^<]*<\/title>/,
    () => `<title>${escapeHtml(route.title)}</title>`
  );

  html = html.replace(
    /<meta name="description" content="[^"]*">/,
    () => `<meta name="description" content="${escapeHtml(route.description)}">`
  );

  // Canonical + hreflang follow src/lib/seoLanguagePolicy.ts. One static file
  // is served for every query variant (?lang=en, ?page=2, utm_*…):
  // - pages whose canonical never depends on the query ship it in raw HTML;
  // - translated / paginated pages ship no raw canonical (it would contradict
  //   the variant's own URL); an inline head script inserts the
  //   self-referencing one synchronously, before React.
  html = html.replace(/<link\b[^>]*rel=["']canonical["'][^>]*>\s*/gi, '');
  html = html.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*"\s*\/?>\s*/g, '');
  const seoPath = normalizeSeoPath(route.canonical.replace(/^https?:\/\/[^/]+/i, '').split('?')[0]);
  const englishAvailable = Boolean(route.englishAvailable);
  const hreflangTags = prerenderHeadLinks(seoPath, englishAvailable).join('\n  ');
  const englishHead = prerenderLanguageScript(seoPath, englishAvailable, route.english);
  if (englishAvailable) {
    html = html.replace(/<html\b([^>]*)>/i, (_m, attrs: string) => `<html${attrs.replace(/\sdata-en-path="[^"]*"/, '')} data-en-path="${escapeHtml(seoPath)}">`);
  }
  html = html.replace('</head>', () => `  ${hreflangTags}\n  ${englishHead}\n</head>`);

  // Per-route Open Graph / Twitter tags. The static shell ships sitewide
  // values; without this, every prerendered page shares the homepage preview.
  // Social crawlers drop relative images, so normalise to an absolute URL.
  const rawImage = (route.image || '').trim();
  const socialImage = /^https?:\/\//i.test(rawImage)
    ? rawImage
    : rawImage
      ? `${BASE_URL}${rawImage.startsWith('/') ? '' : '/'}${rawImage}`
      : `${BASE_URL}/images/hero-optimized-1920w.webp`;

  const setMeta = (attr: 'property' | 'name', key: string, value: string) => {
    const re = new RegExp(`<meta ${attr}="${key.replace(':', ':')}" content="[^"]*"\\s*/?>`);
    const tag = `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`;
    html = re.test(html) ? html.replace(re, () => tag) : html.replace('</head>', () => `  ${tag}\n</head>`);
  };
  const ogT = route.ogTitle || route.title;
  const ogD = route.ogDescription || route.description;
  setMeta('property', 'og:title', ogT);
  setMeta('property', 'og:description', ogD);
  setMeta('property', 'og:url', route.canonical);
  setMeta('property', 'og:image', socialImage);
  setMeta('name', 'twitter:title', ogT);
  setMeta('name', 'twitter:description', ogD);
  setMeta('name', 'twitter:url', route.canonical);
  setMeta('name', 'twitter:image', socialImage);

  // Gated content (members-only articles) must never be presented to crawlers
  // as an indexable public document.
  const robotsValue = route.noindex ? 'noindex, follow' : 'index, follow';
  const robotsRe = /<meta name="robots" content="[^"]*"\s*\/?>/;
  const robotsTag = `<meta name="robots" content="${robotsValue}" />`;
  html = robotsRe.test(html)
    ? html.replace(robotsRe, robotsTag)
    : html.replace('</head>', `  ${robotsTag}\n</head>`);

  // Every page ships BreadcrumbList markup; routes that already declare their
  // own trail keep it (no duplicates).
  const baseSchemas = Array.isArray(route.jsonLd) ? [...route.jsonLd] : [route.jsonLd];
  if (!hasBreadcrumb(route.jsonLd)) {
    const crumb = buildBreadcrumbJsonLd(route);
    if (crumb) baseSchemas.push(crumb);
  }
  const jsonLdStr = baseSchemas
    .map((s) => `<script type="application/ld+json">${JSON.stringify(s)}</script>`)
    .join('\n      ');


  // Use `inert` (not aria-hidden) so focusable descendants like <a> are properly removed
  // from the accessibility tree and tab order — fixes Lighthouse "aria-hidden with focusable
  // descendants" rule.
  // Inject H1 for routes that don't reliably render one in the static shell
  // (homepage + neighborhood landing pages). React hydration replaces #root
  // content but the inert SEO div outside #root remains for crawlers.
  // Every prerendered document must ship exactly one H1. The static app shell
  // paints a homepage hero H1; on every other route that heading is not the
  // page's own title, so it is demoted to a <p> (same class → identical
  // styling) and the route's real H1 is injected instead. The client removes
  // #seo-prerender on mount (src/main.tsx), so the live DOM keeps only the
  // React heading.
  const isHomepage = route.path === '/' || route.path === '';
  const shellH1Re = /<h1(\s[^>]*class="[^"]*ash-h1[^"]*"[^>]*)>([\s\S]*?)<\/h1>/;
  const shellHasH1 = shellH1Re.test(html);
  if (shellHasH1 && !isHomepage) {
    html = html.replace(shellH1Re, (_m, attrs: string, inner: string) => `<p${attrs}>${inner}</p>`);
  }
  const headingTag = shellHasH1 && isHomepage ? 'h2' : 'h1';

  const seoBlock = `
    <!-- Prerendered SEO content for crawlers -->
    <div id="seo-prerender" inert style="position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;overflow:hidden">
      <${headingTag} data-prerender-title>${escapeHtml(route.h1)}</${headingTag}>
      ${jsonLdStr}
      <p>${escapeHtml(route.description)}</p>
      <a href="${route.canonical}" tabindex="-1">${escapeHtml(route.title)}</a>
      ${route.seoBody ?? ''}
    </div>`;

  // Visible static heading shell for listing/contact pages: paints the page
  // title before any JS so real-user FCP/LCP don't wait for the app bundle.
  // Removed by src/main.tsx once React renders its own H1 (max 3s).
  const ROUTE_SHELL_PATHS = new Set(['/imobiliare', '/cazare', '/contact']);
  // The homepage hero preload is wasted bandwidth on every other route —
  // it steals the first bytes from the page actually being opened (the
  // owner-ads landing page paid for it on slow mobile). Strip it off-home
  // and preload the owner-ads page's own photo instead.
  if (!isHomepage) {
    html = html.replace(/<link\b[^>]*\brel="preload"[^>]*hero-responsive[^>]*>\s*/gi, '');
    // The homepage shell itself must go too: it is only display:none off-home,
    // and browsers still download its hero <picture> — on /proprietari-timisoara
    // that unused image competed with the page's own preloaded photo for the
    // first bytes on slow mobile. The route shell + SEO block carry the
    // off-home heading, and src/main.tsx tolerates the shell being absent.
    html = html.replace(/<div id="app-shell-placeholder">[\s\S]*?(?=<div id="root">)/, '');
  }
  if (route.path === '/proprietari-timisoara') {
    const photoPreload = `<link rel="preload" as="image" type="image/webp" fetchpriority="high" href="${ownerAdsPhotoMobile.url}" imagesrcset="${ownerAdsPhotoMobile.url} 640w, ${ownerAdsPhoto.url} 1024w" imagesizes="100vw" />`;
    html = html.replace('</head>', () => `  ${photoPreload}\n</head>`);
  }
  const routeShell = route.path === '/proprietari-timisoara'
    ? `
    <style>
      #route-shell.owner-ads-shell{position:absolute;top:0;left:0;right:0;z-index:20;pointer-events:none;min-height:100vh;background:#0b1f3a;padding:6rem 1.25rem 3rem;text-align:left;color:#fff;font-family:'Inter Fallback',system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
      .owner-ads-shell-inner{max-width:64rem;margin:0 auto}
      .owner-ads-shell-eyebrow{font-size:.875rem;margin:0 0 .5rem;color:#d9b45b}
      .owner-ads-shell-title{font-family:'Playfair Display','Playfair Fallback',Georgia,serif;font-weight:600;font-size:1.875rem;line-height:1.25;margin:0;max-width:48rem}
      .owner-ads-shell-yield{font-size:1.25rem;font-weight:600;margin:.75rem 0 0;color:#d9b45b}
      .owner-ads-shell-description{font-size:1rem;line-height:1.6;margin:1rem 0 0;max-width:42rem;opacity:.85}
      @media(min-width:768px){.owner-ads-shell-title{font-size:2.25rem}}
    </style>
    <div id="route-shell" class="owner-ads-shell" aria-hidden="true">
      <div class="owner-ads-shell-inner">
        <p class="owner-ads-shell-eyebrow">Pentru proprietarii din Timișoara</p>
        <p class="owner-ads-shell-title">${escapeHtml(route.h1)}</p>
        <p class="owner-ads-shell-yield">6,5–9,4% net/an · randament estimat</p>
        <p class="owner-ads-shell-description">${escapeHtml(route.description)}</p>
      </div>
    </div>`
    : route.path === '/calculator-randament'
    ? `
    <style>
      #route-shell.calculator-shell{position:absolute;top:0;left:0;right:0;z-index:20;pointer-events:none;min-height:100vh;background:hsl(var(--background));padding:6rem 1rem 3rem;text-align:center;color:hsl(var(--foreground))}
      .calculator-shell-title{font-family:'Playfair Display','Playfair Fallback',Georgia,serif;font-weight:600;font-size:1.25rem;line-height:1.4;margin:0 auto .5rem;max-width:54rem}
      .calculator-shell-description{font-size:.875rem;line-height:1.5;margin:0 auto;max-width:42rem;color:hsl(var(--muted-foreground))}
      @media(min-width:768px){#route-shell.calculator-shell{padding-top:7.5rem}.calculator-shell-title{font-size:2.25rem;line-height:1.1}.calculator-shell-description{font-size:1.125rem;line-height:1.5}}
    </style>
    <div id="route-shell" class="calculator-shell" aria-hidden="true">
      <p class="calculator-shell-title">${escapeHtml(CALCULATOR_PAGE_INTRO.title)}</p>
      <p class="calculator-shell-description">${escapeHtml(CALCULATOR_PAGE_INTRO.description)} <strong>${escapeHtml(CALCULATOR_PAGE_INTRO.promise)}</strong></p>
    </div>`
    : ROUTE_SHELL_PATHS.has(route.path)
    ? `
    <div id="route-shell" aria-hidden="true" style="position:absolute;top:0;left:0;right:0;z-index:20;pointer-events:none;min-height:100vh;background:hsl(var(--background,0 0% 100%));padding:9rem 1.5rem 3rem;text-align:center;font-family:'Inter Fallback',system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:hsl(var(--foreground,222 47% 11%))">
      <p style="font-family:'Playfair Fallback',Georgia,serif;font-weight:700;font-size:clamp(2.25rem,5vw,3.75rem);line-height:1.15;margin:0 auto 1.5rem;max-width:56rem">${escapeHtml(route.h1)}</p>
      <p style="font-size:1.125rem;line-height:1.6;margin:0 auto;max-width:42rem;opacity:.75">${escapeHtml(route.description)}</p>
    </div>`
    : '';

  // Function replacement: JSON-LD values such as priceRange "$$$" must not be
  // read as String.replace patterns ("$$" → "$").
  html = html.replace(
    '<div id="root">',
    () => `${seoBlock}${routeShell}\n    <div id="root">`
  );

  // Deduplicate CSS links: if a preload-swap tag already exists for the same
  // href, strip the render-blocking <link rel="stylesheet"> Vite injected.
  // Critical CSS is inlined in index.html, so no FOUC occurs.
  const preloadedHrefs = new Set<string>();
  const preloadRe = /<link\b[^>]*\brel="preload"[^>]*\bas="style"[^>]*\bhref="([^"]+\.css)"[^>]*>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = preloadRe.exec(html)) !== null) preloadedHrefs.add(pm[1]);
  if (preloadedHrefs.size > 0) {
    html = html.replace(
      /<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+\.css)"[^>]*>\s*/gi,
      (match, href) => (preloadedHrefs.has(href) ? '' : match)
    );
  }

  return ensureProtectedHeadNodes(html, protectedHeadNodes);
}

/**
 * Search-result titles are truncated past ~60 characters, so trim the least
 * important pipe-separated segments (price, secondary claims) until the title
 * fits, always keeping the leading subject and — when possible — the brand.
 */
function fitTitle(title: string): string {
  const clean = title.replace(/\s+/g, ' ').trim();
  if (clean.length <= 60) return clean;

  const parts = clean.split(/\s*\|\s*/).filter(Boolean);
  if (parts.length > 1) {
    const [subject, ...rest] = parts;
    const brand = rest[rest.length - 1];
    const candidates: string[] = [];
    for (let k = rest.length - 1; k >= 0; k--) {
      candidates.push([subject, ...rest.slice(0, k)].join(' | '));
      if (brand && k < rest.length - 1) candidates.push([subject, ...rest.slice(0, k), brand].join(' | '));
    }
    // Never shrink to a bare brand/subject: titles under 35 chars score as "too short".
    const fitted = candidates.find((c) => c.length <= 60 && c.length >= 35);
    if (fitted) return fitted;
  }

  const cut = clean.slice(0, 60);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 36 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.\-–—|]+$/, '');
}

/**
 * Duplicate titles compete with each other in search results. Disambiguate by
 * folding distinctive words from the route's own slug into the title.
 */
function dedupeTitles(routes: PrerenderRoute[]): number {
  const used = new Map<string, string>();
  let changed = 0;
  for (const route of routes) {
    route.title = fitTitle(route.title);
    // Non-indexable pages don't compete in search, so they never claim a title.
    if (route.noindex) continue;
    const existing = used.get(route.title);
    if (existing === undefined || existing === route.path) {
      used.set(route.title, route.path);
      continue;
    }
    const words = route.path
      .split('/')
      .pop()!
      .split('-')
      .filter((w) => w.length > 2 && !route.title.toLowerCase().includes(w.toLowerCase()));
    for (let take = 1; take <= words.length; take++) {
      const extra = words.slice(0, take).join(' ');
      const candidate = fitTitle(`${route.title.split(/\s*\|\s*/)[0]} ${extra} | RealTrust`);
      if (!used.has(candidate)) {
        route.title = candidate;
        break;
      }
    }
    if (used.has(route.title)) {
      console.warn(`[prerender-seo] duplicate title kept for ${route.path}: ${route.title}`);
    }
    used.set(route.title, route.path);
    changed++;
  }
  return changed;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function vitePrerenderSeo(): Plugin {
  return {
    name: 'vite-prerender-seo',
    apply: 'build',
    enforce: 'post',
    closeBundle: {
      sequential: true,
      order: 'post',
      async handler() {
        const outDir = path.resolve(process.cwd(), 'dist');
        const templatePath = path.join(outDir, 'index.html');

        if (!fs.existsSync(templatePath)) {
          console.warn('[prerender-seo] dist/index.html not found, skipping prerender');
          return;
        }

        const template = fs.readFileSync(templatePath, 'utf-8');
        const protectedHeadNodes = collectProtectedHeadNodes(template);
        
        // Build static routes (neighborhoods, calculators, etc.)
        const staticRoutes = buildStaticRoutes();
        
        // Fetch property routes from database
        console.log('[prerender-seo] Fetching active properties from database...');
        const properties = await fetchActiveProperties();
        const propertyRoutes = buildPropertyRoutes(properties);
        console.log(`[prerender-seo] Found ${properties.length} active properties with slugs`);
        
        // Guest apartments (static data file) — richer cazare pages with
        // HotelRoom schema; they take precedence over the DB-derived route.
        const staticPaths = new Set(staticRoutes.map((r) => r.path));
        const guestRoutes = buildGuestPropertyRoutes(staticPaths);
        const guestPaths = new Set(guestRoutes.map((r) => r.path));
        console.log(`[prerender-seo] Found ${guestRoutes.length} static guest apartments`);

        // Remaining public routes that previously shipped without any HTML:
        // blog articles + hubs, residential complexes, zone landings and the
        // rest of the commercial/service pages.
        console.log('[prerender-seo] Fetching public articles and complexes...');
        // Only publicly readable content is prerendered. Premium (member-only)
        // articles are deliberately NOT enumerated here: their slugs and titles
        // are gated data, so the build has no access to them and cannot leak
        // them into static HTML. Those pages stay client-rendered and mark
        // themselves `noindex` while locked (see src/pages/BlogArticle.tsx).
        const [articles, complexes] = await Promise.all([
          fetchPublicArticles(),
          fetchComplexes(),
        ]);
        console.log(
          `[prerender-seo] Found ${articles.length} public articles, ${complexes.length} complexes`,
        );

        const complexLandingSource = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/ComplexLanding.tsx'), 'utf-8');
        const complexLandingSlugs = readComplexLandingSlugs(complexLandingSource);
        const complexLandingNames = readComplexLandingNames(complexLandingSource);

        const takenPaths = new Set<string>([
          ...staticPaths,
          ...guestPaths,
          ...propertyRoutes.map((r) => r.path),
        ]);

        const contentRoutes = [
          // Consolidated articles redirect to their destination; they never get
          // their own indexable document or a card in the hubs.
          ...buildArticleRoutes(articles.filter((a) => !isConsolidatedArticle(a.slug))),
          ...buildBlogHubRoutes(articles.filter((a) => !isConsolidatedArticle(a.slug))),
          ...buildComplexRoutes(complexes, complexLandingSlugs, takenPaths, complexLandingNames),
          ...buildRemainingStaticRoutes(),
        ].filter((r) => {
          if (takenPaths.has(r.path)) return false;
          takenPaths.add(r.path);
          return true;
        });

        const allRoutes = [
          ...staticRoutes,
          ...propertyRoutes.filter((r) => !guestPaths.has(r.path)),
          ...guestRoutes,
          ...contentRoutes,
        ];

        // Audited public metadata has one source for both the shell and React.
        for (const [routePath, languages] of Object.entries(PUBLIC_ROUTE_SEO)) {
          const route = allRoutes.find((item) => item.path === routePath);
          if (route) Object.assign(route, languages.ro);
          else allRoutes.push({ path: routePath, ...languages.ro, canonical: `${BASE_URL}${routePath}`, jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', name: languages.ro.title } });
          // Fully translated static pages: self-canonical `?lang=en` + ro/en/x-default.
          if (isTranslatedStaticPath(routePath)) {
            const translated = route ?? allRoutes[allRoutes.length - 1];
            translated.englishAvailable = true;
            translated.english = { title: languages.en.title, description: languages.en.description };
          }
        }

        // Low-score page guides: the same copy PageSeoGuide shows on the page.
        for (const [routePath, guide] of Object.entries(LOW_SCORE_PAGE_SEO)) {
          const route = allRoutes.find((item) => item.path === routePath);
          if (route) route.seoBody = guide.body;
        }

        // One title per page, at most 60 characters, no duplicates.
        const retitled = dedupeTitles(allRoutes);
        if (retitled) console.log(`[prerender-seo] ${retitled} duplicate titles disambiguated`);

        console.log(`[prerender-seo] Generating ${allRoutes.length} static HTML files...`);

        for (const route of allRoutes) {
          // Homepage ('/') overwrites dist/index.html in place; subroutes get
          // their own dist/<path>/index.html.
          const isRoot = route.path === '/' || route.path === '';
          const dirPath = isRoot ? outDir : path.join(outDir, route.path);
          if (!isRoot) fs.mkdirSync(dirPath, { recursive: true });

          let htmlContent = generateHtml(template, route, protectedHeadNodes);
          if (route.path === '/proprietari-timisoara') {
            const assetsDir = path.join(outDir, 'assets');
            const chunkFile = fs.existsSync(assetsDir)
              ? fs.readdirSync(assetsDir).find((name) => /^ProprietariTimisoara-[\w-]+\.js$/.test(name)) ?? null
              : null;
            htmlContent = injectOwnerAdsChunkPreload(htmlContent, chunkFile);
          }
          const filePath = path.join(dirPath, 'index.html');
          fs.writeFileSync(filePath, htmlContent, 'utf-8');

          // Also emit flat route files (e.g. /pentru-proprietari.html) as a
          // hosting fallback for Apache/edge setups that don't honor nested
          // directory index resolution before the SPA catch-all rule.
          if (!isRoot) {
            const flatFilePath = path.join(outDir, `${route.path.replace(/^\//, '')}.html`);
            fs.mkdirSync(path.dirname(flatFilePath), { recursive: true });
            fs.writeFileSync(flatFilePath, htmlContent, 'utf-8');
          }

          console.log(`  ✓ ${isRoot ? '/' : route.path}/index.html`);
        }

        // Consolidated article addresses ship a permanent-redirect document:
        // canonical + instant refresh to the destination (Google treats both
        // as a redirect), keeping only the language choice.
        for (const [slug, target] of Object.entries(CONSOLIDATED_ARTICLE_REDIRECTS)) {
          const redirectHtml = generateRedirectHtml(target);
          const dirPath = path.join(outDir, 'blog', slug);
          fs.mkdirSync(dirPath, { recursive: true });
          fs.writeFileSync(path.join(dirPath, 'index.html'), redirectHtml, 'utf-8');
          fs.writeFileSync(path.join(outDir, 'blog', `${slug}.html`), redirectHtml, 'utf-8');
        }
        console.log(`[prerender-seo] ${Object.keys(CONSOLIDATED_ARTICLE_REDIRECTS).length} consolidated article redirects written`);

        // Old top-level apartment addresses: permanent-redirect documents to
        // the single /proprietate/<slug> page (no duplicate structured data).
        for (const [from, target] of [...Object.entries(LEGACY_PROPERTY_REDIRECTS), ...Object.entries(REMOVED_ZONE_REDIRECTS)]) {
          const redirectHtml = generateRedirectHtml(target);
          const rel = from.replace(/^\//, '');
          fs.mkdirSync(path.join(outDir, rel), { recursive: true });
          fs.writeFileSync(path.join(outDir, rel, 'index.html'), redirectHtml, 'utf-8');
          fs.writeFileSync(path.join(outDir, `${rel}.html`), redirectHtml, 'utf-8');
        }

        console.log(`[prerender-seo] Done — ${allRoutes.length} pages prerendered (${staticRoutes.length} static + ${propertyRoutes.length} db properties + ${guestRoutes.length} guest apartments + ${contentRoutes.length} content routes)`);
      },
    },
  };
}
