import { lazy, type LazyExoticComponent, type ComponentType } from "react";

/**
 * Registru centralizat de loadere lazy pentru fiecare tab admin.
 * - reduce dramatic bundle-ul inițial al /admin (fiecare manager devine chunk separat)
 * - `prefetchAdminTab(value)` pornește descărcarea chunk-ului la hover/focus
 * - același loader este folosit atât pentru `lazy()` cât și pentru prefetch
 */
type Loader = () => Promise<{ default: ComponentType<unknown> }>;

const loaders: Record<string, Loader> = {
  dashboard: () => import("@/components/admin/AdminDashboard"),
  astazi: () => import("@/components/admin/DailyCommandCenter"),
  "flux-proprietari": () => import("@/components/admin/OwnerFlowWorkspace"),
  "ai-cache": () => import("@/components/admin/AICacheManager"),
  leads: () => import("@/components/admin/LeadsManager"),
  "chat-inbox": () => import("@/components/admin/ChatInboxPanel"),
  "wa-offers": () => import("@/components/admin/WhatsAppOffersPanel"),
  "make-queue": () => import("@/components/admin/MakeRelayQueuePanel"),
  "meta-receipt": () => import("@/components/admin/MetaLeadReceiptPanel"),
  contracts: () => import("@/components/admin/ContractManager"),
  "leads-analytics": () => import("@/components/admin/LeadsAnalyticsDashboard"),
  "tracking-qa": () => import("@/components/admin/TrackingQAPanel"),
  "conversion-report": () => import("@/components/admin/WeeklyConversionReport"),
  "listing-conversions": () => import("@/components/admin/ListingConversionReport"),
  "channel-listings": () => import("@/components/admin/ChannelListingsPanel"),
  "organic-traffic": () => import("@/components/admin/OrganicTrafficMonthlyPanel"),
  "site-traffic": () => import("@/components/admin/SiteTrafficSourcesPanel"),
  "cover-rotation": () => import("@/components/admin/CoverRotationPanel"),
  "tracking-alerts": () => import("@/components/admin/TrackingAlertsPanel"),


  bookings: () => import("@/components/admin/BookingManager"),
  "booking-requests": () => import("@/components/admin/BookingRequestsPanel"),
  cazare: () => import("@/components/admin/CazareManager"),
  properties: () => import("@/components/admin/PropertyManager"),
  "investitii-premium": () => import("@/components/admin/InvestitiiPremiumManager"),
  blog: () => import("@/components/admin/BlogManager"),
  "blog-autopilot": () => import("@/components/admin/BlogAutopilotDrafts"),
  "owner-codes": () => import("@/components/admin/OwnerCodeManager"),
  maintenance: () => import("@/components/admin/MaintenanceManager"),
  newsletter: () => import("@/components/admin/NewsletterManager"),
  complexes: () => import("@/components/admin/ComplexManager"),
  "video-testimonials": () => import("@/components/admin/VideoTestimonialsManager"),
  poi: () => import("@/components/admin/POIManager"),
  "hero-video": () => import("@/components/admin/HeroVideoComposite"),
  "local-tips": () => import("@/components/admin/LocalTipsManager"),
  "followup-stats": () => import("@/components/admin/FollowupStatsManager"),
  "ab-testing": () => import("@/components/admin/ABTestManager"),
  reviews: () => import("@/components/admin/ReviewsManager"),
  "poi-reviews": () => import("@/components/admin/PoiReviewsModerationManager"),
  "poi-review-notifications": () => import("@/components/admin/PoiNotificationLogsPanel"),
  captcha: () => import("@/components/admin/CaptchaLogsManager"),
  "email-health": () => import("@/components/admin/EmailDomainHealthPanel"),
  community: () => import("@/components/admin/CommunityManager"),
  "cta-analytics": () => import("@/components/admin/CtaAnalyticsManager"),
  "blog-cta-ab": () => import("@/components/admin/BlogCtaABDashboard"),
  "blog-hub-clicks": () => import("@/components/admin/BlogHubClicksDashboard"),
  "evaluare-engagement": () => import("@/components/admin/EvaluareEngagementManager"),
  "funnel-analytics": () => import("@/components/admin/FunnelAnalyticsManager"),
  security: () => import("@/components/admin/SecurityChecklist"),
  "email-campaigns": () => import("@/components/admin/EmailCampaignManager"),
  "discount-codes": () => import("@/components/admin/DiscountCodeManager"),
  "property-views": () => import("@/components/admin/PropertyViewsManager"),
  "ical-sync": () => import("@/components/admin/ICalManager"),
  prospects: () => import("@/components/admin/ProspectManager"),
  "listing-import": () => import("@/components/admin/ListingImportTabs"),
  "owner-search": () => import("@/components/admin/OwnerListingSearch"),
  "triere-anunturi": () => import("@/components/admin/ScrapedListingsTriage"),
  "saved-listings": () => import("@/components/admin/SavedListingsPanel"),
  "expired-listings": () => import("@/components/admin/ExpiredListingsPanel"),
  "external-published": () => import("@/components/admin/ExternalPublishedListings"),
  "price-drops": () => import("@/components/admin/PriceDropAlertsPanel"),
  "daily-price-trends": () => import("@/components/admin/DailyPriceTrendsReport"),
  "platform-daily": () => import("@/components/admin/PlatformDailyCoverage"),
  "guest-guides": () => import("@/components/admin/GuestGuideManager"),
  catalogs: () => import("@/components/admin/CatalogManager"),
  "scraper-status": () => import("@/components/admin/ScraperStatusDashboard"),
  "seo-optimizer": () => import("@/components/admin/SEOOptimizerManager"),
  "ai-memory": () => import("@/components/admin/AiMemoryPanel"),
  "photo-studio": () => import("@/components/admin/PhotoStudioManager"),
  "voice-agent": () => import("@/components/admin/VoiceAgentCommandCenter"),
  "andrei-training-lab": () => import("@/components/admin/AndreiTrainingLab"),
  "social-drafts": () => import("@/components/admin/SocialPostDraftsPanel"),
  "social-posts": () => import("@/components/admin/SocialPublishedPosts"),
  "social-engine": () => import("@/components/admin/SocialEngine"),
  "reel-studio": () => import("@/components/admin/ReelStudio"),
  "content-improvement": () => import("@/components/admin/ContentImprovementCenter"),
  "whatsapp-andrei": () => import("@/components/admin/WhatsappAgentInbox"),
  "whatsapp-test": () => import("@/components/admin/WhatsAppTestSendPanel"),
  "whatsapp-queue": () => import("@/components/admin/WhatsappOutboundQueue"),
  "whatsapp-history": () => import("@/components/admin/WhatsappMessageHistory"),
  "whatsapp-dashboard": () => import("@/components/admin/WhatsappAutomationDashboard"),
  "make-leads": () => import("@/components/admin/MakeLeadsPanel"),
  "whatsapp-live": () => import("@/components/admin/WhatsappLiveConversations"),
  "whatsapp-threads": () => import("@/components/admin/WhatsappThreads"),
  "whatsapp-chat": () => import("@/components/admin/WhatsappChat"),
  "whatsapp-live-dashboard": () => import("@/components/admin/WhatsappLiveDashboard"),
  "whatsapp-daily-emails": () => import("@/components/admin/WhatsappDailyDigests"),
  "make-status": () => import("@/components/admin/MakeScenarioStatus"),
  "whatsapp-analytics": () => import("@/components/admin/WhatsappConversationsAnalytics"),
  "whatsapp-sources": () => import("@/components/admin/WhatsappConversationSources"),
  "whatsapp-transactions": () => import("@/components/admin/WhatsappTransactionsDashboard"),
  "whatsapp-offers": () => import("@/components/admin/WhatsappOffersDelivered"),
  "whatsapp-daily-report": () => import("@/components/admin/WhatsappDailyReport"),
  "whatsapp-template-efficiency": () => import("@/components/admin/WhatsappTemplateEfficiency"),
  "whatsapp-zone-report": () => import("@/components/admin/WhatsappZoneReport"),
  "whatsapp-andrei-log": () => import("@/components/admin/WhatsappAndreiLog"),
  "whatsapp-client-calls": () => import("@/components/admin/WhatsappClientCalls"),
  "whatsapp-client-viewings": () => import("@/components/admin/WhatsappClientViewings"),
  "whatsapp-funnel": () => import("@/components/admin/WhatsappProspectFunnel"),
  "whatsapp-zone-replies": () => import("@/components/admin/WhatsappZoneAutoReplies"),
  "whatsapp-activity-report": () => import("@/components/admin/WhatsappActivityReport"),
  "whatsapp-meetings": () => import("@/components/admin/WhatsappConfirmedMeetings"),
  "team-access": () => import("@/components/admin/AdminTeamAccess"),
  "booking-scrape": () => import("@/components/admin/BookingScrapeHistory"),
  "booking-reviews": () => import("@/components/admin/BookingReviewsPanel"),


  "agency-ai": () => import("@/components/admin/AgencyDetectionSettings").then((m) => ({ default: m.AgencyDetectionSettings })),
  "system-health": () => import("@/components/admin/SystemHealthDashboard"),
  automation: () => import("@/components/admin/AutomationManager"),
  "prospect-pipeline": () => import("@/components/admin/ProspectPipelinePanel"),
  "scraper-monitor": () => import("@/components/admin/ScraperMonitorPanel"),
  "unified-pipeline": () => import("@/components/admin/UnifiedPipelinePanel"),
  "anunturi-preluate": () => import("@/components/admin/AutoConsentedListingsPanel"),
  "analize-anunturi": () => import("@/components/admin/ListingMarketAnalysesPanel"),
  "rapoarte-pdf-analize": () => import("@/components/admin/AnalysisPdfReportsPanel"),
  "harta-preturi": () => import("@/components/admin/NeighborhoodPriceMapPanel"),
  "publicate-realtrust": () => import("@/components/admin/RealtrustPublishedPanel"),
  "whatsapp-edit-listing": () => import("@/components/admin/WhatsappEditListing"),
  "hub-whatsapp": () => import("@/components/admin/WhatsappHub"),

  "investment-analysis": () => import("@/components/admin/InvestmentAnalysisManager"),
  "ai-security": () => import("@/components/admin/AISecurityPanel"),
  "seo-guide-generator": () => import("@/components/admin/SeoGuideGenerator"),
  "blog-error-feed": () => import("@/components/admin/BlogErrorFeed"),
  "not-found-logs": () => import("@/components/admin/NotFoundLogsPanel"),
  "property-analyses": () => import("@/components/admin/PropertyAnalysesPanel"),
  "auto-publish-logs": () => import("@/components/admin/AutoPublishLogsDashboard"),
  // Panouri orfane arhivate reversibil (2026-12-18): accesibile doar prin adresa directă.
  "referral-manager": () => import("@/components/admin/ReferralManager"),
  "twilio-calls-log": () => import("@/components/admin/TwilioCallsLog").then((m) => ({ default: m.TwilioCallsLog })),
  "andrei-profile-scores": () => import("@/components/admin/AndreiProfileScoresChart"),
};

for (const key of [
  "hub-wa-conversations", "hub-wa-sending", "hub-wa-reports", "hub-make",
  "hub-market-listings", "hub-bookings", "hub-reviews", "hub-conversions", "hub-tracking",
  "hub-leads", "hub-properties", "hub-social", "hub-email", "hub-blog",
  "hub-security", "hub-system-health",
  "hub-distributie", "hub-seo", "hub-colectare", "hub-analize", "hub-continut",
]) {
  loaders[key] = () => import("@/components/admin/AdminHub").then((m) => ({ default: m.makeHub(key) as ComponentType<unknown> }));
}

const cache = new Map<string, LazyExoticComponent<ComponentType<unknown>>>();

export function getAdminTabComponent(value: string): LazyExoticComponent<ComponentType<unknown>> | null {
  const loader = loaders[value];
  if (!loader) return null;
  let cached = cache.get(value);
  if (!cached) {
    cached = lazy(loader);
    cache.set(value, cached);
  }
  return cached;
}

const prefetched = new Set<string>();

/** Pornește descărcarea chunk-ului fără a-l randa. Idempotent. */
export function prefetchAdminTab(value: string): void {
  if (prefetched.has(value)) return;
  const loader = loaders[value];
  if (!loader) return;
  prefetched.add(value);
  // Fire & forget; eșecul nu trebuie să spargă UX-ul.
  loader().catch(() => prefetched.delete(value));
}

export const ADMIN_TAB_KEYS = Object.keys(loaders);
