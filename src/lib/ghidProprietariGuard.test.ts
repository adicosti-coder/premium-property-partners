import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Guard pentru pagina ghidului de decizie: cifrele aprobate rămân cele din
 * businessFacts, pachetele/ieșirea/foto sunt cele publicate, randamentul e
 * plafonat cu definiție, fără promisiune de venit pasiv.
 */
const page = readFileSync("src/pages/GhidProprietari.tsx", "utf8");
const app = readFileSync("src/App.tsx", "utf8");
const pdf = readFileSync("src/lib/ghidProprietariPdf.ts", "utf8");
const ownersPage = readFileSync("src/pages/ProprietariTimisoara.tsx", "utf8");

describe("ghid proprietari guard", () => {
  it("ruta e înregistrată", () => {
    expect(app).toContain('path="/ghid-proprietari-timisoara"');
  });

  it("cifrele vin din businessFacts, nu scrise de mână", () => {
    expect(page).toContain("HOST_TRUST.bookingReviews");
    expect(page).not.toMatch(/(587|594) de recenzii/);
  });

  it("fără numărul de cazări în ghid (decizia lui Adrian)", () => {
    expect(page).not.toContain("managedProperties");
    expect(pdf).not.toContain("managedProperties");
    expect(page).not.toMatch(/\b17\s+cazări/);
    expect(pdf).not.toMatch(/\b17\s+cazări/);
    expect(page).toContain("cazări administrate direct în Timișoara, cu atenție la fiecare");
  });

  it("pachetele și ieșirea sunt cele aprobate", () => {
    for (const fee of ["15% + TVA", "18% + TVA", "20% + TVA", "25% + TVA"]) {
      expect(page).toContain(fee);
    }
    expect(page).toContain("După 90 de zile, ieși gratuit, cu preaviz de 30 de zile");
    expect(page).toContain("250 € + TVA");
    expect(page).toContain("50/50 la toate pachetele");
  });

  it("randamentul e plafonat, cu definiția netului", () => {
    expect(page).toContain("6,5–9,4%");
    expect(page).toContain("până la 9,4%");
    expect(page).toContain("Definiția netului, aceeași peste tot");
    expect(page).not.toMatch(/11,0%|10,8%/);
  });

  it("fără promisiune de venit pasiv sau garantat", () => {
    expect(page).toContain("Nu-ți promit venit pasiv");
    expect(page).not.toMatch(/venit garantat|ocupare garantată|triplăm/i);
  });


  it("fotografii doar din cazări active, fără FullView/Denya/neidentificate", () => {
    // Proveniență în src/data/properties.ts: apt-03 = AVENUE of MARA,
    // ateneo-studio-01 = ATENEO Studio DeLuxe, sunset-studio-01 = Sunset Da-Ra,
    // helios.webp = HELIOS, modern-studio.webp = MODERN Studio.
    for (const allowed of [
      "@/assets/apt-03.webp",
      "ateneo-booking/ateneo-studio-01.webp.asset.json",
      "sunset-booking/sunset-studio-01.webp.asset.json",
      "@/assets/helios.webp",
      "@/assets/modern-studio.webp",
    ]) {
      expect(page).toContain(allowed);
    }
    // apt-02 = FullView (ieșit din portofoliu), apt-06 = GREEN FOREST/Denya
    // (inactiv), apt-04/apt-05 = proveniență neidentificată în catalog.
    for (const banned of ["apt-02", "apt-04", "apt-05", "apt-06", "fullview", "FullView"]) {
      expect(page).not.toContain(`@/assets/${banned}`);
    }
    expect(page).not.toMatch(/from "@\/assets\/apt-0[2456]\.webp"/);
  });

  it("fără placeholder de vocea lui Adrian în pagina publică", () => {
    expect(page).not.toContain("[Vocea lui Adrian:");
    expect(page).not.toContain("fraze personale de adăugat");
  });

  it("plasa de siguranță: administrare clasică cu tarifele existente", () => {
    for (const text of [page, pdf]) {
      expect(text).toContain("6. Plasa de siguranță: dacă regimul hotelier nu dă randamentul așteptat");
      expect(text).toContain("nu rămâi blocat");
      expect(text).toContain("administrăm în regim de");
      expect(text).toContain("închiriere clasică");
      expect(text).toContain("Găsirea chiriașului se plătește separat: 50–100% din prima chirie, plătit doar după semnarea cu chiriașul");
      expect(text).toContain("Comision administrare închiriere normală: 10% + TVA/lună");
      expect(text).toContain("Nu garantăm nici chiriaș, nici nivelul chiriei");
      expect(text).not.toContain("15–25% + TVA din chirie");
      expect(text).toContain("verificarea efectuării plăților chiriei, a utilităților și a cheltuielilor de asociație");
      expect(text).toContain("raportul reparațiilor necesare");
      expect(text).toContain("Durata administrării clasice este de minimum 1 an");
      expect(text).toContain("Ieșirea este posibilă la vânzarea imobilului, cu preluarea contractului de închiriere și a administrării de către noul proprietar");
    }
    // Surse: intermediere 50–100% publicată pe realtrust.ro/preturi și
    // /imobiliare (src/lib/brokerageFees.ts: rent 50–100%); comision
    // administrare închiriere normală 10% + TVA/lună, confirmat de Adrian
    // 2026-12-28 (politica Andrei încă spune 15–25% din chirie — aliniere
    // separată). Pe site,
    // „Comision administrare RealTrust: 15–25% + TVA din încasările nete
    // (ce virează efectiv Booking/Airbnb)” este regimul hotelier, nu clasic.
  });

  it("selecție, studiu de caz și Second Opinion sunt prezente", () => {
    expect(page).toContain("Ce nu facem și cui nu i se potrivește");
    expect(page).toContain("Selecția, nu volumul");
    expect(page).toContain("Fără cifre inventate înainte/după");
    expect(page).toContain("Second Opinion — audit de 15 minute");
  });
});


describe("ghid proprietari PDF compact (hibrid)", () => {
  it("generat din aceleași date ca pagina, anexă pe pagină separată", () => {
    expect(page).toContain("buildGhidProprietariPdf");
    expect(page).toContain("figures: FIGURES");
    expect(page).toContain("examples: EXAMPLES");
    expect(pdf).toContain("Anexă-fișă: cifrele pe o pagină");
    expect(pdf).toContain("doc.addPage();\n  y = M;\n  heading(\"Anexă-fișă");
  });

  it("ortografie: ș/ț cu virgulă, fără sedilă", () => {
    expect(page).not.toMatch(/[şţŞŢ]/);
    expect(pdf).not.toMatch(/[şţŞŢ]/);
  });

  it("subsol în română, linkuri clickabile, tabel indicatori pe prima pagină", () => {
    expect(pdf).toContain("Pagina ${page} din ${total}");
    expect(pdf).not.toContain("Page ");
    expect(pdf).toContain("textWithLink");
    expect(pdf).toContain("Cifrele din acest ghid, cu sursa lor");
  });

  it("fără claim ISHO, fără ocupare 65–75% ca fapt public", () => {
    expect(page).not.toContain("ISHO");
    expect(pdf).not.toContain("ISHO");
    expect(page).not.toMatch(/65–75%|65-75%/);
    expect(pdf).not.toMatch(/65–75%|65-75%/);
  });

  it("promisiuni prudente: blocare nopți, Second Opinion, decont", () => {
    expect(page).toContain("în limitele agreate în contract");
    expect(page).toContain("în limita disponibilității");
    expect(pdf).toContain("în limitele agreate în contract");
    expect(pdf).toContain("în limita disponibilității");
    expect(pdf).toContain("conținutul exact se confirmă în contract");
  });

  it("generează un PDF premium de 10–12 pagini, aerisit", async () => {
    const { buildGhidProprietariPdf } = await import("./ghidProprietariPdf");
    const doc = await buildGhidProprietariPdf({
      figures: [
        ["Selecție", "cazări administrate direct în Timișoara, cu atenție la fiecare"],
        ["9,7/10", "nota pe Booking.com, din 594 de recenzii (doar Booking.com)"],
        ["Superhost", "statut pe Airbnb"],
        ["10+", "canale de rezervare sincronizate"],
        ["25+ ani", "de activitate imobiliară în Timișoara"],
        ["6,5–9,4%", "randament net estimat, afișat „până la 9,4%”"],
      ],
      examples: [
        {
          title: "Exemplul A — Studio central",
          adr: 55,
          classicRent: 350,
          rows: [["Încasări cazare (55 € × ~21,3 nopți)", "1.171"]],
          netHotel: "≈ 629",
          netClassic: "≈ 306",
          sensitivity: "Prag de egalitate: ocupare de circa 40%.",
        },
      ],
      packages: [
        ["Starter", "15% + TVA", "vrei să păstrezi curățenia și lenjeria la tine"],
        ["Esențial", "18% + TVA", "vrei administrare de bază"],
        ["Standard", "20% + TVA", "vrei administrare completă"],
        ["Premium", "25% + TVA", "vrei nivelul maxim de serviciu"],
      ],
      adminQuestions: ["Pe ce bază exactă se aplică comisionul?"],
      faq: [["Garantați ocuparea sau venitul?", "Nu."]],
      bookingReviews: 594,
      ratingLabel: "9,7",
    });
    const pages = doc.getNumberOfPages();
    expect(pages).toBeGreaterThanOrEqual(10);
    expect(pages).toBeLessThanOrEqual(12);
  });

  it("oferta ghidului pe pagina proprietarilor, măsurabilă, fără număr de cazări", () => {
    expect(ownersPage).toContain("guide-offer-title");
    expect(ownersPage).toContain("/ghid-proprietari-timisoara?");
    expect(ownersPage).toContain('guideParams.set("utm_medium", "internal")');
    expect(ownersPage).toContain('guideParams.set("utm_content", "oferta-ghid-proprietari")');
    // Atribuirea reclamei Meta se păstrează: UTM-ul de sosire nu e suprascris.
    expect(ownersPage).toContain('if (!guideParams.has("utm_source"))');
    expect(ownersPage).not.toMatch(/\b17\s+cazări/);
    // Fotografia ofertei: doar cazare activă dovedită (apt-03 = AVENUE of MARA).
    expect(ownersPage).toContain('from "@/assets/apt-03.webp"');
    for (const banned of ["apt-02", "apt-04", "apt-05", "apt-06", "fullview", "FullView"]) {
      expect(ownersPage).not.toContain(`@/assets/${banned}`);
    }
  });
});
