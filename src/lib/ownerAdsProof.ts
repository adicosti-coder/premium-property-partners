// Proof content for /proprietari-timisoara. Sections render only when real, owner-approved material is filled in here.

export type OwnerCaseStudy = {
  /** Written owner consent to publish (date or document reference). Required to render. */
  ownerConsentRef: string;
  rooms: number;
  zone: string;
  year: number;
  classicRentMonthly: number;
  netMonthlyWithUs: number;
  photoUrl?: string;
  quoteRo?: string;
  quoteEn?: string;
};

export type OwnerFounderMedia = {
  name: string;
  roleRo: string;
  roleEn: string;
  /** Real photo or ~30s video ("Eu mă ocup de apartamentul tău"). */
  photoUrl?: string;
  videoUrl?: string;
  posterUrl?: string;
  captionsUrl?: string;
};

/** Fill only with verified figures and the owner's written consent. */
export const OWNER_CASE_STUDY: OwnerCaseStudy | null = null;
/** Fill only with the real person and real recorded media. */
export const OWNER_FOUNDER_MEDIA: OwnerFounderMedia | null = null;

export const isPublishableCaseStudy = (c: OwnerCaseStudy | null): c is OwnerCaseStudy =>
  !!c && c.ownerConsentRef.trim().length > 0 && c.classicRentMonthly > 0 && c.netMonthlyWithUs > 0 && c.rooms > 0 && c.zone.trim().length > 0;

export const isPublishableFounderMedia = (m: OwnerFounderMedia | null): m is OwnerFounderMedia =>
  !!m && m.name.trim().length > 0 && Boolean(m.photoUrl || m.videoUrl);

/** Person named in the post-submit promise; null keeps a neutral wording. */
export const OWNER_ADS_CALLER_NAME: string | null = "Adrian Costi";
