import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Approved figures (Adrian, 15–16 dec 2026): listing on 10+ channels
 * (Standard/Premium), exactly 574 verified Booking.com reviews across
 * 19 managed properties, guest score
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
];

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

describe("approved channel, review-count and score figures", () => {
  it.each(CHANNEL_SOURCES)("%s states no 12/15+/30+ channels or platforms", (file) => {
    expect(read(file)).not.toMatch(/\b(12|15|30)\+?\s?(canale|platforme|channels|platforms)\b/);
  });

  it.each(REVIEW_SOURCES)("%s shows the exact review count, never peste/over/+", (file) => {
    const text = read(file);
    expect(text).not.toMatch(/(Peste|Over|peste|over)\s(\$\{|500|566|574)/);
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

  it("central sources state 574 Booking reviews and 19 managed properties", () => {
    const businessFacts = read("src/lib/businessFacts.ts");
    expect(businessFacts).toContain("reviewCount: 574");
    expect(businessFacts).toContain("bookingReviews: 574");
    expect(businessFacts).toContain("managedProperties: 19");
    expect(read("supabase/functions/_shared/guestReputation.ts")).toContain("reviewCount: 574");
    expect(read("src/lib/managementPolicy.ts")).toContain("activeStaysFallback: 19");
    expect(read("supabase/functions/_shared/managementPolicy.ts")).toContain("activeStaysFallback: 19");
  });

  it.each(PORTFOLIO_SOURCES)("%s states no stale 17-property portfolio", (file) => {
    expect(read(file)).not.toMatch(/\b17\s+(proprietăți|apartamente|cazări|unități|properties|apartments|active)\b/);
    expect(read(file)).not.toMatch(/administr\w*[^\n]{0,40}\b17\b/);
  });

  it("Romanian guests meta writes the guest score with a comma", () => {
    const text = read("src/pages/Guests.tsx");
    expect(text).toContain("${GUEST_SCORE_RO}/10 Booking. Rezervă direct.");
  });

  it("Romanian SEO block writes the guest score with a comma", () => {
    const text = read("src/components/SEOLocalEntitiesBlock.tsx");
    expect(text).toContain("rating ${GUEST_SCORE_RO}/10 pe Booking");
    expect(text).not.toContain("GUEST_SCORE_EN");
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
    "%s scopes the 574 reviews to Booking.com, never all platforms",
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
