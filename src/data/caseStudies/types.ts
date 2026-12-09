/** One case study = one data object. Fill only after written owner consent. */
export type Bilingual = { ro: string; en: string };

export interface CaseStudyData {
  id: string;
  /** true = placeholder example, shows the "Exemplu" badge */
  isExample: boolean;
  /** Written owner consent received (required before publishing real data). */
  ownerConsent: boolean;
  propertyType: Bilingual; // e.g. "Apartament 2 camere"
  area: Bilingual; // district only, never an exact address
  period: Bilingual;
  before: { label: Bilingual; monthlyIncome: string; notes: Bilingual };
  after: { label: Bilingual; monthlyNetIncome: string; notes: Bilingual };
  occupancy: string;
  nightlyRateRange: string;
  monthlyNetIncome: string;
  netYield: string;
  changes: { title: Bilingual; description: Bilingual }[];
  testimonial: { quote: Bilingual; attribution: Bilingual };
}
