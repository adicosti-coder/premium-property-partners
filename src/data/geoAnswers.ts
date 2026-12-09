/**
 * GEO (Generative Engine Optimization) direct answers.
 *
 * One single source of truth for the commercial + informational questions that
 * AI engines and Google's AI answers ask about the Timișoara market. Every
 * answer must satisfy three rules:
 *
 *  1. it answers the question in the FIRST sentence (extractable as a snippet);
 *  2. it contains no invented figures — only the published RealTrust
 *     assumptions (70% occupancy, 9.4% net
 *     reference yield, management packages Starter 15% / Esențial 18% /
 *     Standard 20% / Premium 25% + VAT, 17 managed
 *     units) or facts stated elsewhere on the site;
 *  3. it points to the page that owns the topic, so the answer is linked back
 *     to its primary source instead of being duplicated.
 *
 * Rendered by src/components/seo/GeoAnswers.tsx (visible text + FAQPage JSON-LD
 * through the central FAQSchemaProvider — never schema-only).
 */

export type GeoAnswerGroup =
  | "investitii"
  | "pentru-proprietari"
  | "zone"
  | "evaluare";

export interface GeoAnswer {
  /** Stable id, used as an anchor target. */
  id: string;
  /** The question, phrased the way people ask it. */
  question: string;
  /** Direct answer. First sentence must stand alone. */
  answer: string;
  /** Pillar page that owns this question. */
  group: GeoAnswerGroup;
  /** Primary source on the site for the full answer. */
  source?: { href: string; label: string };
}

export const GEO_ANSWERS: GeoAnswer[] = [
  // ── PILLAR: property management / regim hotelier ───────────────────────────
  {
    id: "cost-administrare",
    group: "pentru-proprietari",
    question: "Cât costă administrarea unui apartament în regim hotelier în Timișoara?",
    answer:
      "Administrarea în regim hotelier la RealTrust costă 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb), în funcție de pachet: Starter 15%, Esențial 18%, Standard 20%, Premium 25%. Utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului. Fără taxă de setup; 12 luni în total: 90 de zile lansare inițială, apoi 9 luni; prelungire automată pentru perioade de 12 luni, preaviz scris 30 de zile; perioada de lansare nu este o perioadă de probă. Consumabilele și reparațiile majore rămân în sarcina proprietarului; cifrele calculatoarelor nu includ TVA pe comision. Starter 15%: fără coordonarea curățeniei/lenjeriilor, canale de bază, tarifare standard și fără raportare live sau coordonare smart lock. Esențial 18%: curățenie/lenjerii coordonate, suportate de oaspete și excluse din baza comisionului; fără prețuri dinamice automate, 10+ canale sau rapoarte live. La ambele încasează proprietarul. Standard 20%: prețuri dinamice, smart lock, 10+ canale, rapoarte în timp real și coordonare curățenie. Premium 25%: toate beneficiile Standard, manager dedicat, cont colector și net virat în 3 zile lucrătoare după decontul pe 10. Răspuns la oaspeți sub 1 oră (08:00–22:00) și escaladare/suport urgențe 24/7.",
    source: {
      href: "/blog/cat-costa-administrarea-apartament-regim-hotelier-timisoara",
      label: "Cât costă administrarea unui apartament în regim hotelier în Timișoara",
    },
  },
  {
    id: "ce-face-property-management",
    group: "pentru-proprietari",
    question: "Ce face concret o firmă de property management?",
    answer:
      "Serviciile depind de pachet. De la Standard 20% și la Premium 25%: listare și sincronizare pe Booking, Airbnb și Expedia, tarifare dinamică, comunicare cu oaspeții, check-in și check-out, curățenie și lenjerie între sejururi, mentenanță, declarațiile lunare pentru taxa hotelieră și raportul financiar lunar către proprietar. Proprietarul rămâne decidentul: aprobă tarifele minime, intervențiile mari și perioadele în care blochează apartamentul pentru uz personal.",
    source: { href: "/pentru-proprietari", label: "administrare apartamente în Timișoara" },
  },
  {
    id: "cum-functioneaza-regim-hotelier",
    group: "pentru-proprietari",
    question: "Cum funcționează administrarea în regim hotelier?",
    answer:
      "Apartamentul se închiriază pe nopți, cu tarif variabil în funcție de cerere, iar oaspeții plătesc înainte de cazare. Fluxul este: evaluarea apartamentului și a tarifului realizabil, pregătirea pentru listare, publicarea simultană pe platforme și pe rezervări directe, operarea zilnică (mesaje, acces, curățenie, mentenanță), apoi raport lunar și transfer al venitului net.",
    source: { href: "/procesul-nostru", label: "procesul de preluare în administrare" },
  },
  {
    id: "cine-poate-administra",
    group: "pentru-proprietari",
    question: "Cine poate administra un apartament în regim hotelier în Timișoara?",
    answer:
      "Un apartament în regim hotelier poate fi administrat de proprietar sau de o firmă de property management care operează pe baza unui contract de administrare. RealTrust — marca de servicii imobiliare a Imo Business Centrum SRL — administrează 17 unități în Timișoara și le operează sub brandul de cazare ApArt Hotel; activitatea de cazare cere clasificarea unității și declararea lunară a taxei hoteliere, iar aceste obligații le gestionăm noi.",
    source: { href: "/pentru-proprietari", label: "RealTrust property management" },
  },
  {
    id: "airbnb-vs-chirie",
    group: "pentru-proprietari",
    question: "Este mai profitabil Airbnb sau chiria clasică?",
    answer:
      "În Timișoara, un apartament bine poziționat produce în regim hotelier un venit brut de aproximativ 1,6 ori mai mare decât chiria clasică pe termen lung, dar are și costuri operaționale semnificativ mai mari (curățenie, lenjerie, consumabile, comisioane de platformă, administrare) și sezonalitate. Chiria clasică rămâne mai potrivită pentru zonele fără generatori de trafic și pentru proprietarii care vor venit previzibil cu implicare zero.",
    source: { href: "/calculator-randament", label: "compară regimul hotelier cu chiria clasică" },
  },
  {
    id: "costuri-regim-hotelier",
    group: "pentru-proprietari",
    question: "Ce costuri are un apartament în regim hotelier?",
    answer:
      "Costurile recurente sunt: comisioanele platformelor de rezervare, curățenia și lenjeria între oaspeți, consumabilele, utilitățile, taxa hotelieră, impozitul pe venit și comisionul de administrare. Property Management RealTrust este 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb) — iar randamentul îl calculăm pe venitul net, nu pe cel brut.",
    source: { href: "/preturi", label: "ce include comisionul de administrare" },
  },
  {
    id: "tarifare-dinamica",
    group: "pentru-proprietari",
    question: "Cum se stabilește tariful pe noapte al unui apartament?",
    answer:
      "La Starter 15% și Esențial 18% se folosește tarifare standard, fără prețuri dinamice automate. La Standard 20% și Premium 25%, tariful se stabilește dinamic, pe zi: pornim de la un tarif de referință pentru apartament și îl ajustăm în funcție de cerere, evenimentele din oraș, ziua săptămânii, durata sejurului și gradul de ocupare deja realizat. Proprietarul stabilește împreună cu noi un tarif minim sub care nu coborâm.",
    source: { href: "/pentru-proprietari", label: "tarifare dinamică și ocupare" },
  },
  {
    id: "rezervari-directe",
    group: "pentru-proprietari",
    question: "De ce contează rezervările directe, dacă apartamentul e deja pe Booking?",
    answer:
      "Pentru că pe rezervările directe nu se plătește comisionul platformei, deci același tarif încasat lasă mai mult venit net proprietarului. De aceea fiecare apartament administrat are și o pagină proprie de rezervare directă, alături de listările pe Booking și Airbnb.",
    source: { href: "/rezerva-direct", label: "avantajele rezervării directe" },
  },
  {
    id: "raportare-proprietar",
    group: "pentru-proprietari",
    question: "Cum văd încasările și ocuparea apartamentului meu?",
    answer:
      "Standard 20% și Premium 25% includ rapoarte în timp real în portalul proprietarului. Starter 15% și Esențial 18% au raport lunar, fără raportare live. Lunar primești un raport detaliat cu fiecare noapte încasată, comisioanele și cheltuielile reținute, la Starter, Esențial și Standard încasează proprietarul; la Premium netul se virează în 3 zile lucrătoare după decontul pe 10.",
    source: { href: "/pentru-proprietari", label: "raportare lunară și portal de proprietar" },
  },

  // ── PILLAR: investiții imobiliare ─────────────────────────────────────────
  {
    id: "cat-castiga-apartament",
    group: "investitii",
    question: "Cât câștigă un apartament în regim hotelier în Timișoara?",
    answer:
      "Reperul nostru este un randament net de 9,4% pe an din capitalul total investit, calculat la o ocupare de calcul 70% și după costurile de operare, impozit și Property Management RealTrust (15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb)). La un apartament de 120.000 € înseamnă aproximativ 11.280 € net pe an, adică în jur de 940 € pe lună — o estimare, nu un venit garantat: rezultatul depinde de adresă, de standardul amenajării și de sezon.",
    source: { href: "/calculator-randament", label: "calculator de randament" },
  },
  {
    id: "randament-investitie",
    group: "investitii",
    question: "Cât este randamentul unei investiții imobiliare în Timișoara?",
    answer:
      "Randamentul depinde de strategie: chiria clasică pe termen lung produce un venit stabil, dar mai mic, în timp ce regimul hotelier bine operat are ca reper 9,4% net pe an în ipotezele noastre publice (ocupare 70%). Orice cifră trebuie recalculată pe adresa concretă, pentru că prețul de achiziție și tariful realizabil pe noapte diferă puternic de la o zonă la alta.",
    source: { href: "/investitii", label: "investiții imobiliare în Timișoara" },
  },
  {
    id: "calcul-roi",
    group: "investitii",
    question: "Cum se calculează randamentul imobiliar (ROI) unei investiții imobiliare?",
    answer:
      "Randament net = venitul net anual împărțit la capitalul total investit, înmulțit cu 100. Venitul net anual se obține din încasările brute estimate (tarif mediu pe noapte × nopți ocupate, sau chiria lunară × 12) minus costurile operaționale, impozitul și comisionul de administrare; capitalul total investit include prețul de achiziție, taxele notariale și de intabulare, amenajarea și dotarea. Ipoteza noastră implicită este o ocupare de 70%.",
    source: { href: "/calculator-randament", label: "calculul pas cu pas al randamentului" },
  },
  {
    id: "cum-aleg-apartament-investitie",
    group: "investitii",
    question: "Cum aleg un apartament pentru investiție?",
    answer:
      "Pornește de la strategie, nu de la anunț: stabilește dacă vrei chirie clasică sau regim hotelier, apoi filtrează după zonă, preț de achiziție, tariful sau chiria realizabilă, compartimentare, etaj, parcare și bugetul de amenajare. Un apartament de 2 camere, decomandat, la etaj intermediar, într-o zonă cu cerere din mai multe surse, este de regulă cel mai ușor de operat și de revândut.",
    source: { href: "/zone-investitii-timisoara", label: "compararea zonelor de investiții" },
  },
  {
    id: "ce-verific-inainte-de-cumparare",
    group: "investitii",
    question: "Ce trebuie verificat înainte de cumpărarea unui apartament?",
    answer:
      "Actele și situația juridică (extras de carte funciară actualizat, suprafața utilă reală, ipoteci sau litigii, certificat energetic), starea tehnică (structură, acoperiș, instalații, tâmplărie), costurile de întreținere și datoriile la asociație, regulile privind închirierea pe termen scurt și, pentru investiție, venitul realizabil raportat la capitalul total. Verificarea suprafeței din cartea funciară, nu din anunț, este pasul care produce cele mai multe surprize.",
    source: {
      href: "/ghid-evaluare-apartament-timisoara",
      label: "ghidul de evaluare a unui apartament",
    },
  },
  {
    id: "merita-investitie-timisoara",
    group: "investitii",
    question: "Merită să cumperi un apartament în Timișoara pentru investiție?",
    answer:
      "Merită atunci când adresa susține strategia: Timișoara are cerere din surse independente — angajați din IT și industrie, studenți, călători de business și turiști — ceea ce permite atât chirie clasică, cât și regim hotelier. Nu este o investiție potrivită dacă bugetul acoperă doar achiziția, fără amenajare, sau dacă apartamentul se află într-o zonă fără generatori de trafic și fără cerere stabilă de chirie.",
    source: { href: "/catalog-investitii", label: "catalogul de investiții disponibile" },
  },
  {
    id: "cash-flow",
    group: "investitii",
    question: "Cum arată cash-flow-ul lunar al unui apartament în regim hotelier?",
    answer:
      "Cash-flow-ul lunar = încasările lunii minus comisioanele platformelor, curățenia și lenjeria, consumabilele, utilitățile, taxa hotelieră, impozitul, comisionul de administrare și, dacă există, rata la credit. Este neuniform pe parcursul anului: lunile de vârf acoperă lunile slabe, așa că un apartament în regim hotelier se judecă pe an întreg, nu pe o lună.",
    source: { href: "/calculator-randament", label: "simulare de venit lunar" },
  },
  {
    id: "finantare",
    group: "investitii",
    question: "Se poate cumpăra un apartament de investiție cu credit?",
    answer:
      "Da, dar analiza se schimbă: rata lunară se scade din venitul net, iar randamentul se raportează la capitalul propriu efectiv investit (avans, taxe, amenajare), nu la prețul întreg. Cere băncii oferta exactă înainte de a semna antecontractul — dobânda și avansul cerut modifică semnificativ rezultatul, iar pentru evaluarea de creditare banca cere un raport de la un evaluator autorizat.",
    source: { href: "/investitii", label: "analiza investițională RealTrust" },
  },
  {
    id: "risc-lichiditate",
    group: "investitii",
    question: "Ce riscuri are o investiție imobiliară în regim hotelier?",
    answer:
      "Principalele riscuri sunt sezonalitatea cererii, suprasaturarea ofertei pe anumite tronsoane, schimbările de reglementare privind închirierea pe termen scurt, costurile de renovare subestimate la imobilele vechi și lichiditatea la revânzare. Se atenuează prin alegerea unei zone cu cerere din mai multe surse, prin buget de rezervă și prin capacitatea de a reveni oricând la chirie clasică.",
    source: { href: "/zone-investitii-timisoara", label: "risc și lichiditate, zonă cu zonă" },
  },

  // ── PILLAR: zone locale ───────────────────────────────────────────────────
  {
    id: "cele-mai-bune-zone",
    group: "zone",
    question: "Care sunt cele mai bune zone pentru investiții în Timișoara?",
    answer:
      "Nu există o zonă „cea mai bună” în absolut — depinde de strategie. Pentru tarif pe noapte și cerere pe tot anul conduc Cetate/Centru și Iosefin; pentru lichiditate și cerere din mai multe surse, Circumvalațiunii și Calea Aradului; pentru preț de intrare mic și chiriaș stabil pe termen lung, Calea Șagului, Calea Lipovei și Girocului; Complexul Studențesc dă venit brut ridicat, cu sezonalitate accentuată.",
    source: { href: "/zone-investitii-timisoara", label: "comparația completă a zonelor" },
  },
  {
    id: "zone-cazare",
    group: "zone",
    question: "În ce zonă din Timișoara se închiriază cel mai bine pe termen scurt?",
    answer:
      "Cel mai bine funcționează zonele de unde oaspetele ajunge pe jos în centrul istoric sau la un generator de trafic: Cetate/Centru, Iosefin și zona Iulius Town. În afara acestora, Calea Aradului compensează prin accesul rapid spre aeroport și A1, iar Complexul Studențesc prin evenimente universitare.",
    source: { href: "/cartiere", label: "ghidul cartierelor din Timișoara" },
  },
  {
    id: "zone-periferice",
    group: "zone",
    question: "Merită investiția în Dumbrăvița, Giroc sau Moșnița Nouă?",
    answer:
      "Zonele limitrofe — Dumbrăvița, Giroc, Chișoda, Moșnița Nouă, Torontalului — au preț de intrare mai mic pe metru pătrat și cerere reală de chirie de la familii tinere, dar sunt mai slabe pentru regim hotelier, pentru că oaspeții au nevoie de mașină pentru a ajunge în centru. Ca evaluare internă, le tratăm ca zone de chirie clasică, nu de cazare pe termen scurt.",
    source: { href: "/zone-investitii-timisoara", label: "zonele limitrofe comparate" },
  },

  // ── PILLAR: evaluare ──────────────────────────────────────────────────────
  {
    id: "cum-se-evalueaza",
    group: "evaluare",
    question: "Cum se evaluează un apartament în Timișoara?",
    answer:
      "Evaluarea pornește de la suprafața utilă din cartea funciară, etaj, anul construcției și poziționarea exactă, apoi corectează valoarea cu compartimentarea, parcarea, balconul, vederea, finisajele, eficiența energetică și costurile de întreținere. Urmează comparabilele din același perimetru, ajustate cu marja de negociere, iar pentru un apartament de investiție se estimează separat chiria clasică și venitul din regim hotelier, pentru randamentul net raportat la capitalul total investit.",
    source: {
      href: "/ghid-evaluare-apartament-timisoara",
      label: "ghidul de evaluare pas cu pas",
    },
  },
  {
    id: "pret-cerut-vs-valoare",
    group: "evaluare",
    question: "Care este diferența dintre prețul cerut și valoarea de piață?",
    answer:
      "Prețul cerut este suma din anunț și reflectă așteptarea vânzătorului; prețul de tranzacționare este suma plătită efectiv, singura confirmată, dar nepublică; valoarea de piață este estimarea sumei la care proprietatea s-ar vinde între un cumpărător și un vânzător informați, într-un interval rezonabil de expunere. Valoarea investițională este a patra noțiune: cât valorează proprietatea pentru un investitor anume, în funcție de venitul pe care îl poate produce.",
    source: {
      href: "/ghid-evaluare-apartament-timisoara",
      label: "preț cerut, preț tranzacționat, valoare de piață, valoare investițională",
    },
  },
  {
    id: "euro-mp",
    group: "evaluare",
    question: "Cât înseamnă prețul pe metru pătrat și cât de mult te poți baza pe el?",
    answer:
      "Prețul pe metru pătrat este un instrument de comparație rapidă, nu o metodă de evaluare: se obține împărțind prețul la suprafața utilă și are sens doar între apartamente similare, din același perimetru și cu aceeași stare. Apartamentele mici au de regulă un preț pe metru pătrat mai mare, iar etajul, parcarea și starea imobilului pot muta valoarea mai mult decât diferența de €/mp între două străzi.",
    source: { href: "/cartiere", label: "indicele de preț pe metru pătrat, pe zone" },
  },
  {
    id: "evaluare-gratuita",
    group: "evaluare",
    question: "Cine face evaluarea gratuită și ce primesc?",
    answer:
      "Evaluarea gratuită RealTrust este o estimare comercială făcută de echipa noastră: primești un interval de preț realist pentru vânzare, chiria clasică estimată și venitul potențial în regim hotelier, cu ipotezele de calcul afișate. Nu este un raport de evaluare autorizat ANEVAR — pentru credit ipotecar, partaj sau litigiu ai nevoie de un evaluator autorizat.",
    source: { href: "/evaluare-gratuita", label: "solicită evaluarea gratuită" },
  },
];

export const geoAnswersFor = (group: GeoAnswerGroup): GeoAnswer[] =>
  GEO_ANSWERS.filter((a) => a.group === group);
