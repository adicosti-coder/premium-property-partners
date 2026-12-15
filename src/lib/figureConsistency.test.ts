import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Approved figures (Adrian, 15 dec 2026): listing on 10+ channels
 * (Standard/Premium), exactly 566 verified reviews, guest score written
 * 9,7/10 in Romanian copy and 9.7/10 in English copy.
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
];

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

describe("approved channel, review-count and score figures", () => {
  it.each(CHANNEL_SOURCES)("%s states no 12/15+/30+ channels or platforms", (file) => {
    expect(read(file)).not.toMatch(/\b(12|15|30)\+?\s?(canale|platforme|channels|platforms)\b/);
  });

  it.each(REVIEW_SOURCES)("%s shows the exact review count, never peste/over/+", (file) => {
    const text = read(file);
    expect(text).not.toMatch(/(Peste|Over|peste|over)\s(\$\{|500|566)/);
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
