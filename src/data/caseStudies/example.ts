import type { CaseStudyData } from "./types";

const P = { ro: "[exemplu — de completat]", en: "[example — to be filled in]" };

/** Placeholder-only template. Never put real owner data or a real portfolio unit here. */
export const exampleCaseStudy: CaseStudyData = {
  id: "exemplu",
  isExample: true,
  ownerConsent: false,
  propertyType: { ro: "[Tip proprietate — de completat]", en: "[Property type — to be filled in]" },
  area: { ro: "[Zonă / cartier — fără adresă exactă]", en: "[Area / district — no exact address]" },
  period: { ro: "[Perioadă — de completat]", en: "[Period — to be filled in]" },
  before: {
    label: { ro: "Chirie clasică", en: "Traditional rent" },
    monthlyIncome: "[XX €/lună]",
    notes: P,
  },
  after: {
    label: { ro: "Regim hotelier", en: "Hotel regime" },
    monthlyNetIncome: "[XX €/lună net]",
    notes: P,
  },
  occupancy: "[XX%]",
  nightlyRateRange: "[XX–XX €/noapte]",
  monthlyNetIncome: "[XX €]",
  netYield: "[XX%]",
  changes: [
    { title: { ro: "Fotografii", en: "Photos" }, description: P },
    { title: { ro: "Anunț", en: "Listing" }, description: P },
    { title: { ro: "Preț", en: "Pricing" }, description: P },
    { title: { ro: "Curățenie", en: "Cleaning" }, description: P },
  ],
  testimonial: {
    quote: { ro: "[Testimonial proprietar — de completat după acord scris]", en: "[Owner testimonial — to be filled in after written consent]" },
    attribution: { ro: "[Proprietar — nume doar cu acord]", en: "[Owner — name only with consent]" },
  },
};
