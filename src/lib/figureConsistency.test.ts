import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Approved figures (Adrian, 15–16 dec 2026; portfolio figure restated to
 * 19 properties on 2 Jan 2027, the number shown by Booking.com, at
 * Adrian's decision — the public catalogue list itself still shows the
 * units currently offered): listing on 10+
 * channels (Standard/Premium), exactly 594 verified Booking.com reviews
 * across 19 managed properties, guest score
 * written 9,7/10 in Romanian copy and 9.7/10 in English copy, self-management
 * effort 20–40 hours/month, methodology figures verified December 2026.
 */
const CHANNEL_SOURCES = [
  "src/i18n/translations.ro.ts",
  "src/i18n/translations.en.ts",
  "src/components/WhyUs.tsx",
  "src/components/OwnerHowItWorks.tsx",
  "src/components/owners/OwnerCaseStudies.tsx",
  "src/components/owners/BeforeAfterTransformations.tsx",
  "public/i18n/en-phrases.json",
];

const REVIEW_SOURCES = [
  "src/components/Testimonials.tsx",
  "src/components/VerifiedReviewsBadges.tsx",
  "src/utils/exportCalculatorReportPdf.ts",
  "src/i18n/translations.ro.ts",
  "src/i18n/translations.en.ts",
  "supabase/functions/_shared/assistantCompanyFacts.ts",
];

const PORTFOLIO_SOURCES = [
  "src/lib/businessFacts.ts",
  "src/lib/managementPolicy.ts",
  "supabase/functions/_shared/managementPolicy.ts",
  "src/components/forms/FormTrustBadges.tsx",
  "src/data/ownersFaq.ts",
  "src/data/geoAnswers.ts",
  "src/pages/AboutUs.tsx",
  "src/pages/PentruProprietari.tsx",
  "src/pages/Index.tsx",
  "src/pages/AutorAdrianCosti.tsx",
  "src/pages/ZoneInvestitiiTimisoara.tsx",
  "src/components/home/HomeAuthorityBlocks.tsx",
  "scripts/generate-llms.ts",
  "public/llms.txt",
  "public/llms-full.txt",
  "src/data/neighborhoodProfiles.ts",
  "src/components/hub/GuestsTeaser.tsx",
  "src/pages/PentruOaspeti.tsx",
  "src/i18n/translations.ro.ts",
  "src/i18n/translations.en.ts",
  "public/i18n/en-phrases.json",
  "src/components/AIChatbot.tsx",
  "src/pages/CalculatorPfaSrl.tsx",
  "plugins/vite-prerender-seo.ts",
  "supabase/functions/_shared/assistantCompanyFacts.ts",
  "supabase/functions/_shared/promptSaveGuard.ts",
  "src/data/ownerDirectAnswers.ts",
];

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

describe("approved channel, review-count and score figures", () => {
  it.each(CHANNEL_SOURCES)("%s states no 12/15+/30+ channels or platforms", (file) => {
    expect(read(file)).not.toMatch(/\b(12|15|30)\+?\s?(canale|platforme|channels|platforms)\b/);
  });

  it.each(REVIEW_SOURCES)("%s shows the exact review count, never peste/over/+", (file) => {
    const text = read(file);
    expect(text).not.toMatch(/(Peste|Over|peste|over)\s(\$\{|500|566|587|594)/);
    expect(text).not.toMatch(/\b566\b/);
    expect(text).not.toMatch(/reviewCount\}\+/);
  });

  it.each(["src/components/Testimonials.tsx", "src/components/ExternalTrustSeals.tsx"])(
    "%s writes the guest score in the page language, never dot-form in Romanian",
    (file) => {
      const text = read(file);
      expect(text).toContain("guestRatingLabel(language)");
      expect(text).not.toContain("GUEST_SCORE_EN");
    },
  );

  it("central sources state 594 Booking reviews and 19 managed properties", () => {
    const businessFacts = read("src/lib/businessFacts.ts");
    expect(businessFacts).toContain("reviewCount: 594");
    expect(businessFacts).toContain("bookingReviews: 594");
    expect(businessFacts).toContain("managedProperties: 19");
    expect(read("supabase/functions/_shared/guestReputation.ts")).toContain("reviewCount: 594");
    expect(read("src/lib/managementPolicy.ts")).toContain("activeStaysFallback: 19");
    expect(read("supabase/functions/_shared/managementPolicy.ts")).toContain("activeStaysFallback: 19");
  });

  it.each(PORTFOLIO_SOURCES)("%s states no stale 17-property portfolio", (file) => {
    expect(read(file)).not.toMatch(/\b17\s+(proprietăți|apartamente|cazări|unități|properties|apartments|active)\b/);
    expect(read(file)).not.toMatch(/administr\w*[^\n]{0,40}\b17\b/);
  });

  it.each([
    "src/components/hub/GuestsTeaser.tsx",
    "src/pages/PentruOaspeti.tsx",
    "src/i18n/translations.ro.ts",
    "src/i18n/translations.en.ts",
    "public/llms.txt",
    "public/llms-full.txt",
    "public/sitemap-dynamic.xml",
  ])("%s no longer offers the exited NordOne / GREEN FOREST units", (file) => {
    const text = read(file);
    expect(text).not.toContain("nordone-apart-hotel-premium");
    expect(text).not.toContain("green-forest-apart-hotel");
    expect(text).not.toMatch(/ATENEO, GREEN FOREST|NordOne, ATENEO|NordOne, GREEN FOREST/);
  });

  it("Romanian guests meta writes the guest score with a comma", () => {
    const text = read("src/pages/Guests.tsx");
    expect(text).toContain("${GUEST_SCORE_RO}/10 Booking. Rezervă direct.");
  });

  it("homepage renders no hidden SEO keyword block", () => {
    const index = read("src/pages/Index.tsx");
    expect(index).not.toContain("SEOLocalEntitiesBlock");
    const stub = read("src/components/SEOLocalEntitiesBlock.tsx");
    expect(stub).not.toContain("sr-only");
    expect(stub).not.toContain("aria-hidden");
    expect(stub).not.toMatch(/1,5–2%|35–50/);
  });
});

describe("approved hours, review scope, verified date and Romanian decimals", () => {
  it.each(["src/components/DIYvsProfessional.tsx", "src/components/owners/OwnerCompetitorComparison.tsx"])(
    "%s states self-management effort as 20–40 hours, never 40-60",
    (file) => {
      const text = read(file);
      expect(text).not.toMatch(/40[-–]60\s?(ore|hours)/);
      expect(text).toMatch(/20–40\s?(ore|hours)/);
    },
  );

  it.each(["src/i18n/translations.ro.ts", "src/i18n/translations.en.ts", "src/components/Testimonials.tsx"])(
    "%s scopes the 594 reviews to Booking.com, never all platforms",
    (file) => {
      const text = read(file);
      expect(text).not.toMatch(/platformReviews(Label|Subtitle)[^\n]*(toate platformele|all platforms|Platforme|Platform Reviews)/);
      expect(text).not.toContain("pe toate platformele'");
    },
  );

  it.each([
    "src/pages/PentruProprietari.tsx",
    "src/pages/Investitii.tsx",
    "src/pages/ZoneInvestitiiTimisoara.tsx",
    "src/pages/GhidEvaluareApartament.tsx",
  ])("%s takes the methodology verified date from businessFacts, never September 2026", (file) => {
    const text = read(file);
    expect(text).not.toContain("5 septembrie 2026");
    expect(text).toContain("verifiedOn={figuresVerifiedOnLabel()}");
  });

  it("businessFacts keeps the verified month in step with the trust update", () => {
    const text = read("src/lib/businessFacts.ts");
    expect(text).toContain('FIGURES_VERIFIED_ON = { ro: "decembrie 2026", en: "December 2026" }');
    expect(text).toContain('updated: { ro: "actualizat decembrie 2026", en: "updated December 2026" }');
  });

  it("Romanian guide and cluster copy write 9,5+ with a comma", () => {
    expect(read("src/components/owners/OwnerGuideHub.tsx")).toContain("recenzii 9,5+");
    expect(read("src/components/owners/OwnerGuideHub.tsx")).not.toContain("recenzii 9.5+");
    expect(read("src/pages/NeighborhoodCluster.tsx")).toContain("sunt 9,5+.");
    expect(read("src/pages/NeighborhoodCluster.tsx")).not.toContain("sunt 9.5+.");
  });

  it("Romanian exchange-rate note writes 4,97 lei with a comma", () => {
    const text = read("src/components/OwnerHowItWorks.tsx");
    expect(text).not.toContain("≈ {RON_RATE} lei");
    expect(text).toContain('String(RON_RATE).replace(".", ",")');
  });
});

describe("approved contract and package wording on secondary surfaces", () => {
  it.each(["public/llms.txt", "public/llms-full.txt", "scripts/generate-llms.ts"])(
    "%s states launch terms, never trial period or penalty-free exit",
    (file) => {
      const text = read(file);
      expect(text).not.toContain("perioadă de probă de 90 de zile cu ieșire fără penalizări");
      expect(text).not.toContain("Perioadă de probă 90 de zile cu ieșire fără penalizări");
      expect(text).toContain("250 € + TVA");
      expect(text).toContain("30 de zile");
    },
  );

  it("pricing SEO states all four packages and the correct commission base example", () => {
    const text = read("src/lib/lowScorePageSeo.ts");
    expect(text).toContain("Starter 15%, Esențial 18%, Standard 20% și Premium 25%, toate + TVA");
    expect(text).not.toContain("comisioanele canalelor și utilitățile sunt de 250");
    expect(text).toContain("utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului");
  });

  it("contract generator states 12 months in total, never fermă plus 12 months", () => {
    const text = read("supabase/functions/contract-create/index.ts");
    expect(text).toContain("Contractul este de 12 luni în total");
    expect(text).not.toContain("90 de zile, fermă, urmată de 12 luni");
  });

  it("yield calculator SEO leaves tax declarations and stay tax with the owner", () => {
    const text = read("src/pages/CalculatorROI.tsx");
    expect(text).not.toContain("Echipa noastră se ocupă de declarațiile fiscale");
    expect(text).not.toContain("11-17%");
    expect(text).not.toContain("~15 €/check-out");
    expect(text).toContain("taxa de ședere (taxa de promovare turistică)");
    expect(text).toContain("RealTrust nu le colectează și nu le virează");
  });

  it("investment cards label annualised revenue as revenue, never profit", () => {
    const text = read("src/pages/Investitii.tsx");
    expect(text).toContain("Venit anual estimat");
    expect(text).not.toContain("Profit Anual Est.");
    expect(text).not.toContain("Est. Annual Profit");
  });

  it.each(["src/i18n/translations.ro.ts", "src/i18n/translations.en.ts"])(
    "%s qualifies photography and 10+ channels by package",
    (file) => {
      const text = read(file);
      expect(text).not.toContain("Marketing și fotografie incluse");
      expect(text).not.toContain("Marketing and photography included");
      expect(text).toMatch(/50% (proprietar \/ 50% RealTrust|owner \/ 50% RealTrust)/);
      expect(text).toMatch(/10\+ (canale|channels) \(Standard (și|and) Premium\)/);
    },
  );
});
