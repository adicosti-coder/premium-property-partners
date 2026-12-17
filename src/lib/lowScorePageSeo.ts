import { HOTEL_MANAGEMENT_SINCE, REAL_ESTATE_SINCE } from "./businessFacts";
import { ANALYSIS_ZONE_GUIDE } from "./prioritySeoContent";
import { REMAINING_PAGE_SECTIONS, REMAINING_PAGE_GUIDES_EN } from "./remainingPageSeoContent";
import { GUEST_STAY_GUIDE_RO, GUEST_STAY_GUIDE_EN } from "./guestStaySeoContent";

/**
 * Ghiduri complete pentru paginile cu scor SEO mic. Același text apare în
 * prerandare și pe pagină (PageSeoGuide), ca vizitatorii și crawlerele să vadă
 * aceleași informații. Cifrele comerciale sunt doar cele aprobate.
 */
const B = "https://realtrust.ro";
const a = (path: string, text: string) => `<a href="${B}${path}" tabindex="-1">${text}</a>`;
const sec = (title: string, ...paras: string[]) => `\n  <h2>${title}</h2>\n${paras.map((p) => `  <p>${p}</p>`).join("\n")}`;

/** Bloc local comun, pus devreme în pagină; fraza de focus îl leagă de subiectul paginii. */
const localTimisoara = (focus: string) => [
  sec("Cartiere din Timișoara și ce verificăm în fiecare",
    `${focus} Lucrăm cu proprietăți din Cetate și Centru, Iosefin, Elisabetin, Fabric, Complexul Studențesc, Circumvalațiunii, Calea Aradului, Calea Girocului, Calea Șagului, Calea Lipovei, Take Ionescu, Soarelui, Dâmbovița, Mehala, Ronat, Torontalului, Bucovina, Olimpia și zona Stadionului. Numele cartierului nu este un argument suficient: comparăm strada, blocul, etajul, starea, parcarea și accesul real.`,
    `În zona metropolitană analizăm separat Dumbrăvița, Giroc, Chișoda, Ghiroda, Moșnița Nouă, Remetea Mare și Săcălaz, unde casele și apartamentele noi au alt public decât centrul. Pentru fiecare adresă verificăm timpul de deplasare la orele de vârf, transportul în comun, școlile, magazinele și serviciile din apropiere.`),
  sec("Proximitate: universități, business, shopping și aeroport",
    `Pentru chirii și pentru regim hotelier contează ce este în apropiere de proprietate. Verificăm dacă apartamentul este la 5 minute pe jos de o stație de tramvai, dacă se ajunge ușor la UVT — Universitatea de Vest, la UPT — Politehnica Timișoara sau la UMF Victor Babeș și dacă studenții, cadrele didactice sau medicii rezidenți pot folosi traseul zilnic fără mașină.`,
    `Pentru oaspeții business urmărim distanța față de Iulius Town, Openville, Vox Technology Park și parcurile industriale din vest și nord. Pentru sosiri și plecări contează legătura cu Aeroportul Internațional Timișoara și cu Gara de Nord, iar pentru familii distanța până la Shopping City Timișoara, Parcul Central, Parcul Rozelor și malul Begăi. Proximitatea se verifică pe traseu real, nu în linie dreaptă.`),
  sec("Ansambluri rezidențiale comparate în Timișoara",
    `Când există oferte relevante comparăm apartamente din ansambluri precum City of Mara, Ateneo, Fructus Plaza, Vivalia, Monarch, NordOne, XCity Towers, Vox Vertical Village, Uranus Plaza, Adora Forest și Iris. Fiecare ansamblu are alt profil de cumpărători, alte costuri de întreținere și altă cerere de închiriere, așa că nu folosim aceeași cifră pentru toate. Detalii găsești în pagina ${a("/ansambluri-rezidentiale", "ansambluri rezidențiale din Timișoara")}.`),
].join("");

const contactBlock = (next: string) => sec("Contact și pașii următori",
  `${next} RealTrust și ApArt Hotel sunt operate de SC Imo Business Centrum SRL. Nu avem birou deschis clienților: vizionările și evaluările se fac la proprietate, iar restul discuțiilor pot avea loc telefonic, pe WhatsApp sau online. Ne poți contacta non-stop la +40 799 069 256 sau la info@realtrust.ro. Experiența noastră în imobiliare din ${REAL_ESTATE_SINCE} și în administrarea în regim hotelier din ${HOTEL_MANAGEMENT_SINCE} ne ajută să explicăm clar fiecare pas, dar fiecare recomandare pornește de la proprietatea concretă.`);

const commercialFacts = `Estimările RealTrust pentru regim hotelier folosesc un randament net de 6,5–9,4% pe an, o ocupare anuală de 65–75% și 70% implicit în calcule. Comisionul de administrare este de 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb), adică din sumele efectiv virate de Booking/Airbnb, fără deducerea utilităților, iar menajul este separat. Contract de 12 luni în total: primele 90 de zile perioadă inițială de lansare, apoi 9 luni, cu prelungire automată pentru perioade de 12 luni. Perioada de lansare nu este o perioadă de probă. Preaviz scris 30 de zile. Sunt estimări, nu garanții de încasare.`;


const zoneGuide = (intro: string) => `\n  <h2>Ghid pe zone: unde se potrivește fiecare tip de proprietate</h2>\n  <p>${intro}</p>` +
  ANALYSIS_ZONE_GUIDE.map((z) => `\n  <h3>${z.title}</h3>\n  <p>${z.text}</p>\n  <p>${a(`/imobiliare-timisoara/${z.slug}`, "Vezi pagina zonei")}</p>`).join("");

const processBlock = (subject: string) => sec("Cum lucrăm, pas cu pas",
  `Pentru ${subject} pornim de la o discuție scurtă despre obiectiv, buget și termen. Apoi strângem informațiile esențiale despre proprietate: adresa, suprafața utilă, etajul, anul construcției, starea, documentele și fotografiile. Pe baza lor comparăm proprietatea cu oferte similare din aceeași zonă și din cartierele vecine și îți prezentăm, în scris, concluziile și riscurile principale.`,
  `Al doilea pas este verificarea la fața locului, pentru că o fotografie nu arată zgomotul, mirosul, starea instalațiilor sau felul în care arată blocul. După vizită actualizăm estimarea și îți spunem ce s-a schimbat și de ce. Dacă decizi să continui, stabilim împreună responsabilitățile, calendarul și modul de raportare, iar fiecare cost apare separat, ca să poți verifica singur rezultatul.`,
  `Al treilea pas este urmărirea rezultatului. La vânzare îți trimitem periodic interesul primit și feedbackul de la vizionări; la închiriere și administrare primești un raport lunar cu încasări, costuri și observații. Dacă rezultatele se abat de la estimare, explicăm cauza și propunem ajustări concrete, fără să schimbăm valorile comerciale fără acordul tău.`);

const glossary = sec("Termeni folosiți în analizele RealTrust",
  "Venitul brut este suma încasată de la oaspeți sau chiriași înainte de orice cost. Baza comisionului este încasarea netă (ce virează efectiv Booking/Airbnb). Comisionul este 15–25% + TVA; utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului, iar menajul este separat. Cifrele din calculatoare nu includ TVA pe comision. Randamentul net anual raportează venitul net al unui an la valoarea proprietății și la costurile inițiale de pregătire.",
  "Ocuparea este procentul de nopți rezervate dintr-o perioadă; o ocupare anuală medie nu înseamnă că fiecare lună are aceeași ocupare, pentru că sezonul, evenimentele și calendarul universitar schimbă cererea. Tariful mediu pe noapte este media încasată pe nopțile ocupate, nu prețul afișat în cea mai bună zi. Prețul pe metru pătrat se calculează la suprafața utilă, nu la suprafața construită, ca două anunțuri să fie comparabile.",
  "Comparabilele sunt proprietăți asemănătoare ca zonă, suprafață, stare și etaj, folosite pentru a stabili prețul sau chiria. Lichiditatea arată cât de ușor se poate vinde o proprietate fără reduceri mari. Un scenariu prudent folosește ocupare și tarif mai mici decât media, ca să vezi dacă investiția rămâne sustenabilă și în lunile slabe.");

export interface LowScorePageSeo { body: string; bodyEn?: string }

export const LOW_SCORE_PAGE_SEO: Record<string, LowScorePageSeo> = {
  "/imobiliare-timisoara/complex-studentesc": {
    body: [
      sec("De ce este căutat Complexul Studențesc",
        "Complexul Studențesc din Timișoara se află în apropiere de campusul Universității Politehnica și la distanță scurtă de Universitatea de Vest, pe malul Begăi. Cererea vine de la studenți, masteranzi, doctoranzi, cadre universitare și părinți care caută o locuință sigură pentru copii. În afara anului universitar apar oaspeți pentru evenimente, conferințe și sejururi scurte, ceea ce face zona interesantă atât pentru chirie clasică, cât și pentru regim hotelier.",
        "Asta nu înseamnă că orice apartament din zonă are același potențial. Un studio renovat, la 5 minute pe jos de facultăți și de stația de tramvai, se închiriază altfel decât un apartament vechi, fără izolare, într-un bloc cu acces dificil. De aceea analizăm fiecare unitate separat și explicăm ce o diferențiază."),
      localTimisoara("Pentru Complexul Studențesc comparăm proprietatea cu alternativele din cartierele vecine, nu doar cu blocurile din campus."),
      sec("Ce tip de apartament funcționează lângă UPT și UVT",
        "Garsonierele și apartamentele cu două camere sunt cele mai ușor de închiriat, pentru că se potrivesc unui student, unui cuplu sau unui cadru didactic. Planul compartimentat, bucătăria separată și o masă de lucru reală contează mai mult decât finisajele scumpe. Pentru regim hotelier, oaspeții apreciază patul confortabil, internetul stabil, check-in-ul simplu și o descriere sinceră a zgomotului din zonă.",
        "Apartamentele de trei camere pot fi închiriate pe camere, dar această variantă cere reguli clare, contracte separate și mai multă mentenanță. Înainte de cumpărare verificăm dacă asociația de proprietari permite închirierea pe termen scurt și dacă există locuri de parcare sau spații pentru biciclete."),
      sec("Chirie clasică sau regim hotelier în zona campusului",
        "Chiria clasică urmează calendarul universitar: cererea crește înainte de începerea anului și scade vara. Regimul hotelier poate acoperi o parte din lunile mai slabe prin conferințe, admitere, absolviri și vizite ale familiilor, însă încasarea variază de la lună la lună. O comparație corectă pune ambele variante în același calcul, cu costuri reale.",
        `${commercialFacts} Pentru o analiză pe proprietatea ta folosește ${a("/calculator-randament", "calculatorul de randament imobiliar")} sau cere o ${a("/evaluare-gratuita", "evaluare gratuită")}.`),
      sec("Costuri și riscuri de verificat înainte de cumpărare",
        "Prețul din anunț trebuie completat cu notarul, eventualul comision, reparațiile, mobilarea și dotările. În blocurile vechi verificăm instalațiile, ferestrele, izolația și fondul de reparații al asociației. În clădirile noi verificăm cartea tehnică, garanțiile constructorului și costurile lunare ale ansamblului.",
        "Riscurile specifice zonei sunt uzura mai rapidă la închirierea către studenți, zgomotul în serile de weekend și perioadele cu cerere redusă vara. Le includem în calcul prin buget de mentenanță și prin scenarii prudente, ca decizia să nu depindă de cea mai bună lună a anului."),
      sec("Cum administrăm apartamentele din Complexul Studențesc",
        "Prin ApArt Hotel ne ocupăm de fotografii, descrieri, prețuri, comunicarea cu oaspeții, curățenie, mentenanță și raportare lunară. Pentru chiria clasică putem selecta chiriașii, pregăti contractul și preda locuința cu proces-verbal și fotografii.",
        "Proprietarul vede în raport încasările, costurile canalelor, utilitățile și comisionul, astfel încât rezultatul net să fie ușor de verificat. Dacă apartamentul nu se potrivește regimului hotelier, spunem asta înainte de semnare."),
      sec("Întrebări frecvente despre Complexul Studențesc",
        "Cât de aproape este centrul? Conform datelor noastre despre zonă, tramvaiul ajunge în centrul orașului în aproximativ 10 minute, iar pe jos traseul prin Parcul Rozelor și pe malul Begăi este plăcut pentru oaspeți.",
        "Merită un apartament nou sau unul renovat? Depinde de preț. Un apartament renovat bine, cumpărat corect, poate recupera investiția mai repede decât o unitate nouă scumpă. Comparăm ambele variante în același scenariu de ocupare și tarif."),
      zoneGuide("Complexul Studențesc are sens în comparație cu celelalte zone ale orașului; ghidul de mai jos arată ce verificăm în fiecare."),
      processBlock("achiziția sau administrarea unui apartament în Complexul Studențesc"),
      glossary,
      contactBlock("Dacă ai un apartament în Complexul Studențesc sau vrei să cumperi unul, trimite-ne adresa și câteva fotografii pentru o primă analiză."),
    ].join(""),
  },

  "/blog": {
    body: [
      sec("Ce găsești pe blogul RealTrust",
        `Blogul RealTrust adună ghiduri practice despre piața imobiliară din Timișoara: cum alegi un cartier, cum compari prețul pe metru pătrat, cum calculezi randamentul net și ce documente pregătești la vânzare sau la închiriere. Articolele sunt semnate de ${a("/autor/adrian-costi", "Adrian Costi, fondator RealTrust")} și publicate de RealTrust, pentru proprietari, cumpărători, investitori și oaspeți, fără promisiuni de câștig garantat.`,
        "Fiecare ghid trimite spre instrumentele care te ajută să aplici informația pe propria proprietate: calculatorul de randament imobiliar, evaluarea gratuită, catalogul de investiții și paginile de cartier."),
      localTimisoara("Multe articole pornesc de la întrebări locale: ce înseamnă să locuiești în apropiere de universități, de hub-urile de birouri sau de Aeroport."),
      sec("Ghiduri pentru proprietari",
        "Proprietarii găsesc explicații despre pregătirea apartamentului pentru vânzare, alegerea chiriașului, contractul de închiriere, inventarul și predarea locuinței. Pentru regim hotelier explicăm autorizările, dotările minime, fotografiile, prețurile dinamice, curățenia și raportarea.",
        `${commercialFacts} Condițiile complete sunt în pagina ${a("/conditii-proprietari", "condiții pentru proprietari")}.`),
      sec("Ghiduri pentru investitori",
        "Investitorii pot citi analize despre cartierele cu cerere de chirie, despre ansamblurile noi și despre diferența dintre randamentul brut și cel net. Explicăm cum se citește un scenariu prudent, unul standard și unul favorabil și de ce ocuparea foarte mare nu trebuie folosită ca ipoteză de bază.",
        `Pentru proprietăți concrete consultă ${a("/catalog-investitii", "catalogul de investiții Timișoara")} și ${a("/piata-imobiliara-timisoara", "analiza pieței imobiliare")}.`),
      sec("Ghiduri pentru oaspeți și pentru cei care se mută în Timișoara",
        "Oaspeții și noii locuitori găsesc informații despre zone, transport, parcuri, restaurante și obiective precum Piața Unirii, Piața Victoriei, Catedrala Mitropolitană și Bastionul Theresia. Explicăm ce înseamnă o cazare în apropiere de Iulius Town sau la câteva minute de Gara de Nord.",
        "Pentru cazare în apartamente administrate de ApArt Hotel vezi pagina de cazare, unde găsești proprietățile disponibile și rezervarea directă."),
      sec("Cum folosim sursele și cifrele",
        "Prețurile, chiriile și tendințele sunt prezentate ca repere, cu perioada la care se referă. Când o informație se schimbă, actualizăm articolul sau trimitem la sursa curentă. Nu inventăm testimoniale, fotografii locale sau rezultate.",
        "Estimările de randament urmează aceeași grilă pe tot site-ul, ca să nu găsești cifre diferite între articole, calculatoare și paginile de servicii."),
      sec("Cum alegi articolul potrivit",
        "Dacă vrei să vinzi, începe cu ghidurile despre evaluare și pregătirea proprietății. Dacă vrei să cumperi pentru investiție, începe cu analizele de cartier și cu explicațiile despre costuri. Dacă ai deja un apartament, citește ghidurile despre chirie clasică și regim hotelier și apoi calculează scenariul tău.",
        "Categoriile blogului grupează articolele pe teme, iar fiecare articol are linkuri spre ghidurile înrudite."),
      zoneGuide("Ghidurile de pe blog trimit adesea la aceste profiluri de zonă; le rezumăm aici ca punct de plecare."),
      processBlock("orice întrebare pornită de la un articol"),
      glossary,
      contactBlock("Dacă nu găsești răspunsul într-un articol, trimite-ne întrebarea și o includem în ghidurile viitoare."),
    ].join(""),
  },

  "/imobiliare": {
    body: [
      sec("Servicii imobiliare complete în Timișoara",
        "RealTrust te ajută la vânzarea, cumpărarea și închirierea apartamentelor, caselor și terenurilor din Timișoara și din zona metropolitană. Pornim de la proprietate și de la obiectivul tău: preț bun, timp scurt de vânzare, chiriaș potrivit sau o investiție cu randament realist.",
        "Comisioanele sunt clare: vânzare 2–4%, închiriere 50–100% din prima chirie, administrare 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb). Publicarea și analiza inițială sunt gratuite și fără exclusivitate."),
      localTimisoara("Pentru fiecare tranzacție comparăm proprietatea cu oferte similare din același cartier și din zonele vecine."),
      sec("Vânzarea unei proprietăți",
        "Începem cu evaluarea, verificarea actelor și stabilirea prețului de pornire. Pregătim fotografiile, descrierea și planul de promovare, filtrăm cumpărătorii și organizăm vizionările direct la proprietate. La negociere folosim comparabile reale, nu doar prețul cerut în alte anunțuri.",
        "Te însoțim până la notar și explicăm documentele necesare: extras de carte funciară, certificat energetic, adeverința de la asociație și situația fiscală."),
      sec("Cumpărarea unei locuințe sau a unei investiții",
        "Pentru cumpărători selectăm proprietăți după buget, zonă, suprafață și scop. Verificăm costurile complete, starea tehnică și riscurile juridice înainte de ofertă. Dacă scopul este investiția, comparăm chiria clasică și regimul hotelier pe aceeași proprietate.",
        `${commercialFacts}`),
      sec("Închirierea pe termen lung",
        "Stabilim chiria pe baza comparabilelor din zonă, verificăm chiriașii și pregătim contractul, inventarul și procesul-verbal de predare. Pentru proprietarii care nu locuiesc în Timișoara putem gestiona vizionările și predarea.",
        "Chiriașii găsesc la noi apartamente verificate, cu informații corecte despre costuri, utilități și regulile clădirii."),
      sec("Evaluare și consultanță",
        `Poți cere o ${a("/evaluare-gratuita", "evaluare gratuită a proprietății")} sau poți începe cu ${a("/calculator-randament", "calculatorul de randament imobiliar")}. Evaluarea ia în calcul suprafața utilă, etajul, starea, parcarea, vecinătatea și cererea actuală.`,
        "Consultanța nu se oprește la preț: explicăm ce reparații merită făcute înainte de vânzare și ce investiții nu se recuperează."),
      sec("De ce RealTrust",
        `Lucrăm în imobiliare din ${REAL_ESTATE_SINCE} și administrăm apartamente în regim hotelier din ${HOTEL_MANAGEMENT_SINCE}, așa că vedem piața atât din perspectiva vânzării, cât și a exploatării. Spunem deschis când o proprietate nu se potrivește scopului tău.`,
        "Toate comunicările importante sunt în scris, iar fiecare etapă are un responsabil clar."),
      zoneGuide("Înainte de orice tranzacție comparăm zona proprietății cu alternativele din oraș."),
      processBlock("vânzarea, cumpărarea sau închirierea unei proprietăți"),
      glossary,
      contactBlock("Spune-ne ce proprietate ai sau ce cauți și îți propunem pașii potriviți."),
    ].join(""),
  },

  "/evaluare-gratuita": {
    body: [
      sec("Ce primești la evaluarea gratuită",
        "Evaluarea gratuită RealTrust îți oferă un interval de preț de piață pentru apartamentul, casa sau terenul tău din Timișoara, o estimare a chiriei posibile și, dacă te interesează, un scenariu pentru regim hotelier. Răspundem în 24 de ore lucrătoare și nu ai nicio obligație după primirea evaluării.",
        "Evaluarea este o estimare de piață făcută de consultanți imobiliari, nu un raport de evaluare ANEVAR pentru bancă. Dacă ai nevoie de raport pentru credit, îți explicăm diferența și pașii."),
      localTimisoara("La evaluare, locația exactă contează la fel de mult ca suprafața: două apartamente identice pot avea prețuri diferite pe străzi diferite."),
      sec("Cum calculăm prețul de piață",
        "Pornim de la prețul pe metru pătrat al proprietăților comparabile din aceeași zonă, ajustat pentru suprafața utilă, etaj, anul construcției, starea, compartimentare, parcare și vedere. Folosim repere din anunțurile colectate și din indicii de piață, apoi verificăm rezultatul cu experiența tranzacțiilor din zonă.",
        "Separăm prețul cerut în anunțuri de prețul la care se pot încheia tranzacțiile, pentru că diferența poate fi semnificativă în cartierele cu multă ofertă."),
      sec("Ce informații ne trimiți",
        "Ne ajută adresa sau zona, suprafața utilă, numărul de camere, etajul, anul blocului, starea și câteva fotografii. Pentru case contează suprafața terenului și a construcției, iar pentru terenuri regimul urbanistic și accesul la utilități.",
        "Datele tale sunt folosite doar pentru evaluare și pentru discuția care urmează. Nu publicăm proprietatea fără acordul tău explicit."),
      sec("Evaluare pentru vânzare, chirie sau investiție",
        "Dacă vrei să vinzi, îți spunem prețul de pornire recomandat și ce reparații merită făcute. Dacă vrei să închiriezi, estimăm chiria lunară și profilul chiriașului. Dacă vrei să compari chiria clasică cu regimul hotelier, calculăm ambele variante.",
        `${commercialFacts}`),
      sec("Vizionarea la proprietate",
        "Pentru o evaluare mai precisă venim la proprietate, pentru că nu avem birou deschis clienților și preferăm să vedem locuința reală. Verificăm starea, luminozitatea, zgomotul, instalațiile și blocul.",
        "După vizită actualizăm estimarea și îți explicăm ce a schimbat-o."),
      sec("Întrebări frecvente despre evaluare",
        "Costă ceva evaluarea? Nu. Mă obligă la un contract? Nu. Cât durează? Prima estimare vine în 24 de ore lucrătoare. Pot evalua o proprietate din Dumbrăvița sau Giroc? Da, acoperim și zona metropolitană.",
        `Poți începe și singur cu ${a("/calculator-randament", "calculatorul de randament imobiliar")}, apoi ne trimiți rezultatul pentru verificare.`),
      zoneGuide("Evaluarea ține cont de profilul zonei; iată ce urmărim în principalele cartiere."),
      processBlock("evaluarea gratuită"),
      glossary,
      contactBlock("Completează formularul de evaluare sau scrie-ne pe WhatsApp cu adresa și câteva fotografii."),
    ].join(""),
  },

  "/piata-imobiliara-timisoara": {
    body: [
      sec("Cum citești datele despre piața imobiliară din Timișoara",
        "Pagina prezintă prețuri medii pe metru pătrat pe cartiere și tendințe recente. Mediile ajută la orientare, dar nu înlocuiesc evaluarea unei proprietăți concrete: în același cartier, un apartament renovat într-un bloc bun poate avea un preț mult diferit de unul care necesită lucrări.",
        "Prețurile din anunțuri sunt de obicei mai mari decât prețurile finale de tranzacție. De aceea folosim mediile ca punct de plecare și le ajustăm pentru starea, etajul și vecinătatea proprietății."),
      localTimisoara("Diferențele de preț dintre cartiere reflectă în mare parte accesul la centru, la universități și la locurile de muncă."),
      sec("Zone centrale și premium",
        "Cetate, Centru, Iosefin și Elisabetin au cerere constantă datorită clădirilor istorice, apropierii de Piața Unirii și Piața Victoriei și atractivității pentru turiști. Prețul de intrare este mai mare, iar renovarea clădirilor vechi poate cere bugete importante.",
        "Ansamblurile noi din nord, din apropiere de Iulius Town și de birourile din zonă, atrag profesioniști și investitori, dar trebuie comparate atent costurile lunare și oferta concurentă."),
      sec("Zone accesibile și metropolitane",
        "Calea Lipovei, Calea Șagului, Giroc, Chișoda, Dumbrăvița și Moșnița Nouă oferă suprafețe mai mari la prețuri pe metru pătrat mai mici, dar timpul de deplasare și infrastructura diferă mult de la o stradă la alta.",
        "Pentru familii contează școlile și parcarea; pentru investitori contează lichiditatea și cererea de chirie în afara orașului."),
      sec("Ce înseamnă piața pentru vânzători",
        "Un vânzător câștigă timp când prețul de pornire este aliniat cu comparabilele reale. Un preț prea mare face anunțul să stea nevândut, iar reducerile succesive slăbesc poziția de negociere.",
        `Dacă vrei să afli unde se încadrează proprietatea ta, cere o ${a("/evaluare-gratuita", "evaluare gratuită")}.`),
      sec("Ce înseamnă piața pentru investitori",
        "Pentru investitori, prețul pe metru pătrat trebuie pus lângă chiria realizabilă și lângă costurile de exploatare. O zonă ieftină nu este automat profitabilă, iar o zonă scumpă poate avea cererea care justifică prețul.",
        `${commercialFacts} Folosește ${a("/calculator-randament", "calculatorul de randament imobiliar")} pentru propriul scenariu.`),
      sec("Cum actualizăm informațiile",
        "Datele sunt actualizate periodic, iar fiecare tabel indică perioada la care se referă. Când apar schimbări importante, explicăm în blog ce le-a provocat și cum pot influența deciziile de cumpărare sau vânzare.",
        "Nu prezentăm previziuni ca certitudini; arătăm tendințe și riscuri."),
      zoneGuide("Mediile de preț au sens doar împreună cu profilul fiecărei zone."),
      processBlock("o analiză de piață personalizată"),
      glossary,
      contactBlock("Dacă vrei o analiză de piață pentru o stradă sau un ansamblu anume, scrie-ne zona și tipul proprietății."),
    ].join(""),
  },

  "/imobiliare-timisoara/giroc": {
    body: [
      sec("De ce aleg familiile și investitorii Giroc",
        "Giroc este o comună metropolitană de la sud de Timișoara, cu ansambluri rezidențiale noi, case și apartamente cu suprafețe generoase. Potrivit datelor noastre despre zonă, centrul Timișoarei este la aproximativ 10 minute cu mașina în afara orelor de vârf, iar Shopping City Timișoara la aproximativ 5 minute.",
        "Zona atrage familii care vor mai mult spațiu, parcare și liniște, dar și investitori care caută apartamente noi la un preț pe metru pătrat mai mic decât în centru."),
      localTimisoara("Pentru Giroc comparăm proprietățile cu Calea Girocului, Chișoda și Calea Martirilor, unde publicul și prețurile sunt apropiate."),
      sec("Apartamente noi și case în Giroc",
        "Apartamentele din ansamblurile noi au de obicei eficiență energetică bună, parcare și spații verzi, dar costurile de întreținere și calitatea execuției diferă între dezvoltatori. Casele oferă teren și intimitate, cu costuri mai mari de mentenanță.",
        "Verificăm cartea tehnică, recepția lucrărilor, racordurile la utilități și accesul rutier înainte de orice recomandare."),
      sec("Transport și timp de deplasare",
        "Pentru Giroc timpul de deplasare se schimbă mult la orele de vârf. Verificăm traseul real spre UVT, centru, Iulius Town și Aeroport, dar și liniile de autobuz și distanța până la stație.",
        "Un apartament la 5 minute pe jos de stație este mai ușor de închiriat studenților sau profesioniștilor fără mașină decât unul aflat la marginea comunei."),
      sec("Chirie sau regim hotelier în Giroc",
        "În Giroc cererea dominantă este de chirie pe termen lung pentru familii și profesioniști. Regimul hotelier poate funcționa pentru oaspeți cu mașină sau pentru sejururi mai lungi, dar trebuie testat cu tarife comparabile reale.",
        `${commercialFacts}`),
      sec("Costuri de verificat în zona metropolitană",
        "Pe lângă prețul de achiziție, includem în calcul întreținerea ansamblului, taxele locale, eventualele costuri de racordare și deplasarea zilnică. La case contează și costul încălzirii și al întreținerii curții.",
        "Compară mereu costul total lunar cu varianta din oraș, nu doar prețul pe metru pătrat."),
      sec("Întrebări frecvente despre Giroc",
        "Este Giroc potrivit pentru familii? Da, pentru cei care vor spațiu și au mobilitate. Este potrivit pentru investiție? Da, dacă prețul de cumpărare este corect și cererea de chirie este verificată pe strada respectivă.",
        `Pentru comparație vezi și ${a("/imobiliare-timisoara/dumbravita", "apartamentele din Dumbrăvița")} și ${a("/cartiere", "toate cartierele Timișoarei")}.`),
      zoneGuide("Giroc se compară cel mai bine cu celelalte zone rezidențiale și metropolitane; iată criteriile."),
      processBlock("achiziția sau închirierea unei proprietăți în Giroc"),
      glossary,
      contactBlock("Dacă ai o proprietate în Giroc sau vrei să cumperi aici, trimite-ne detaliile pentru o analiză."),
    ].join(""),
  },

  "/catalog-investitii": {
    body: [
      sec("Ce conține catalogul de investiții",
        "Catalogul reunește proprietăți din Timișoara analizate pentru investiție: preț, zonă, suprafață, stare, chirie estimată și scenariu pentru regim hotelier. Pentru fiecare proprietate afișăm randamentul din datele ei, iar acolo unde nu există date suficiente folosim intervalul estimat de 6,5–9,4% net pe an.",
        "Catalogul nu este o listă de promisiuni. Fiecare cifră este o estimare care trebuie verificată la vizionare și în documente."),
      localTimisoara("Proprietățile din catalog sunt grupate pe zone, ca să poți compara investițiile din același tip de cartier."),
      sec("Cum sunt selectate proprietățile",
        "Includem proprietăți cu preț coerent față de piață, cu cerere verificabilă de chirie și cu acte clare. Evităm unitățile care funcționează doar într-un scenariu foarte optimist sau care au probleme tehnice greu de estimat.",
        "Pentru fiecare proprietate explicăm punctele tari, riscurile principale și ce trebuie verificat înainte de ofertă."),
      sec("Chirie clasică versus regim hotelier",
        "Chiria clasică aduce venit predictibil și costuri de administrare mai mici. Regimul hotelier poate aduce venit net mai mare, dar depinde de ocupare, tarif, sezon și calitatea administrării.",
        `${commercialFacts}`),
      sec("Cum citești randamentul din catalog",
        "Randamentul net este calculat după comisioanele canalelor, utilități și administrare, raportat la prețul de achiziție și costurile inițiale. Nu include aprecierea viitoare a prețului, care este prezentată separat.",
        `Pentru propriul calcul folosește ${a("/analiza-roi-apartament", "analiza de randament imobiliar")} sau ${a("/calculator-randament", "calculatorul de randament imobiliar")}.`),
      sec("Riscuri de luat în calcul",
        "Riscurile principale sunt ocuparea mai mică decât în scenariu, costuri de renovare peste buget, schimbări în regulile clădirii și concurența din același ansamblu. Le tratăm prin scenarii prudente și prin rezerve de buget.",
        "Recomandăm să nu investești o sumă de care ai nevoie pe termen scurt și să compari cel puțin trei variante."),
      sec("Administrare după cumpărare",
        "După achiziție, ApArt Hotel poate prelua pregătirea, mobilarea recomandată, fotografiile, publicarea și administrarea zilnică. Primești raport lunar cu încasările și costurile.",
        "Dacă preferi chiria clasică, ne ocupăm de selecția chiriașului și de contract."),
      zoneGuide("Proprietățile din catalog sunt evaluate după profilul zonei; criteriile sunt rezumate mai jos."),
      processBlock("selecția unei investiții din catalog"),
      glossary,
      contactBlock("Spune-ne bugetul și obiectivul și îți trimitem proprietățile din catalog care se potrivesc."),
    ].join(""),
  },

  "/calculator-randament": {
    body: [
      sec("Ce calculează instrumentul",
        "Calculatorul de randament imobiliar compară, pentru proprietatea ta, chiria clasică și regimul hotelier. Alegi tipul proprietății, locația și suprafața, apoi primești venitul net lunar estimat pentru ambele variante și randamentul anual raportat la valoarea proprietății.",
        "Rezultatul este o estimare bazată pe chirii și tarife din zonă, nu o garanție. O folosim ca punct de plecare pentru discuția cu proprietarul."),
      localTimisoara("Calculatorul folosește repere diferite pentru fiecare zonă, pentru că cererea diferă între centru, campus, nord și zona metropolitană."),
      sec("Ce ipoteze folosește calculatorul",
        `${commercialFacts}`,
        "Pentru chiria clasică pornim de la chiria lunară realizabilă în zonă; pentru regim hotelier de la tariful pe noapte și ocupare, din care scădem comisioanele canalelor, utilitățile și administrarea."),
      sec("Cum interpretezi rezultatul",
        "Dacă diferența dintre regimul hotelier și chiria clasică este mică, chiria clasică poate fi alegerea mai simplă. Dacă diferența este mare, merită verificate costurile de pregătire și cererea reală pe adresa ta.",
        "Testează și un scenariu prudent: dacă rezultatul rămâne bun la ocupare mai mică, investiția este mai rezistentă."),
      sec("Costuri de achiziție și pregătire",
        "La prețul apartamentului se adaugă notarul, comisionul, eventualul TVA, mobilarea și dotările. Pentru regim hotelier mai intră fotografiile, lenjeria, consumabilele și eventualele autorizări.",
        "Calculatorul arată venitul operațional; pentru recuperarea investiției, adaugă costurile inițiale în analiza completă."),
      sec("Pași după calcul",
        `Dacă rezultatul te interesează, cere o ${a("/evaluare-gratuita", "evaluare gratuită")} sau trimite cererea direct din calculator. Un consultant verifică datele și îți explică diferențele față de estimare.`,
        `Pentru o analiză detaliată, cu matrice de ocupare și tarif, vezi ${a("/analiza-roi-apartament", "analiza de randament imobiliar")}.`),
      sec("Întrebări frecvente despre calculator",
        "Ce randament este bun în Timișoara? Pentru regim hotelier administrat, estimăm 6,5–9,4% net pe an, în funcție de zonă, ocupare și amenajare. De ce diferă rezultatul de la o zonă la alta? Pentru că tarifele, chiriile și cererea diferă.",
        "Pot folosi calculatorul pentru o casă? Da, calculatorul acceptă și case, vile și pensiuni, cu repere separate."),
      zoneGuide("Rezultatul calculatorului se interpretează diferit în funcție de zonă."),
      processBlock("verificarea unui calcul de randament"),
      glossary,
      contactBlock("După calcul, trimite-ne rezultatul și îl verificăm pe proprietatea reală."),
    ].join(""),
  },

  "/hostscan-ai": {
    body: [
      sec("Ce face HostScan AI",
        "HostScan AI analizează linkul anunțului sau fotografiile proprietății și estimează tariful pe noapte, venitul net lunar în regim hotelier și îmbunătățirile care pot crește atractivitatea pentru oaspeți. Analiza este gratuită și durează câteva minute.",
        "Rezultatul este o primă orientare generată automat; un consultant RealTrust îl poate verifica pe proprietatea reală."),
      localTimisoara("HostScan AI ține cont de zona proprietății, pentru că aceeași amenajare are alt potențial în centru, lângă campus sau lângă Aeroport."),
      sec("Ce analizează în fotografii",
        "Analiza urmărește luminozitatea, ordinea, starea finisajelor, mobilierul, patul, bucătăria, baia și calitatea fotografiilor. Pentru oaspeți, fotografiile clare și reale contează mult în decizia de rezervare.",
        "Recomandările sunt practice: ce merită schimbat, ce merită fotografiat altfel și ce dotări lipsesc."),
      sec("Cum estimează venitul",
        `Estimarea pornește de la tarife comparabile din zonă și de la ocupare. ${commercialFacts}`,
        "Dacă proprietatea se potrivește mai bine chiriei clasice, analiza o spune."),
      sec("Cum folosești rezultatul",
        "Poți folosi analiza ca să decizi dacă merită să investești în amenajare, ca să compari două proprietăți sau ca să pregătești discuția cu un administrator.",
        `Pentru un calcul mai detaliat folosește ${a("/calculator-randament", "calculatorul de randament imobiliar")}.`),
      sec("Limitele analizei automate",
        "Fotografiile nu arată zgomotul, mirosul, starea instalațiilor sau regulile asociației. De aceea analiza automată nu înlocuiește vizita la proprietate și verificarea documentelor.",
        "Nu inventăm fotografii și nu modificăm imaginile tale pentru a ascunde probleme."),
      sec("Confidențialitate",
        "Fotografiile și linkurile trimise sunt folosite doar pentru analiză. Nu publicăm proprietatea fără acordul tău explicit.",
        "Poți cere oricând ștergerea datelor trimise."),
      zoneGuide("HostScan AI compară proprietatea cu profilul zonei; iată ce înseamnă fiecare profil."),
      processBlock("verificarea unei analize HostScan AI"),
      glossary,
      contactBlock("După analiză, poți cere o verificare făcută de un consultant RealTrust."),
    ].join(""),
  },

  "/preturi": {
    body: [
      sec("Cum se calculează comisionul de administrare",
        "Comisionul RealTrust pentru administrarea în regim hotelier este de 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb), nu din venitul brut. Venitul net înseamnă încasările efectiv virate de Booking/Airbnb. Menajul este separat și apare distinct în raport.",
        "Pachetele sunt Starter 15%, Esențial 18%, Standard 20% și Premium 25%, toate + TVA, în funcție de serviciile incluse."),
      localTimisoara("Prețul de administrare este același în toate cartierele; diferă venitul estimat, pentru că cererea diferă între zone."),
      sec("Ce include fiecare pachet",
        "Toate pachetele includ publicarea pe canale, comunicarea cu oaspeții și raportarea lunară. Pachetele superioare adaugă optimizarea prețurilor, coordonarea mentenanței și servicii suplimentare pentru proprietar.",
        "Detaliile exacte ale fiecărui pachet sunt prezentate în tabelul de pe pagină și în contract, înainte de semnare."),
      sec("Contract și condiții",
        "Contract de 12 luni în total: primele 90 de zile perioadă inițială de lansare, apoi 9 luni, cu prelungire automată pentru perioade de 12 luni. Perioada de lansare nu este o perioadă de probă. Preaviz scris 30 de zile. Nu există costuri ascunse: fiecare cost apare în raportul lunar.",
        `Condițiile complete sunt în pagina ${a("/conditii-proprietari", "condiții pentru proprietari")}.`),
      sec("Exemplu de calcul",
        "Dacă într-o lună încasările brute sunt de 1.000 de euro, iar comisioanele canalelor sunt de 150 de euro, încasările nete virate de Booking/Airbnb sunt 850 de euro. La un comision Esențial de 18% + TVA, administrarea este 153 de euro + TVA, calculată pe încasările nete; utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului, iar menajul este suportat de oaspete separat. Exemplul este ilustrativ; cifrele reale depind de proprietate.",
        "Estimările noastre folosesc un randament net de 6,5–9,4% pe an și o ocupare anuală de 65–75%, cu 70% implicit."),
      sec("Alte servicii și comisioane",
        "Pentru vânzare comisionul este 2–4%, iar pentru închiriere pe termen lung 50–100% din prima chirie. Publicarea și analiza inițială sunt gratuite și fără exclusivitate.",
        `Poți estima venitul cu ${a("/calculator-randament", "calculatorul de randament imobiliar")}.`),
      sec("Cum alegi pachetul",
        "Dacă locuiești în Timișoara și poți rezolva singur unele sarcini, Starter poate fi suficient. Dacă locuiești în altă parte și vrei administrare completă, Standard este de obicei alegerea potrivită.",
        "Îți recomandăm pachetul după o discuție despre proprietate, nu înainte."),
      zoneGuide("Comisionul este același, dar venitul estimat depinde de zonă."),
      processBlock("preluarea în administrare a unei proprietăți"),
      glossary,
      contactBlock("Cere o ofertă pentru proprietatea ta și îți explicăm ce pachet se potrivește."),
    ].join(""),
  },
};

for (const [path, sections] of Object.entries(REMAINING_PAGE_SECTIONS)) {
  LOW_SCORE_PAGE_SEO[path] = { bodyEn: REMAINING_PAGE_GUIDES_EN[path] +
    sec("Local areas, access and development comparisons", "Compare Cetate, Iosefin, Fabric, Elisabetin, Complex Studențesc, Circumvalațiunii, Aradului, Girocului and the metropolitan localities of Dumbrăvița, Giroc, Chișoda, Ghiroda and Moșnița Nouă by actual address, building, floor, usable area, condition and parking. Check the walking route to transport, UVT, UPT and UMF, and routes to Iulius Town, Openville, Vox Technology Park, Shopping City, the Airport and North Station. A five-minute walk must be verified, not assumed. Development names do not guarantee current inventory or equal operating costs.") +
    sec("Process and comparable properties", "We start with your goal, budget and timescale, collect property facts and compare similar offers. A visit checks noise, installations and building condition; findings can change the estimate. Costs, responsibilities and reporting are clarified in writing. The neighbourhood guides distinguish central, historic, campus, northern and metropolitan locations; the same property and travel criteria apply to every comparison.") +
    sec("Transparent cost definitions and estimates", "Gross income is revenue before costs. For management, net income is actual Booking/Airbnb payout; management is 15–25% + VAT of that net and cleaning is separate. Estimated annual net yield is 6.5–9.4%, annual occupancy 65–75%, with 70% as the calculator default. 12-month contract in total: the first 90 days are the initial launch period, followed by 9 months, with automatic renewal for 12-month periods. The launch period is not a trial period. 30 days' written notice. These are estimates, not guaranteed receipts. Compare achievable rates, seasonal demand, repair reserves and complete purchase/preparation costs rather than assuming a strong month repeats all year.") +
    sec("Contact and next steps", `RealTrust and ApArt Hotel are operated by SC Imo Business Centrum SRL. Real estate activity started in ${REAL_ESTATE_SINCE}, short-term rental management in ${HOTEL_MANAGEMENT_SINCE}. Contact is available 24/7 at +40 799 069 256 or info@realtrust.ro. There is no office open to customers: viewings take place at the property and discussions can be remote. Consult <a href="${B}/evaluare-gratuita">free valuation</a>, <a href="${B}/calculator-randament">ROI calculator</a> or <a href="${B}/cazare">ApArt Hotel accommodation</a>.`), body: [
    sections.map(([title, paragraphs]) => sec(title, ...paragraphs)).join(""),
    localTimisoara("Criteriile locale se verifică pe adresa proprietății, în funcție de scopul tău."),
    zoneGuide("Compară accesul și tipul de proprietate înainte de a alege o zonă."),
    processBlock("solicitarea ta imobiliară în Timișoara"),
    glossary,
    sec("Condiții transparente și estimări, nu garanții", commercialFacts),
    contactBlock(`Pentru următorul pas consultă ${a("/evaluare-gratuita", "evaluarea gratuită")}, ${a("/calculator-randament", "Calculatorul de randament imobiliar")} sau ${a("/cazare", "cazarea ApArt Hotel")}.`),
  ].join("") };
}

for (const path of ["/cazare", "/oaspeti"]) {
  const intro = path === "/cazare"
    ? sec("Cazare ApArt Hotel: alegerea apartamentului pentru sejur", "Pagina de cazare este punctul de plecare pentru un sejur în Timișoara, fie că vii pentru lucru, studii, o vizită medicală sau câteva zile în oraș. Alege proprietatea după datele reale ale călătoriei și după facilitățile confirmate în descriere, nu doar după numele ansamblului. Înainte de rezervare, verifică adresa, capacitatea și condițiile, apoi păstrează confirmarea pentru sosire. Dacă ai o cerință esențială, discut-o înainte de plată. Oferta se schimbă odată cu disponibilitatea, iar fotografiile și informațiile apartamentului ales au prioritate față de orice prezentare generală. Ghidul de mai jos te ajută să compari zonele, costul complet și organizarea sejurului. Pentru proprietarii care caută administrare, informațiile comerciale sunt în pagina dedicată proprietarilor, separat de rezervările pentru oaspeți.")
    : sec("Lista de apartamente: compară proprietățile disponibile", "Lista pentru oaspeți permite compararea apartamentelor din Timișoara după informațiile afișate pentru fiecare proprietate. Pornește de la datele sejurului, bugetul total și numărul de persoane, apoi verifică zona, accesul și dotările importante. Un apartament disponibil într-o perioadă poate fi rezervat în alta, așa că verificarea calendarului rămâne necesară înainte de plată. Fotografiile reprezintă unitatea descrisă, nu un standard identic pentru toate locuințele. Dacă ai nevoie de parcare, accesibilitate sau o anumită distribuție a paturilor, confirmă aceste detalii pentru unitatea aleasă. Consultă și pagina principală de cazare pentru organizarea sosirii și condițiile sejurului. Ghidul de mai jos explică ce merită comparat și ce informații trebuie păstrate private, astfel încât alegerea unui apartament să fie făcută pe date concrete, fără a confunda o simplă căutare cu o rezervare confirmată.");
  const introEn = path === "/cazare"
    ? sec("ApArt Hotel accommodation: choosing your stay", "Start with your actual dates and confirmed amenities, whether travelling for work, study, a medical visit or a city break. Check the address, capacity and conditions before booking and keep the confirmation. Discuss essential requirements before paying. Availability changes, and the selected apartment's photos and information take precedence over a general presentation. The guide below compares areas, complete costs and arrival arrangements. Property management information for owners is separate from guest bookings.")
    : sec("Apartment listings: compare the available properties", "Compare Timișoara apartments using the information for each unit. Start with stay dates, total budget and guest count, then check the area, access and essential amenities. Recheck availability before payment. Photos represent the listed apartment, not identical amenities in every unit. Confirm parking, accessibility and bed arrangements for your chosen property. Also consult the main accommodation page for arrival and stay conditions. A search is not a confirmed reservation.");
  LOW_SCORE_PAGE_SEO[path] = { body: intro + GUEST_STAY_GUIDE_RO, bodyEn: introEn + GUEST_STAY_GUIDE_EN };
}

export const getLowScorePageSeo = (pathname: string) => LOW_SCORE_PAGE_SEO[pathname.replace(/\/+$/, "") || "/"];
