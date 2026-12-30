import { lazy, Suspense, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import SEOHead from "@/components/SEOHead";
import PageBreadcrumb from "@/components/PageBreadcrumb";
import { HOST_TRUST, guestRatingLabel } from "@/lib/businessFacts";
import { ownerAdsUtm } from "@/lib/ownerAdsLanding";
import { withCampaignTracking } from "@/lib/campaignAttribution";
import { submitLead } from "@/lib/leadSubmission";
// Fotografii doar din cazări active, cu proveniență verificabilă în catalog
// (src/data/properties.ts): apt-03 = AVENUE of MARA (images[0]);
// ateneo-studio-01 = ATENEO Studio DeLuxe (ateneoBookingGallery);
// sunset-studio-01 = Sunset Da-Ra (sunsetBookingGallery);
// helios.webp = HELIOS ApArt Hotel; modern-studio.webp = MODERN Studio.
// NU folosi apt-02 (FullView, ieșit din portofoliu), apt-06 (GREEN FOREST/Denya,
// inactiv) sau apt-04/apt-05 (proveniență neidentificată în catalog).
import heroImg from "@/assets/apt-03.webp";
import chapterAsset1 from "@/assets/ateneo-booking/ateneo-studio-01.webp.asset.json";
import chapterAsset2 from "@/assets/sunset-booking/sunset-studio-01.webp.asset.json";
import chapterImg3 from "@/assets/helios.webp";
import chapterImg4 from "@/assets/modern-studio.webp";

const chapterImg1 = chapterAsset1.url;
const chapterImg2 = chapterAsset2.url;

const Header = lazy(() => import("@/components/Header"));
const Footer = lazy(() => import("@/components/Footer"));

/**
 * Ghidul de decizie RealTrust — text integral, ediția 1, decembrie 2026.
 * Sursa unică: pagina și PDF-ul descărcabil se generează din același conținut.
 * Cifrele vin din businessFacts (HOST_TRUST), nu sunt scrise de mână aici.
 * De confirmat cu Adrian: conținutul exact al decontului lunar.
 */

const FIGURES: Array<[string, string]> = [
  ["Selecție", "cazări administrate direct în Timișoara, cu atenție la fiecare"],
  [`${guestRatingLabel("ro")}/10`, `nota pe Booking.com, din ${HOST_TRUST.bookingReviews} de recenzii (doar Booking.com)`],
  ["Superhost", "statut pe Airbnb"],
  ["10+", "canale de rezervare sincronizate"],
  ["25+ ani", "de activitate imobiliară în Timișoara"],
  ["6,5–9,4%", "randament net estimat, afișat „până la 9,4%”, cu definiția netului lângă rezultat"],
];

interface Example {
  title: string;
  adr: number;
  classicRent: number;
  rows: Array<[string, string]>;
  netHotel: string;
  netClassic: string;
  sensitivity: string;
}

const EXAMPLES: Example[] = [
  {
    title: "Exemplul A — Studio central",
    adr: 55,
    classicRent: 350,
    rows: [
      ["Încasări cazare (55 € × ~21,3 nopți)", "1.171"],
      ["Comisioane canale (−15%)", "−176"],
      ["Administrare Standard 20% pe net", "−199"],
      ["Utilități", "−120"],
      ["Impozit ilustrativ 7%", "−47"],
    ],
    netHotel: "≈ 629",
    netClassic: "≈ 306",
    sensitivity:
      "La ocupare 60%, netul hotelier scade la ≈ 523 €; la 75%, urcă la ≈ 682 €. Pragul la care regimul hotelier egalează chiria clasică din exemplu: ocupare de circa 40%.",
  },
  {
    title: "Exemplul B — Apartament 2 camere, zonă centrală",
    adr: 69,
    classicRent: 500,
    rows: [
      ["Încasări cazare (69 € × ~21,3 nopți)", "1.469"],
      ["Comisioane canale (−15%)", "−220"],
      ["Administrare Standard 20% pe net", "−250"],
      ["Utilități", "−120"],
      ["Impozit ilustrativ 7%", "−62"],
    ],
    netHotel: "≈ 817",
    netClassic: "≈ 437",
    sensitivity:
      "La ocupare 60%: ≈ 685 €. La 75%: ≈ 884 €. Prag de egalitate cu chiria clasică: ocupare de circa 42%.",
  },
  {
    title: "Exemplul C — Apartament 3 camere",
    adr: 89,
    classicRent: 700,
    rows: [
      ["Încasări cazare (89 € × ~21,3 nopți)", "1.895"],
      ["Comisioane canale (−15%)", "−284"],
      ["Administrare Standard 20% pe net", "−322"],
      ["Utilități", "−120"],
      ["Impozit ilustrativ 7%", "−81"],
    ],
    netHotel: "≈ 1.087",
    netClassic: "≈ 612",
    sensitivity:
      "La ocupare 60%: ≈ 916 €. La 75%: ≈ 1.172 €. Prag de egalitate: ocupare de circa 43%.",
  },
];

const PACKAGES: Array<[string, string, string]> = [
  ["Starter", "15% + TVA", "vrei să păstrezi curățenia și lenjeria la tine"],
  ["Esențial", "18% + TVA", "vrei administrare de bază, fără grija zilnică"],
  ["Standard", "20% + TVA", "vrei administrare completă, pachetul din exemplele de calcul"],
  ["Premium", "25% + TVA", "vrei nivelul maxim de serviciu și raportare"],
];

const ADMIN_QUESTIONS = [
  "Pe ce bază exactă se aplică comisionul — brut, net după platforme, include curățenia sau taxa de ședere?",
  "Cât costă ieșirea în primele 90 de zile și cât după? Unde scrie, în ce articol?",
  "Fotografiile sunt incluse sau împărțite? Cât costă partea mea, pe camere?",
  "Îmi arăți un decont lunar real, anonimizat, înainte să semnez?",
  "Ce ocupare și ce tarif presupune calculul tău? Ce se întâmplă la ocupare cu 10 puncte mai mică?",
  "Cine răspunde oaspeților noaptea și în cât timp, contractual?",
  "Pe câte canale listezi și cum eviți dubla rezervare?",
  "Cine plătește utilitățile, uzura, reparațiile mici și cele mari?",
  "Taxa de ședere cine o declară și o plătește? În scris, te rog.",
  "Pot bloca nopți pentru mine? Câte, cu cât timp înainte?",
  "Ce se întâmplă cu rezervările viitoare și cu recenziile dacă plec?",
  "Care e nota ta verificabilă pe platforme și din câte recenzii?",
];

const FAQ: Array<[string, string]> = [
  [
    "Pot bloca apartamentul pentru mine?",
    "Da, cu nopți blocate din timp, în limitele agreate în contract. Blocările dese în plin sezon scad ocuparea — le planificăm împreună.",
  ],
  [
    "Cine răspunde noaptea?",
    "Urgențele, noi, 24/7. Restul mesajelor, sub 1 oră între 08:00–22:00.",
  ],
  [
    "Ce se întâmplă dacă nu merge?",
    "După perioada de lansare, ieși gratuit cu 30 de zile preaviz — sau trecem apartamentul, tot la noi, în administrare de închiriere clasică. Nu rămâi blocat: riscul tău e timpul de test, nu un contract pe ani.",
  ],
  [
    "De ce să nu fac singur?",
    "Poți. Acest ghid și articolele noastre îți dau pașii și cifrele. Ne plătești doar dacă orele tale valorează mai mult decât comisionul — calculul din capitolul 2 te ajută să verifici exact acest lucru.",
  ],
  [
    "Garantați ocuparea sau venitul?",
    "Nu. Cine garantează venitul în regim hotelier îți vinde o promisiune, nu administrare. Noi ne asumăm munca, raportarea și ieșirea gratuită după lansare, cum scrie în contract.",
  ],
];

const H2 = ({ children }: { children: string }) => (
  <h2 className="mt-16 border-t border-primary/30 pt-8 font-serif text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
    {children}
  </h2>
);
const P = ({ children }: { children: ReactNode }) => (
  <p className="mt-5 text-[1.05rem] leading-[1.85] text-muted-foreground">{children}</p>
);
const UL = ({ items }: { items: ReactNode[] }) => (
  <ul className="mt-4 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground">
    {items.map((it, i) => (
      <li key={i}>{it}</li>
    ))}
  </ul>
);

export default function GhidProprietari() {
  const location = useLocation();
  const [form, setForm] = useState({ name: "", phone: "", zone: "" });
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");

  useEffect(() => {
    // Păstrează UTM-ul sosirii pentru măsurarea în baza proprie.
    void import("@/lib/ownerAdsLanding").then((m) => m.trackOwnerAdsLanding());
  }, []);

  const downloadPdf = async () => {
    // PDF premium de 10–12 pagini, aerisit, generat din aceleași date ca pagina:
    // cifrele, exemplele, pachetele, întrebările și FAQ de mai sus.
    const { buildGhidProprietariPdf } = await import("@/lib/ghidProprietariPdf");
    const doc = await buildGhidProprietariPdf({
      figures: FIGURES,
      examples: EXAMPLES,
      packages: PACKAGES,
      adminQuestions: ADMIN_QUESTIONS,
      faq: FAQ,
      bookingReviews: HOST_TRUST.bookingReviews,
      ratingLabel: guestRatingLabel("ro"),
      heroImageUrl: heroImg,
      chapterImageUrls: [chapterImg1, chapterImg2, chapterImg3, chapterImg4],
    });
    doc.save("ghid-decizie-realtrust-timisoara.pdf");
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setState("sending");
    const utm = ownerAdsUtm(location.search);
    const res = await submitLead({
      name: form.name,
      whatsapp_number: form.phone,
      property_type: "ghid-proprietari",
      property_area: 0,
      message: `Descărcare ghid de decizie. Zonă: ${form.zone || "nespecificată"}`,
      source: "ghid-proprietari",
      // Session attribution too, not only the current URL: internal
      // navigation without the query string must not lose the campaign.
      simulation_data: withCampaignTracking({
        guide: "ghid-decizie-2026",
        zone: form.zone,
        utm,
      }),
    });
    if (res.ok) {
      setState("done");
      await downloadPdf();
    } else {
      setState("error");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="Ghid de decizie: chirie clasică sau regim hotelier | RealTrust"
        description="Cifrele înaintea promisiunilor: exemple calculate, costuri ascunse, reguli 2026, comision 15–25% + TVA și ieșire gratuită după 90 de zile în Timișoara."
        url="https://realtrust.ro/ghid-proprietari-timisoara"
        breadcrumbItems={[
          { name: "Acasă", url: "https://realtrust.ro" },
          { name: "Ghid de decizie pentru proprietari", url: "https://realtrust.ro/ghid-proprietari-timisoara" },
        ]}
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: "Apartamentul tău în Timișoara: chirie clasică sau regim hotelier?",
            author: { "@type": "Person", name: "Adrian Costi" },
            publisher: { "@type": "Organization", name: "RealTrust & ApArt Hotel" },
            inLanguage: "ro-RO",
            isAccessibleForFree: true,
          },
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: FAQ.map(([q, a]) => ({
              "@type": "Question",
              name: q,
              acceptedAnswer: { "@type": "Answer", text: a },
            })),
          },
        ]}
      />
      <Suspense fallback={null}>
        <Header />
      </Suspense>

      <main className="pb-16 pt-24">
        <div className="container mx-auto max-w-3xl px-5 md:px-4">
          <PageBreadcrumb
            items={[{ label: "Acasă", href: "/" }, { label: "Ghid de decizie pentru proprietari" }]}
            className="hidden md:block"
          />
          <img
            src={heroImg}
            alt="AVENUE of MARA ApArt Hotel, apartament administrat de RealTrust în Timișoara"
            className="mt-4 aspect-[4/5] w-full rounded-none object-cover sm:aspect-[16/10] md:aspect-[21/10]"
            loading="eager"
          />
          <article>
            <p className="mt-10 text-xs font-semibold uppercase tracking-[0.3em] text-primary">
              RealTrust &amp; ApArt Hotel · Timișoara
            </p>
            <h1 className="mt-4 font-serif text-4xl font-semibold leading-[1.08] tracking-tight text-foreground md:text-6xl">
              Apartamentul tău în Timișoara: chirie clasică sau regim hotelier?
            </h1>
            <p className="mt-5 font-serif text-xl italic text-muted-foreground md:text-2xl">
              Ghidul de decizie RealTrust — cifrele înaintea promisiunilor
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Adrian Costi, fondator RealTrust &amp; ApArt Hotel · Timișoara · Actualizat decembrie 2026 · Ediția 1
            </p>
            <blockquote className="mt-10 border-l-2 border-primary py-1 pl-6 font-serif text-xl leading-relaxed text-foreground md:text-2xl">
              Nu-ți promit venit pasiv. Îți arăt calculul, munca, costurile ascunse și contractul — inclusiv
              părțile care nu ne avantajează. Apoi decizi singur: chirie clasică, regim hotelier făcut de tine
              sau regim hotelier administrat de noi.
            </blockquote>

            <H2>Cifrele din acest ghid, cu sursa lor</H2>
            <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3">
              {FIGURES.map(([big, label]) => (
                <div key={label} className="border-t-2 border-primary/60 bg-card px-4 py-5">
                  <div className="font-serif text-4xl font-semibold tracking-tight text-foreground">{big}</div>
                  <div className="mt-1 text-sm text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>
            <P>
              Fiecare cifră de mai sus e aceeași pe site, în contracte și în răspunsurile asistentului nostru
              Andrei. Dacă o cifră se schimbă, se schimbă peste tot în aceeași zi — altfel nu merită crezută.
            </P>
            <P>
              <strong className="text-foreground">Cum citești ghidul în 15 minute:</strong> testul de 5 minute,
              banii pe hârtie, o lună concretă, regulile 2026, comisionul și ieșirea, întrebările de pus
              oricărui administrator, decizia în patru pași.
            </P>

            <H2>1. Testul de 5 minute: merită măcar calculul?</H2>
            <P>
              Regimul hotelier nu e „chirie mai mare”. E o mică unitate de cazare, cu oaspeți, recenzii,
              curățenie între sejururi și prețuri care se mișcă. Pentru unele apartamente e alegerea bună.
              Pentru altele, chiria clasică câștigă liniștit — și e mai bine să afli acest lucru dintr-un test de 5
              minute decât dintr-un an pierdut.
            </P>
            <P>
              <strong className="text-foreground">Despre apartament:</strong> e într-o zonă căutată de oaspeți —
              Centru, Complexul Studențesc, Circumvalațiunii, zona Iulius Town sau un complex nou cu parcare și
              lift? Arată bine în fotografii fără o renovare mare? Poate primi oaspeți fără să deranjeze
              vecinii?
            </P>
            <P>
              <strong className="text-foreground">Despre tine:</strong> poți bloca nopți pentru tine sau familie
              din timp? Ai 20–40 de ore pe lună pentru mesaje, curățenie, prețuri și urgențe — sau preferi să
              cumperi orele astea printr-un comision? Reziști la o lună slabă fără panică? Vrei venitul lunar
              previzibil, identic, ca un salariu? Atunci chiria clasică e construită pentru tine.
            </P>
            <P>
              <strong className="text-foreground">Cum interpretezi:</strong> dacă ai răspuns „nu” la două sau
              mai multe întrebări despre apartament, probabil chiria clasică e alegerea bună, indiferent de
              calcul. Dacă apartamentul trece testul, dar timpul tău nu, întrebarea devine alta: cât valorează
              ora ta? Acest ghid nu te împinge într-o direcție. Te ajută să nu greșești scump în niciuna.
            </P>

            <H2>2. Banii pe hârtie: trei exemple calculate complet</H2>
            <P>
              <strong className="text-foreground">Definiția netului, aceeași peste tot.</strong> Regim hotelier:
              încasări din cazare, minus comisioanele canalelor (ipoteză 15%), minus utilități (ipoteză 120
              €/lună), minus administrarea la pachetul Standard 20% aplicat pe încasările nete din cazare, minus
              impozit ilustrativ 7%. Înainte de TVA-ul pe comision. Nu include curățenia plătită de oaspete,
              taxa de ședere (taxa de promovare turistică) și reparațiile. Chirie clasică: chiria lunară, minus
              5% costuri și goluri între chiriași, minus impozit ilustrativ 8%.
            </P>
            <P>
              Tarifele medii pe noapte (ADR) sunt cele centrale din calculator: studio 55 €, 2 camere 69 €, 3
              camere 89 €. Ocuparea prudentă de lucru: 70%. Chiriile clasice din exemple sunt ipoteze de
              înlocuit cu chiria ta reală.
            </P>
            {EXAMPLES.map((ex) => (
              <section key={ex.title} className="mt-10 border border-border bg-card p-6 md:p-8">
                <h3 className="font-serif text-xl font-semibold text-foreground">{ex.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Tarif mediu {ex.adr} €/noapte · ocupare 70% · chirie clasică ipotetică {ex.classicRent} €/lună
                </p>
                <table className="mt-4 w-full text-sm tabular-nums">
                  <tbody>
                    {ex.rows.map(([label, value]) => (
                      <tr key={label} className="border-b border-border/60">
                        <td className="py-1.5 pr-3 text-muted-foreground">{label}</td>
                        <td className="whitespace-nowrap py-1.5 text-right">{value} €</td>
                      </tr>
                    ))}
                    <tr className="font-semibold text-foreground">
                      <td className="pt-2.5 pr-3">Net regim hotelier (€/lună)</td>
                      <td className="whitespace-nowrap pt-2.5 text-right">{ex.netHotel}</td>
                    </tr>
                    <tr className="font-semibold text-foreground">
                      <td className="py-1 pr-3">Net chirie clasică (€/lună)</td>
                      <td className="whitespace-nowrap py-1 text-right">{ex.netClassic}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{ex.sensitivity}</p>
              </section>
            ))}
            <UL
              items={[
                <><strong className="text-foreground">Nu sunt promisiuni.</strong> Sunt aritmetică pe ipoteze declarate.</>,
                <>Randamentul depinde de valoarea apartamentului. De aceea afișăm randamentul net estimat 6,5–9,4%, plafonat la „până la 9,4%”, cu nota explicativă lângă rezultat.</>,
                <>Diferența față de chiria clasică plătește munca și riscul. Dacă diferența e mică pe cazul tău, chiria clasică plus liniștea pot valora mai mult.</>,
                <>Sezonul contează. Bugetul se face pe medie, rezerva de lichiditate pentru luna slabă.</>,
              ]}
            />
            <P>
              <Link to="/calculator-randament" className="font-medium text-primary underline">
                Calculează-ți apartamentul
              </Link>{" "}
              — 2 minute, raport PDF descărcabil, cu ipotezele afișate.
            </P>
            <h3 className="mt-8 font-serif text-xl font-semibold text-foreground">
              Costurile ascunse, spuse frontal
            </h3>
            <UL
              items={[
                "Utilitățile cresc față de chiria clasică; ipoteza noastră de lucru e 120 €/lună.",
                "Uzura: saltele, lenjerie, prosoape, electrocasnice mici, zugrăveală periodică.",
                "Golurile între sejururi: ocuparea de 70% înseamnă deja 30% nopți goale.",
                "Comisioanele canalelor diferă pe platformă; 15% e o ipoteză de calcul.",
                "TVA-ul pe comisionul de administrare se adaugă peste procentul pachetului.",
                "Taxa de ședere (taxa de promovare turistică) din Timișoara, 2%, e exclusiv a proprietarului.",
                "Fotografiile profesionale se împart 50/50, nu sunt „incluse”.",
                "Timpul tău, dacă faci singur: 20–40 de ore pe lună.",
              ]}
            />

            <h3 className="mt-10 font-serif text-xl font-semibold text-foreground">
              Cum arată o evaluare reală: 2 camere, zonă centrală/nord, primele 90 de zile
            </h3>
            <P>
              Fără cifre inventate înainte/după: așa evaluăm un apartament de 2 camere dintr-o zonă
              centrală sau de nord a Timișoarei, în formatul pe care îl primește proprietarul.
              Pornim de la ipotezele din Exemplul B — tarif mediu, ocupare prudentă, chirie clasică
              de comparație — și le înlocuim, pe rând, cu date reale: tariful obținut pe canale,
              nopțile vândute, recenziile primite, costurile efective.
            </P>
            <UL
              items={[
                "Zilele 1–14: pregătire și fotografii; verificăm dacă apartamentul arată în realitate ca în anunț.",
                "Zilele 15–30: primele rezervări; comparăm tariful realizat cu ipoteza și ajustăm prețul, nu promisiunea.",
                "Luna 2: ocuparea reală față de ipoteza prudentă; dacă e sub, căutăm cauza — preț, fotografii, dotări, zonă — în această ordine.",
                "Luna 3: bilanț complet față de chiria clasică; netul real, nu cel din exemplu, decide continuarea.",
                "Ziua 90: decizia liberă a proprietarului, pe cifrele lui, cu ieșire gratuită și preaviz de 30 de zile.",
              ]}
            />
            <P>
              Dacă bilanțul nu bate chiria clasică plus munca, recomandarea noastră poate fi
              întoarcerea la chirie clasică. Un studiu de caz cinstit include și această variantă.
            </P>

            <H2>3. O lună concretă de regim hotelier</H2>
            <P>
              <strong className="text-foreground">Înainte de sosire:</strong> confirmarea rezervării, mesaje de
              check-in, verificarea plății, pregătirea apartamentului, prețuri ajustate pe sezon și evenimente.{" "}
              <strong className="text-foreground">În timpul sejurului:</strong> răspuns sub 1 oră între
              08:00–22:00, urgențe oricând. <strong className="text-foreground">După plecare:</strong>{" "}
              verificare, curățenie și lenjerie, raportarea pagubelor, răspuns la recenzie, calendare
              sincronizate pe toate canalele.
            </P>
            <P>
              Noi facem acest lucru pentru cazările administrate direct în Timișoara, cu selecție și atenție la fiecare, cu{" "}
              {guestRatingLabel("ro")}/10 din {HOST_TRUST.bookingReviews} de recenzii pe Booking.com și statut
              Superhost pe Airbnb. Singur se poate. Dar orele sunt reale: 20–40 pe lună, inclusiv în weekenduri
              și sărbători.
            </P>
            <h3 className="mt-8 font-serif text-xl font-semibold text-foreground">Riscurile, fără machiaj</h3>
            <UL
              items={[
                "Ocuparea nu e garantată; de aceea lucrăm cu ocupare prudentă în calcul.",
                "Recenziile sunt publice; nota se construiește lent și se pierde repede.",
                "Pagubele există, rar; verificarea după fiecare plecare reduce riscul, nu îl elimină.",
                "Regulile se schimbă; domeniul se formalizează, iar munca „la negru” acumulează risc.",
                "Vecinii contează; un apartament care deranjează blocul își pierde viitorul.",
              ]}
            />

            <H2>Ce nu facem și cui nu i se potrivește</H2>
            <P>
              Selecția, nu volumul, ține nota sus. Preluăm apartamente pe care le putem administra
              bine, nu orice apartament care ni se oferă. Concret, refuzăm sau amânăm când:
            </P>
            <UL
              items={[
                "Blocul nu e de acord: fără consensul vecinilor direct afectați și avizul asociației, nu construim o cazare pe un conflict.",
                "Apartamentul cere o renovare majoră înainte de prima rezervare; o spunem frontal și o planificăm înainte, nu o ascundem în fotografii.",
                "Proprietarul cere promisiuni de venit asigurat indiferent de ocupare; nu le facem, indiferent de comision.",
                "Se cere micro-management: aprobarea fiecărui mesaj, preț sau oaspete blochează exact munca pentru care ne plătești.",
                "Operațiunile ar trebui să rămână nedeclarate; lucrăm doar cu clasificare și fiscalitate în regulă.",
              ]}
            />
            <P>
              Și uneori recomandăm altceva decât administrarea noastră: chirie clasică, dacă
              diferența de net nu plătește munca și riscul, sau vânzarea, dacă apartamentul nu se
              potrivește niciuneia dintre variante. O recomandare bună nu e întotdeauna o vânzare
              pentru noi.
            </P>

            <H2>4. Regulile jocului în 2026, fără simplificări</H2>
            <P>
              <strong className="text-foreground">Clasificarea.</strong> Ordinul 948/2026 a modificat normele
              pentru apartamentele în regim hotelier: condiții, documente, acordul vecinilor direct afectați și
              avizul asociației.{" "}
              <Link to="/blog/ordinul-948-2026-apartamente-regim-hotelier" className="text-primary underline">
                Detaliile verificate
              </Link>
              .
            </P>
            <P>
              <strong className="text-foreground">Fiscalitatea pentru 1–7 camere:</strong> cheltuieli forfetare
              30%, impozit 10% pe venitul net, CASS pe praguri, Declarația unică.{" "}
              <Link to="/blog/sanctiuni-fiscalitate-anaf-regim-hotelier" className="text-primary underline">
                Sancțiuni și fiscalitate ANAF
              </Link>
              .
            </P>
            <P>
              <strong className="text-foreground">Peste 7 camere:</strong> forma de organizare contează mai mult
              decât tariful.{" "}
              <Link to="/calculator-pfa-srl" className="text-primary underline">
                Calculator PFA versus SRL
              </Link>{" "}
              și{" "}
              <Link to="/blog/forma-organizare-peste-7-camere-regim-hotelier" className="text-primary underline">
                articolul complet
              </Link>
              .
            </P>
            <P>
              <strong className="text-foreground">Taxa de ședere</strong> (taxa de promovare turistică) din
              Timișoara, 2%, e exclusiv a proprietarului: RealTrust nu o colectează și nu o virează în locul
              tău. Dacă un sfat fiscal nu poate fi arătat într-o sursă oficială, nu îl punem în ghid.
            </P>

            <H2>5. Dacă ne lași pe noi: comisionul și ieșirea, publicate</H2>
            <div className="mt-6 overflow-x-auto rounded-2xl border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-card text-left">
                    <th className="p-3">Pachet</th>
                    <th className="p-3">Comision</th>
                    <th className="p-3">Potrivit dacă</th>
                  </tr>
                </thead>
                <tbody>
                  {PACKAGES.map(([name, fee, fit]) => (
                    <tr key={name} className="border-b border-border/60">
                      <td className="p-3 font-semibold text-foreground">{name}</td>
                      <td className="whitespace-nowrap p-3">{fee}</td>
                      <td className="p-3 text-muted-foreground">{fit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <UL
              items={[
                "Comisionul se aplică doar pe încasările nete din cazare, după comisioanele platformelor. Nu pe taxa de ședere, nu pe curățenia plătită de oaspete. Utilitățile nu reduc baza de calcul.",
                "La Starter, curățenia și lenjeria rămân la tine; la celelalte pachete sunt organizate de noi, conform contractului. * Curățenie: dublu pentru zilele declarate sărbători legale de către Guvern.",
              ]}
            />
            <h3 className="mt-8 font-serif text-xl font-semibold text-foreground">Durata și ieșirea</h3>
            <UL
              items={[
                "Contract pe 12 luni, cu primele 90 de zile perioadă inițială de lansare.",
                "Dacă pleci în primele 90 de zile fără vina noastră, recuperăm costurile de lansare: 250 € + TVA. E recuperare de costuri, nu penalitate — singura sumă de ieșire din contract.",
                "După 90 de zile, ieși gratuit, cu preaviz de 30 de zile. Fără perioadă „fermă”, fără preavize duble.",
                "Reînnoire automată pe câte 12 luni, cu același preaviz unic de 30 de zile.",
              ]}
            />
            <h3 className="mt-8 font-serif text-xl font-semibold text-foreground">
              Fotografii profesionale, împărțite cinstit
            </h3>
            <P>
              50/50 la toate pachetele, niciodată „incluse”: studio 150 €, 2 camere 200 €, 3+ camere 300 € + TVA. Partea ta intră în primul decont lunar, pe bază de document justificativ.
            </P>
            <h3 className="mt-8 font-serif text-xl font-semibold text-foreground">
              Ce primești lunar ca proprietar
            </h3>
            {/* Formulare prudentă: conținutul exact al decontului/raportului e de confirmat de Adrian înainte de publicare. */}
            <UL
              items={[
                "Un decont lunar cu rezervările, încasările pe canale, comisioanele platformelor și comisionul nostru, astfel încât fiecare linie să poată fi verificată — conținutul exact se confirmă în contract, înainte de semnare.",
                "O raportare a ocupării și tarifului realizat, comparată cu ipotezele din calculul inițial.",
                "Semnalarea problemelor înainte să coste: uzură, dotări lipsă, recenzii care repetă aceeași observație.",
              ]}
            />
            <P>Dacă un administrator nu îți poate arăta un model de decont înainte de semnare, nu semna.</P>

            <section className="mt-16 border-2 border-primary bg-card p-6 md:p-8">
              <H2>6. Plasa de siguranță: dacă regimul hotelier nu dă randamentul așteptat</H2>
              <P>
                <strong className="text-foreground">
                  Nu este o problemă și nu rămâi blocat.
                </strong>{" "}
                Dacă bilanțul primelor 90 de zile arată că regimul hotelier nu bate chiria clasică
                plus munca, ne ocupăm tot noi de apartament și îl administrăm în regim de
                închiriere clasică, normală. Aceeași echipă, același apartament, alt regim —
                decizia se ia pe cifrele reale ale apartamentului tău, nu pe promisiuni.
              </P>
              <UL
                items={[
                  "Trecerea se face ordonat, după bilanțul de la ziua 90, fără să cauți alt administrator și fără să reiei totul de la zero.",
                  "Găsirea chiriașului se plătește separat: 50–100% din prima chirie, plătit doar după semnarea cu chiriașul.",
                  "Comision administrare închiriere normală: 10% + TVA/lună. În cei 10% intră verificarea efectuării plăților chiriei, a utilităților și a cheltuielilor de asociație, relația cu chiriașul, coordonarea mentenanței, raportul reparațiilor necesare și raportarea financiară lunară transparentă.",
                  "Durata administrării clasice este de minimum 1 an. Ieșirea este posibilă la vânzarea imobilului, cu preluarea contractului de închiriere și a administrării de către noul proprietar.",
                  "Rămâne și varianta ieșirii gratuite după perioada de lansare, cu preaviz de 30 de zile, dacă preferi să administrezi singur sau prin altcineva.",
                  "Nu garantăm nici chiriaș, nici nivelul chiriei: îți arătăm piața, prezentăm apartamentul și administrăm închirierea în condițiile agreate în contract.",
                ]}
              />
              <P>
                Practic, testul regimului hotelier are o ieșire în ambele direcții: continui dacă
                cifrele bat, treci la închiriere clasică administrată de noi dacă nu bat sau ieși
                gratuit după lansare.
              </P>
            </section>

            <H2>7. Checklist de lansare și primele 90 de zile</H2>
            <UL
              items={[
                "Vizită și evaluare frontală: preluăm sau nu, la ce tarif de pornire, ce trebuie îmbunătățit.",
                "Dotări minime verificate: saltea și perne bune, lenjerie și prosoape în dublu rând, bucătărie funcțională, consumabile.",
                "Curățenie de start și reparații mici închise.",
                "Fotografii profesionale 50/50, după pregătirea apartamentului.",
                "Listări pe canale, calendare sincronizate, reguli ale casei clare.",
                "Preț de lansare și strategie pe sezon/evenimente, cu prag minim agreat.",
                "Check-in gândit pentru sosiri târzii.",
                "Documente: contract semnat, clasificare și fiscalitate în regulă, taxa de ședere înțeleasă.",
              ]}
            />
            <div className="mt-6 overflow-x-auto rounded-2xl border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-card text-left">
                    <th className="p-3">Perioadă</th>
                    <th className="p-3">Ce se întâmplă</th>
                    <th className="p-3">Ce verifici tu</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["Zilele 1–14", "Pregătire, fotografii, listări, preț de lansare", "Apartamentul arată ca în fotografii?"],
                    ["Zilele 15–30", "Primele rezervări și recenzii; ajustări de preț", "Primele recenzii confirmă așteptările?"],
                    ["Luna 2", "Tarif calibrat pe cerere reală; canale suplimentare", "Ocuparea se apropie de ipoteză?"],
                    ["Luna 3", "Primul bilanț complet față de calculul inițial", "Netul real bate chiria clasică plus munca?"],
                    ["Ziua 90", "Decizia liberă: continui sau ieși gratuit cu 30 de zile preaviz", "Cifrele, nu promisiunile, decid"],
                  ].map(([a, b, c]) => (
                    <tr key={a} className="border-b border-border/60">
                      <td className="whitespace-nowrap p-3 font-semibold text-foreground">{a}</td>
                      <td className="p-3 text-muted-foreground">{b}</td>
                      <td className="p-3 text-muted-foreground">{c}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <H2>8. Întrebări de pus oricărui administrator (inclusiv nouă)</H2>
            <ol className="mt-4 list-decimal space-y-2 pl-5 leading-relaxed text-muted-foreground">
              {ADMIN_QUESTIONS.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ol>
            <P>
              La noi, răspunsurile sunt în acest ghid și în contract. Dacă vreun răspuns diferă între ghid, site
              și contract, semnalează-ne: corectăm public.
            </P>
            {FAQ.map(([q, a]) => (
              <div key={q} className="mt-6">
                <h3 className="font-serif text-lg font-semibold text-foreground">{q}</h3>
                <p className="mt-1 leading-relaxed text-muted-foreground">{a}</p>
              </div>
            ))}

            <H2>9. Decizia, în patru pași</H2>
            <ol className="mt-4 list-decimal space-y-3 pl-5 leading-relaxed text-muted-foreground">
              <li>
                <strong className="text-foreground">Calculează.</strong>{" "}
                <Link to="/calculator-randament" className="text-primary underline">
                  Calculatorul de randament
                </Link>{" "}
                — zona, camerele, suprafața ta; raport PDF cu ipotezele afișate.
              </li>
              <li>
                <strong className="text-foreground">Second Opinion — audit de 15 minute, în limita disponibilității.</strong> Trimite-ne
                rezultatul calculatorului și zona apartamentului: îl verificăm împreună, cu Andrei pe
                WhatsApp sau direct cu Adrian Costi, și îți spunem frontal dacă ipotezele țin pentru
                cazul tău — inclusiv dacă răspunsul este chirie clasică sau vânzare. Fără presiune și
                fără obligație de continuare.
              </li>
              <li>
                <strong className="text-foreground">Vizitează.</strong> Dacă cifrele bat, venim la apartament și
                îți spunem frontal dacă îl preluăm și la ce tarif de pornire.
              </li>
              <li>
                <strong className="text-foreground">Decide pe cifre.</strong> După primele 90 de zile, continui, treci la închiriere clasică administrată tot de noi sau ieși gratuit cu preaviz de 30 de zile — pe bilanțul real, nu pe promisiuni.
              </li>
            </ol>
            <P>
              25+ ani de activitate în Timișoara. Cazări administrate direct, cu selecție și atenție la fiecare.{" "}
              {guestRatingLabel("ro")}/10 din {HOST_TRUST.bookingReviews} de recenzii pe Booking.com. Cifrele
              din ghid sunt cele publicate pe realtrust.ro și se actualizează odată cu site-ul.
            </P>
          </article>

          <section className="mt-16 border-t-2 border-primary bg-card p-6 md:p-8">
            <h2 className="font-serif text-xl font-semibold text-foreground">Descarcă ghidul în PDF</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Ghidul rămâne citibil integral pe această pagină, fără formular. Dacă vrei PDF-ul, lasă numele,
              telefonul și zona — te sunăm doar dacă ne ceri tu acest lucru în conversație.
            </p>
            <form onSubmit={onSubmit} className="mt-4 grid gap-3 sm:grid-cols-3">
              <input
                required
                placeholder="Nume"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Telefon (WhatsApp)"
                inputMode="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
              <input
                placeholder="Zona apartamentului"
                value={form.zone}
                onChange={(e) => setForm({ ...form, zone: e.target.value })}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={state === "sending"}
                className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-60 sm:col-span-3"
              >
                {state === "sending" ? "Se trimite…" : "Trimite și descarcă PDF-ul"}
              </button>
            </form>
            {state === "done" && (
              <p className="mt-3 text-sm text-muted-foreground">Mulțumim — PDF-ul s-a descărcat.</p>
            )}
            {state === "error" && (
              <p className="mt-3 text-sm text-destructive">
                Nu am putut salva cererea. Verifică telefonul sau scrie-ne direct pe WhatsApp.
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                to="/calculator-randament"
                className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
              >
                Calculează-ți apartamentul
              </Link>
              <a
                href="https://wa.me/40799069256?text=Bun%C4%83%20ziua!%20Am%20citit%20ghidul%20de%20decizie%20RealTrust%20%C8%99i%20am%20o%20%C3%AEntrebare%20despre%20apartamentul%20meu."
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-foreground"
              >
                Vorbește cu noi pe WhatsApp
              </a>
            </div>
          </section>
        </div>
      </main>
      <Suspense fallback={null}>
        <Footer />
      </Suspense>
    </div>
  );
}
