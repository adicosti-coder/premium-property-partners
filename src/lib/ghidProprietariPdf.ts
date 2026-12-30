import { jsPDF } from "jspdf";
import { ensureInvestorGuideFonts } from "@/utils/pdf/ensureInvestorGuideFonts";

/**
 * PDF-ul premium de 10–12 pagini, aerisit, al ghidului de decizie, generat din aceleași date
 * ca pagina /ghid-proprietari-timisoara (cifre, exemple, pachete, întrebări,
 * FAQ primite ca parametri din pagină) — cifrele nu pot diverge între pagină
 * și PDF. Anexa-fișă e pagină separată, tipăribilă independent.
 * Doar ipoteza de lucru declarată (70%, cu sensibilitate 60/75% în exemple),
 * fără claim-uri neaprobate.
 */

export interface GhidPdfExample {
  title: string;
  adr: number;
  classicRent: number;
  rows: Array<[string, string]>;
  netHotel: string;
  netClassic: string;
  sensitivity: string;
}

export interface GhidPdfData {
  figures: Array<[string, string]>;
  examples: GhidPdfExample[];
  packages: Array<[string, string, string]>;
  adminQuestions: string[];
  faq: Array<[string, string]>;
  bookingReviews: number;
  ratingLabel: string;
  heroImageUrl?: string;
  chapterImageUrls?: string[];
}

const M = 18; // margine mm, spațiu alb generos
const W = 210 - M * 2; // lățime utilă
const BOTTOM = 276;

const loadHeroJpeg = async (url: string): Promise<string | null> => {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("hero"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 400;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const scale = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    return canvas.toDataURL("image/jpeg", 0.82);
  } catch {
    return null;
  }
};

export const buildGhidProprietariPdf = async (data: GhidPdfData): Promise<jsPDF> => {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  await ensureInvestorGuideFonts(doc);
  let y = M;

  const ensure = (space: number) => {
    if (y + space > BOTTOM) {
      doc.addPage();
      y = M;
    }
  };
  const para = (text: string, size = 10.5, gap = 3.6, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(text, W) as string[];
    for (const line of lines) {
      ensure(5.4);
      doc.text(line, M, y);
      y += 5.3;
    }
    y += gap;
  };
  const heading = (text: string) => {
    ensure(12);
    y += 3;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    const lines = doc.splitTextToSize(text, W) as string[];
    for (const line of lines) {
      ensure(6);
      doc.text(line, M, y);
      y += 7;
    }
    doc.setDrawColor(166, 124, 32);
    doc.setLineWidth(0.5);
    doc.line(M, y - 1, M + 18, y - 1);
    y += 4;
  };
  const chapterImages: Array<string | null> = [];
  for (const url of data.chapterImageUrls ?? []) chapterImages.push(await loadHeroJpeg(url));
  let chapterIdx = 0;
  const chapter = (text: string, withPhoto = false) => {
    doc.addPage();
    y = M;
    const img = withPhoto ? chapterImages[chapterIdx++] : null;
    if (img) { doc.addImage(img, "JPEG", M, y, W, 54); y += 62; }
    heading(text);
  };
  const bullets = (items: string[]) => {
    for (const item of items) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.5);
      const lines = doc.splitTextToSize(item, W - 6) as string[];
      lines.forEach((line, i) => {
        ensure(5.4);
        doc.text(i === 0 ? `•  ${line}` : line, M + (i === 0 ? 0 : 5), y);
        y += 5.3;
      });
      y += 1.8;
    }
    y += 1.4;
  };
  const numbered = (items: string[]) => {
    items.forEach((item, idx) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.5);
      const lines = doc.splitTextToSize(item, W - 9) as string[];
      lines.forEach((line, i) => {
        ensure(5.4);
        doc.text(i === 0 ? `${idx + 1}.  ${line}` : line, M + (i === 0 ? 0 : 7), y);
        y += 5.3;
      });
      y += 1.8;
    });
    y += 1.4;
  };
  // Tabel cu coloane separate (spațiu între ele, text împachetat în celulă).
  const table = (header: string[], rows: string[][], widths: number[]) => {
    const drawRow = (cells: string[], bold: boolean) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(9.5);
      const wrapped = cells.map((c, i) => doc.splitTextToSize(c, widths[i] - 4) as string[]);
      const height = Math.max(...wrapped.map((l) => l.length)) * 5 + 4.5;
      ensure(height);
      if (bold) { doc.setFillColor(247, 243, 234); doc.rect(M, y, W, height, "F"); }
      let x = M;
      wrapped.forEach((lines, i) => {
        lines.forEach((line, j) => doc.text(line, x + 2, y + 5.5 + j * 5));
        x += widths[i];
      });
      y += height;
      doc.setDrawColor(222, 214, 196);
      doc.line(M, y, M + W, y);
    };
    drawRow(header, true);
    rows.forEach((r) => drawRow(r, false));
    y += 5;
  };
  const linkLine = (label: string, url: string) => {
    ensure(6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(20, 80, 160);
    doc.textWithLink(label, M, y, { url });
    doc.setTextColor(0);
    y += 6;
  };

  // ── Pagina 1: copertă + indicatori cu sursă ──────────────────────────────
  if (data.heroImageUrl) {
    const hero = await loadHeroJpeg(data.heroImageUrl);
    if (hero) {
      doc.addImage(hero, "JPEG", M, y, W, 76);
      y += 84;
    }
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(26);
  (doc.splitTextToSize("Apartamentul tău în Timișoara: chirie clasică sau regim hotelier?", W) as string[]).forEach(
    (line) => {
      doc.text(line, M, y);
      y += 9.5;
    },
  );
  doc.setDrawColor(166, 124, 32); doc.setLineWidth(0.7); doc.line(M, y - 2, M + 26, y - 2); y += 3;
  para("Ghidul de decizie RealTrust & ApArt Hotel — cifrele înaintea promisiunilor", 11, 1);
  para("Adrian Costi, fondator · Ediția 1 · Actualizat decembrie 2026", 9, 3);
  para(
    "Nu-ți promit venit pasiv. Îți arăt calculul, munca, costurile ascunse și contractul — inclusiv părțile care nu ne avantajează. Apoi decizi singur: chirie clasică, regim hotelier făcut de tine sau administrat de noi.",
    10,
    3,
  );
  heading("Cifrele din acest ghid, cu sursa lor");
  table(
    ["Indicator", "Ce înseamnă, cu sursa"],
    data.figures.map(([big, label]) => [big, label]),
    [42, W - 42],
  );
  para(
    "Fiecare cifră e aceeași pe site, în contracte și în răspunsurile asistentului nostru Andrei. Dacă o cifră se schimbă, se schimbă peste tot în aceeași zi.",
  );

  chapter("1. Testul de 5 minute: merită măcar calculul?", true);
  para(
    "Regimul hotelier nu e „chirie mai mare”, e o mică unitate de cazare, cu oaspeți, recenzii și curățenie între sejururi. Despre apartament: e într-o zonă căutată de oaspeți (Centru, Complexul Studențesc, Circumvalațiunii, zona Iulius Town, complex nou cu parcare și lift)? Arată bine în fotografii fără renovare mare? Poate primi oaspeți fără să deranjeze vecinii? Despre tine: poți bloca nopți din timp, în limitele agreate în contract? Ai 20–40 de ore pe lună pentru operare sau preferi să cumperi orele astea printr-un comision? Reziști la o lună slabă? Dacă vrei venit lunar identic, ca un salariu, chiria clasică e construită pentru tine. „Nu” la două sau mai multe întrebări despre apartament înseamnă, de regulă, chirie clasică.",
  );

  chapter("2. Banii pe hârtie: trei exemple calculate complet", true);
  para(
    "Definiția netului, aceeași peste tot. Regim hotelier: încasări din cazare, minus comisioanele canalelor (ipoteză 15%), minus utilități (ipoteză 120 €/lună), minus administrarea Standard 20% pe încasările nete din cazare, minus impozit ilustrativ 7%; înainte de TVA-ul pe comision; fără curățenia plătită de oaspete, taxa de ședere și reparații. Chirie clasică: chiria minus 5% costuri/goluri, minus impozit ilustrativ 8%. Tarife medii centrale (ADR): studio 55 €, 2 camere 69 €, 3 camere 89 €; ocupare prudentă de lucru 70%. Chiriile din exemple sunt ipoteze — înlocuiește-le cu chiria ta reală.",
  );
  for (const ex of data.examples) {
    ensure(30);
    para(`${ex.title} — tarif mediu ${ex.adr} €/noapte, ocupare 70%, chirie clasică ipotetică ${ex.classicRent} €/lună`, 10, 1.4, true);
    table(
      ["Linie de calcul (€/lună)", "Sumă"],
      [
        ...ex.rows.map(([label, value]) => [label, `${value} €`]),
        ["Net regim hotelier", `${ex.netHotel} €`],
        ["Net chirie clasică", `${ex.netClassic} €`],
      ],
      [W - 34, 34],
    );
    para(ex.sensitivity, 9);
  }
  para(
    "Nu sunt promisiuni, e aritmetică pe ipoteze declarate. Randamentul depinde de valoarea apartamentului; de aceea afișăm randamentul net estimat 6,5–9,4%, plafonat la „până la 9,4%”, cu definiția netului lângă rezultat. Diferența față de chiria clasică plătește munca și riscul; dacă e mică pe cazul tău, chiria clasică plus liniștea pot valora mai mult.",
  );
  linkLine("Calculează-ți apartamentul: realtrust.ro/calculator-randament", "https://realtrust.ro/calculator-randament");

  heading("Costurile ascunse, spuse frontal");
  bullets([
    "Utilitățile cresc față de chiria clasică; ipoteza de lucru e 120 €/lună.",
    "Uzura: saltele, lenjerie, prosoape, electrocasnice mici, zugrăveală periodică.",
    "Golurile între sejururi: ocuparea de 70% înseamnă deja 30% nopți goale.",
    "Comisioanele canalelor diferă pe platformă; 15% e ipoteză de calcul.",
    "TVA-ul pe comisionul de administrare se adaugă peste procentul pachetului.",
    "Taxa de ședere (taxa de promovare turistică) din Timișoara, 2%, e exclusiv a proprietarului.",
    "Fotografiile profesionale se împart 50/50, nu sunt „incluse”.",
    "Timpul tău, dacă faci singur: 20–40 de ore pe lună, inclusiv weekenduri și sărbători.",
  ]);

  heading("Cum arată o evaluare reală: 2 camere, zonă centrală/nord, primele 90 de zile");
  para(
    "Fără cifre inventate înainte/după: pornim de la ipotezele Exemplului B și le înlocuim pe rând cu date reale — tarif obținut, nopți vândute, recenzii, costuri efective. Zilele 1–14 pregătire și fotografii; 15–30 primele rezervări, ajustăm prețul, nu promisiunea; luna 2 ocuparea reală față de ipoteză, cu cauza căutată în ordinea preț, fotografii, dotări, zonă; luna 3 bilanț complet față de chiria clasică; ziua 90 decizia liberă a proprietarului, pe cifrele lui. Dacă bilanțul nu bate chiria clasică plus munca, recomandarea poate fi întoarcerea la chirie clasică.",
  );

  chapter("3. O lună concretă de regim hotelier", true);
  para(
    `Înainte de sosire: confirmare, mesaje de check-in, verificarea plății, pregătirea apartamentului, prețuri pe sezon și evenimente. În timpul sejurului: răspuns sub 1 oră între 08:00–22:00, urgențe 24/7. După plecare: verificare, curățenie și lenjerie, raportarea pagubelor, răspuns la recenzie, calendare sincronizate. Noi facem acest lucru pentru cazările administrate direct în Timișoara, cu selecție și atenție la fiecare, cu ${data.ratingLabel}/10 din ${data.bookingReviews} de recenzii pe Booking.com și statut Superhost pe Airbnb.`,
  );
  bullets([
    "Riscuri fără machiaj: ocuparea nu e garantată — de aceea calculul folosește ocupare prudentă.",
    "Recenziile sunt publice; nota se construiește lent și se pierde repede.",
    "Pagubele există, rar; verificarea după fiecare plecare reduce riscul, nu îl elimină.",
    "Regulile se schimbă; munca nedeclarată acumulează risc. Vecinii contează.",
  ]);

  heading("Ce nu facem și cui nu i se potrivește");
  para("Selecția, nu volumul, ține nota sus. Refuzăm sau amânăm când:");
  bullets([
    "Blocul nu e de acord: fără consensul vecinilor direct afectați și avizul asociației, nu construim o cazare pe un conflict.",
    "Apartamentul cere o renovare majoră înainte de prima rezervare; o spunem frontal și o planificăm înainte.",
    "Proprietarul cere promisiuni de venit asigurat indiferent de ocupare; nu le facem.",
    "Se cere micro-management: aprobarea fiecărui mesaj, preț sau oaspete blochează munca plătită.",
    "Operațiunile ar trebui să rămână nedeclarate; lucrăm doar cu clasificare și fiscalitate în regulă.",
  ]);
  para(
    "Uneori recomandăm altceva decât administrarea noastră: chirie clasică sau vânzare. O recomandare bună nu e întotdeauna o vânzare pentru noi.",
  );

  heading("4. Regulile jocului în 2026, fără simplificări");
  para(
    "Clasificarea: Ordinul 948/2026 a modificat normele pentru apartamentele în regim hotelier — condiții, documente, acordul vecinilor direct afectați, avizul asociației. Fiscalitatea pentru 1–7 camere: cheltuieli forfetare 30%, impozit 10% pe venitul net, CASS pe praguri, Declarația unică. Peste 7 camere, forma de organizare contează mai mult decât tariful. Taxa de ședere din Timișoara, 2%, e exclusiv a proprietarului: RealTrust nu o colectează și nu o virează în locul tău.",
  );
  linkLine("Ordinul 948/2026: realtrust.ro/blog/ordinul-948-2026-apartamente-regim-hotelier", "https://realtrust.ro/blog/ordinul-948-2026-apartamente-regim-hotelier");
  linkLine("Sancțiuni și fiscalitate ANAF: realtrust.ro/blog/sanctiuni-fiscalitate-anaf-regim-hotelier", "https://realtrust.ro/blog/sanctiuni-fiscalitate-anaf-regim-hotelier");
  linkLine("Calculator PFA versus SRL: realtrust.ro/calculator-pfa-srl", "https://realtrust.ro/calculator-pfa-srl");

  heading("5. Dacă ne lași pe noi: comisionul și ieșirea, publicate");
  table(
    ["Pachet", "Comision", "Potrivit dacă"],
    data.packages.map(([name, fee, fit]) => [name, fee, fit]),
    [34, 34, W - 68],
  );
  bullets([
    "Comisionul se aplică doar pe încasările nete din cazare, după comisioanele platformelor. Nu pe taxa de ședere, nu pe curățenia plătită de oaspete. Utilitățile nu reduc baza.",
    "La Starter, curățenia și lenjeria rămân la proprietar; la celelalte pachete sunt organizate de noi, conform contractului. * Curățenie: dublu pentru zilele declarate sărbători legale de către Guvern.",
    "Contract pe 12 luni, primele 90 de zile perioadă inițială de lansare. Ieșire în primele 90 de zile fără vina noastră: recuperare costuri de lansare 250 € + TVA, nu penalitate — singura sumă de ieșire.",
    "După 90 de zile, ieși gratuit, cu preaviz unic de 30 de zile. Reînnoire automată pe câte 12 luni, același preaviz.",
    "Fotografii profesionale 50/50 la toate pachetele, niciodată „incluse”: studio 150 €, 2 camere 200 €, 3+ camere 300 € + TVA; partea ta în primul decont, pe document justificativ.",
    "Lunar primești un decont cu rezervările, încasările pe canale și comisioanele, plus raportare ocupare/tarif față de ipoteze și semnalarea problemelor — conținutul exact se confirmă în contract, înainte de semnare. Dacă un administrator nu îți poate arăta un model de decont înainte de semnare, nu semna.",
  ]);

  heading("6. Plasa de siguranță: dacă regimul hotelier nu dă randamentul așteptat");
  para(
    "Nu este o problemă și nu rămâi blocat. Dacă bilanțul primelor 90 de zile arată că regimul hotelier nu bate chiria clasică plus munca, ne ocupăm tot noi de apartament și îl administrăm în regim de închiriere clasică, normală. Aceeași echipă, același apartament, alt regim — decizia se ia pe cifrele reale ale apartamentului tău, nu pe promisiuni.",
  );
  bullets([
    "Trecerea se face ordonat, după bilanțul de la ziua 90, fără să cauți alt administrator și fără să reiei totul de la zero.",
    "Găsirea chiriașului se plătește separat: 50–100% din prima chirie, plătit doar după semnarea cu chiriașul.",
    "Comision administrare închiriere normală: 10% + TVA/lună. În cei 10% intră verificarea efectuării plăților chiriei, a utilităților și a cheltuielilor de asociație, relația cu chiriașul, coordonarea mentenanței, raportul reparațiilor necesare și raportarea financiară lunară transparentă.",
    "Durata administrării clasice este de minimum 1 an. Ieșirea este posibilă la vânzarea imobilului, cu preluarea contractului de închiriere și a administrării de către noul proprietar.",
    "Rămâne și varianta ieșirii gratuite după perioada de lansare, cu preaviz de 30 de zile.",
    "Nu garantăm nici chiriaș, nici nivelul chiriei: îți arătăm piața, prezentăm apartamentul și administrăm închirierea în condițiile agreate în contract.",
  ]);
  para(
    "Practic, testul regimului hotelier are o ieșire în ambele direcții: continui dacă cifrele bat, treci la închiriere clasică administrată de noi dacă nu bat sau ieși gratuit după lansare.",
  );

  chapter("7. Checklist de lansare și primele 90 de zile", true);
  bullets([
    "Vizită și evaluare frontală: preluăm sau nu, tarif de pornire, ce trebuie îmbunătățit.",
    "Dotări minime: saltea și perne bune, lenjerie și prosoape în dublu rând, bucătărie funcțională, consumabile.",
    "Curățenie de start și reparații mici închise; fotografii profesionale 50/50 după pregătire.",
    "Listări pe canale, calendare sincronizate, reguli ale casei clare, prag minim de preț agreat.",
    "Check-in gândit pentru sosiri târzii; documente: contract, clasificare, fiscalitate, taxa de ședere înțeleasă.",
  ]);
  table(
    ["Perioadă", "Ce se întâmplă", "Ce verifici tu"],
    [
      ["Zilele 1–14", "Pregătire, fotografii, listări, preț de lansare", "Apartamentul arată ca în fotografii?"],
      ["Zilele 15–30", "Primele rezervări și recenzii; ajustări de preț", "Primele recenzii confirmă așteptările?"],
      ["Luna 2", "Tarif calibrat pe cerere reală; canale suplimentare", "Ocuparea se apropie de ipoteză?"],
      ["Luna 3", "Primul bilanț complet față de calculul inițial", "Netul real bate chiria clasică plus munca?"],
      ["Ziua 90", "Decizia liberă: continui sau ieși gratuit, preaviz 30 de zile", "Cifrele, nu promisiunile, decid"],
    ],
    [30, 82, W - 112],
  );

  chapter("8. Întrebări de pus oricărui administrator (inclusiv nouă)");
  numbered(data.adminQuestions);
  para("La noi, răspunsurile sunt în acest ghid și în contract. Dacă vreun răspuns diferă între ghid, site și contract, semnalează-ne: corectăm public.");
  for (const [q, a] of data.faq) {
    para(q, 9.5, 0.6, true);
    para(a, 9.5, 2.4);
  }

  chapter("9. Decizia, în patru pași");
  numbered([
    "Calculează: calculatorul de randament, cu zona, camerele și suprafața ta; raport PDF cu ipotezele afișate.",
    "Second Opinion — audit de 15 minute, în limita disponibilității: trimite-ne rezultatul calculatorului și zona; îl verificăm împreună, cu Andrei pe WhatsApp sau direct cu Adrian Costi, și îți spunem frontal dacă ipotezele țin — inclusiv dacă răspunsul este chirie clasică sau vânzare. Fără presiune, fără obligație de continuare.",
    "Vizitează: dacă cifrele bat, venim la apartament și îți spunem frontal dacă îl preluăm și la ce tarif de pornire.",
    "Decide pe cifrele primelor 90 de zile: continui, treci la închiriere clasică administrată tot de noi sau ieși gratuit cu preaviz de 30 de zile.",
  ]);
  linkLine("Calculator randament: realtrust.ro/calculator-randament", "https://realtrust.ro/calculator-randament");
  linkLine("WhatsApp: scrie-ne despre apartamentul tău", "https://wa.me/40799069256?text=Buna%20ziua!%20Am%20citit%20ghidul%20de%20decizie%20RealTrust.");

  // ── Anexă-fișă: pagină separată, tipăribilă independent ──────────────────
  doc.addPage();
  y = M;
  heading("Anexă-fișă: cifrele pe o pagină");
  table(
    ["Indicator", "Ce înseamnă, cu sursa"],
    data.figures.map(([big, label]) => [big, label]),
    [42, W - 42],
  );
  table(
    ["Pachet", "Comision", "Potrivit dacă"],
    data.packages.map(([name, fee, fit]) => [name, fee, fit]),
    [34, 34, W - 68],
  );
  bullets([
    "Comision doar pe încasările nete din cazare, după platforme; nu pe taxa de ședere, nu pe curățenia oaspetelui; utilitățile nu reduc baza.",
    "Ieșire: 250 € + TVA în primele 90 de zile fără vina noastră (recuperare costuri de lansare); după 90 de zile gratuit, preaviz unic 30 de zile.",
    "Fotografii profesionale 50/50 la toate pachetele: 150 / 200 / 300 € + TVA, după camere.",
    "Taxa de ședere Timișoara 2%: exclusiv a proprietarului. TVA pe comision se adaugă peste procent.",
    "Exemple la ocupare prudentă 70%: net hotelier ≈ 629 / 817 / 1.087 € față de chirie clasică ≈ 306 / 437 / 612 € (studio / 2 camere / 3 camere), ipoteze declarate în ghid, nu promisiuni.",
    "Plasă de siguranță: dacă regimul hotelier nu dă randamentul așteptat, administrăm apartamentul în închiriere clasică, tot la noi. Găsirea chiriașului: 50–100% din prima chirie, separat. Administrare închiriere normală: 10% + TVA/lună, minimum 1 an; ieșire posibilă la vânzarea imobilului, cu preluarea contractului de închiriere și a administrării de către noul proprietar.",
    "Răspuns către oaspeți sub 1 oră 08:00–22:00, urgențe 24/7. Nopți blocate din timp, în limitele agreate în contract.",
  ]);
  para("Pașii următori: 1) Calculează pe realtrust.ro/calculator-randament; 2) Second Opinion — audit de 15 minute, în limita disponibilității; 3) Vizită și evaluare frontală; 4) Decizia pe cifrele primelor 90 de zile.");
  linkLine("Ghidul complet, mereu actualizat: realtrust.ro/ghid-proprietari-timisoara", "https://realtrust.ro/ghid-proprietari-timisoara");
  linkLine("Calculator randament: realtrust.ro/calculator-randament", "https://realtrust.ro/calculator-randament");
  para("RealTrust & ApArt Hotel Timișoara · info@realtrust.ro · Ediția 1, decembrie 2026. Cifrele sunt cele publicate pe realtrust.ro și se actualizează odată cu site-ul; versiunea vie e pagina ghidului.", 9);

  // Subsol în română, cu numerotare corectă, pe fiecare pagină.
  const total = doc.getNumberOfPages();
  for (let page = 1; page <= total; page++) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`RealTrust — Ghid de decizie pentru proprietari · Pagina ${page} din ${total}`, M, 290);
    doc.textWithLink("realtrust.ro/ghid-proprietari-timisoara", 210 - M, 290, {
      url: "https://realtrust.ro/ghid-proprietari-timisoara",
      align: "right",
    });
    doc.setTextColor(0);
  }
  return doc;
};
