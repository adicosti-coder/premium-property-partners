import { apifyActorTimeoutSeconds, isApifyAuthFailure, isUsableApifyHtml, shouldAttemptApify } from "./apifyPolicy.ts";
import { runScope, createRunState, runState, tally } from "./runScope.ts";
import { buildCollectionRows } from "./collectionReport.ts";
import { buildFirecrawlScrapeBody, isZeroCardProviderFailure, shouldUseBasicFallback, truncateFirecrawlBody } from "./firecrawlFallbackPolicy.ts";
import { checkFirecrawlBalance, directScrape, firecrawlFetch } from "../_shared/firecrawlBudget.ts";
import { buildFirecrawlSearchBody, extractFirecrawlSearchResults, FIRECRAWL_SEARCH_URL, isRetiredFirecrawlEndpoint } from "../_shared/firecrawlSearch.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInternalOrAdminMfa } from "../_shared/internalOrAdmin.ts";
import { completeListingFields, detectZone, listingDescriptionSnippet, pageFromQuery, parseAnuntulList, parseDetailFacts, parseHomezzList, parseImobiliareList, parseImobiliareOfferLinks, parseListingPrice, parsePubli24Cards, extractPubli24GalleryImages, parseRoomsCount, parseStoriaList, parseSurfaceSqm, querySource, sourceAllowed } from "./portalParsers.ts";
import { anuntulSearchUrls, dedupeDirectIntentQueries, describeFailureReason, directSearchPages, existingUrlKey, imobiliareSearchUrl, isAuctionCategoryPage, isKnownBlockedHost, MAX_DETAIL_PAGES_PER_RUN, MAX_SEARCH_PAGES_PER_RUN, mergeAnuntulCards, mergeRotatedPageResults, prioritizeUnknownCards, COLLECTOR_BATCH_SIZE, queriesToStart, selectRunQueries, searchBudgetForHost, runTwoPassCards, shouldHydrateDetail, shouldRetryAnuntulRead, sortKeywords } from "./collectorPolicy.ts";
import { assessProspect, cleanCollectedText, cleanTitle, isSameProspectDuplicate, loadDisabledSources, prospectDuplicateKey, TITLE_MAX_CHARS } from "../_shared/prospectQuality.ts";
import { KEYWORD_AUTO_PARK_REASON } from "../_shared/keywordRetest.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret, x-webhook-secret, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

async function requireAdminOr401(req: Request): Promise<Response | null> {
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return new Response(JSON.stringify({ error: "Auth required" }),
    { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: u } = await userClient.auth.getUser(token);
  if (!u?.user) return new Response(JSON.stringify({ error: "Invalid token" }),
    { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: roleRow } = await admin.from("user_roles").select("role")
    .eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
  if (!roleRow) return new Response(JSON.stringify({ error: "Admin required" }),
    { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  return null;
}


// Timișoara zones with scoring weights
const PREMIUM_ZONES = ['Centru', 'Iosefin', 'Fabric', 'Elisabetin', 'Circumvalațiunii'];
const GOOD_ZONES = ['Iulius Town', 'Complex Studențesc', 'Dâmbovița', 'Lipovei', 'Soarelui', 'Torontalului'];
/** Score a listing 0-100 based on potential for short-term rental */
function scoreListing(data: {
  zone: string | null;
  size: number | null;
  rooms: number | null;
  price: number | null;
  pricePerSqm: number | null;
  floor: string | null;
  yearBuilt: number | null;
  features: string[];
}): { score: number; breakdown: Record<string, number> } {
  const breakdown: Record<string, number> = {};
  let score = 0;

  // Zone score (0-30)
  if (data.zone) {
    if (PREMIUM_ZONES.includes(data.zone)) {
      breakdown.zone = 30;
    } else if (GOOD_ZONES.includes(data.zone)) {
      breakdown.zone = 20;
    } else {
      breakdown.zone = 10;
    }
  } else {
    breakdown.zone = 5;
  }
  score += breakdown.zone;

  // Price/sqm score (0-25) — lower is better for investment
  if (data.pricePerSqm) {
    if (data.pricePerSqm < 1200) breakdown.price = 25;
    else if (data.pricePerSqm < 1500) breakdown.price = 20;
    else if (data.pricePerSqm < 1800) breakdown.price = 15;
    else if (data.pricePerSqm < 2200) breakdown.price = 10;
    else breakdown.price = 5;
  } else {
    breakdown.price = 0;
  }
  score += breakdown.price;

  // Size score (0-15) — studios and 2-room are best for STR
  if (data.rooms) {
    if (data.rooms === 1 || data.rooms === 2) breakdown.rooms = 15;
    else if (data.rooms === 3) breakdown.rooms = 10;
    else breakdown.rooms = 5;
  } else {
    breakdown.rooms = 5;
  }
  score += breakdown.rooms;

  // Year built score (0-15) — newer is better
  if (data.yearBuilt) {
    if (data.yearBuilt >= 2018) breakdown.year = 15;
    else if (data.yearBuilt >= 2010) breakdown.year = 12;
    else if (data.yearBuilt >= 2000) breakdown.year = 8;
    else breakdown.year = 4;
  } else {
    breakdown.year = 5;
  }
  score += breakdown.year;

  // Features bonus (0-15)
  const desirableFeatures = ['centrala', 'aer conditionat', 'parcare', 'balcon', 'lift', 'mobilat', 'utilat'];
  const featureLower = data.features.map(f => f.toLowerCase());
  let featureScore = 0;
  for (const df of desirableFeatures) {
    if (featureLower.some(f => f.includes(df))) featureScore += 2;
  }
  breakdown.features = Math.min(featureScore, 15);
  score += breakdown.features;

  return { score: Math.min(score, 100), breakdown };
}

/** Portalurile românești acoperite de parsere directe + căutare pe motoare. */
const PORTAL_SITES: Array<{ platform: string; site: string }> = [
  { platform: 'OLX', site: 'site:olx.ro' },
  { platform: 'Storia.ro', site: 'site:storia.ro' },
  { platform: 'imobiliare.ro', site: 'site:imobiliare.ro' },
  { platform: 'Publi24', site: 'site:publi24.ro' },
  { platform: 'Homezz.ro', site: 'site:homezz.ro' },
  { platform: 'Anuntul.ro', site: 'site:anuntul.ro' },
];

/**
 * Zonele Timișoarei folosite pentru extinderea căutărilor implicite.
 * Oglindesc taxonomia portalurilor (vezi src/lib/timisoaraPortalZones.ts),
 * limitate la zonele cu volum real de anunțuri ca să nu umflăm costul.
 */
const DEFAULT_SCAN_ZONES = [
  'centru', 'cetate', 'iosefin', 'elisabetin', 'fabric', 'complex studentesc',
  'aradului', 'lipovei', 'circumvalatiunii', 'torontalului', 'take ionescu',
  'girocului', 'soarelui', 'buziasului', 'sagului', 'dambovita', 'steaua',
  'olimpia stadion', 'calea martirilor', 'blascovici', 'mehala', 'bucovina',
  'dumbravita', 'giroc', 'chisoda', 'ghiroda', 'mosnita noua', 'sanmihaiu roman',
];

/** Zonele prioritare: primele extinse pe toate portalurile mari. */
const PRIORITY_SCAN_ZONES = DEFAULT_SCAN_ZONES.slice(0, 14);

function buildDefaultSearchQueries(): Array<{ platform: string; query: string }> {
  const out: Array<{ platform: string; query: string }> = [];
  const push = (platform: string, query: string) => out.push({ platform, query });

  // 1) Bază: vânzare + închiriere pe fiecare portal.
  for (const p of PORTAL_SITES) {
    push(p.platform, `apartament vanzare timisoara ${p.site}`);
    push(p.platform, `apartament de inchiriat timisoara ${p.site}`);
  }
  // 2) Case/garsoniere pe portalurile mari.
  for (const p of PORTAL_SITES.slice(0, 5)) {
    push(p.platform, `garsoniera timisoara ${p.site}`);
    push(p.platform, `casa vanzare timisoara ${p.site}`);
  }
  // 3) Extindere pe zone: portalurile mari × zone prioritare.
  for (const p of PORTAL_SITES.slice(0, 4)) {
    for (const zone of PRIORITY_SCAN_ZONES) {
      push(p.platform, `apartament ${zone} timisoara ${p.site}`);
    }
  }
  // 4) Restul zonelor, doar pe OLX + Publi24 (cele mai bogate în proprietari).
  for (const zone of DEFAULT_SCAN_ZONES.slice(14)) {
    push('OLX', `apartament ${zone} timisoara site:olx.ro`);
    push('Publi24', `apartament ${zone} timisoara site:publi24.ro`);
  }
  return out;
}

const DEFAULT_SEARCH_QUERIES = buildDefaultSearchQueries();

/**
 * GLOBAL RULE — "Doar Proprietari"
 * Aplicăm pe TOATE căutările (default + custom + DB) un set de filtre care
 * forțează rezultate de la persoane fizice / proprietari și exclud agențiile.
 *
 * Două straturi:
 *  1) `OWNER_TEXT_FILTER` — textul Google-style care se concatenează la query
 *     (cuvinte „proprietar/persoană fizică” + excludere „agenție/imobiliare/comision”).
 *  2) `OWNER_URL_FILTERS` — query string specific platformei (ex. OLX
 *     `?search[private_business]=private`, Storia `?ownerTypeSingleSelect=PRIVATE`),
 *     adăugat ca parte a operatorului `inurl:` ca să forțeze pagini-listă filtrate.
 */
const OWNER_TEXT_FILTER =
  ' (proprietar OR "persoana fizica" OR "persoană fizică" OR "fara comision" OR "fără comision" OR "direct proprietar")' +
  ' -agentie -agenție -agency -"comision agentie" -"comision 2%" -"comision agenție" -broker';

const OWNER_URL_FILTERS: Record<string, string> = {
  'OLX': 'inurl:search%5Bprivate_business%5D=private OR inurl:search[private_business]=private',
  'Storia.ro': 'inurl:ownerTypeSingleSelect=PRIVATE',
  'imobiliare.ro': 'inurl:persoane-fizice OR inurl:proprietari',
  'Publi24': 'inurl:tip-anunt-persoane-fizice OR inurl:proprietari',
  'BursaImobiliara.ro': 'inurl:proprietar OR inurl:persoane-fizice',
  'Homezz.ro': 'inurl:proprietar OR inurl:persoane-fizice',
  'Anuntul.ro': 'inurl:proprietar OR inurl:persoane-fizice',
  'Anunturi-Imobiliare.ro': 'inurl:proprietar OR inurl:persoane-fizice',
  'Tocmai.ro': 'inurl:proprietar OR inurl:persoane-fizice',
};

/** Detect platform name from a free-text query (best-effort). */
function detectPlatformFromQuery(query: string): string | null {
  const q = query.toLowerCase();
  if (q.includes('olx.ro')) return 'OLX';
  if (q.includes('storia.ro')) return 'Storia.ro';
  if (q.includes('homezz.ro')) return 'Homezz.ro';
  if (q.includes('tocmai.ro')) return 'Tocmai.ro';
  if (q.includes('anuntul.ro')) return 'Anuntul.ro';
  if (q.includes('anunturi-imobiliare.ro')) return 'Anunturi-Imobiliare.ro';
  if (q.includes('imobiliare.ro')) return 'imobiliare.ro';
  if (q.includes('publi24.ro')) return 'Publi24';
  if (q.includes('bursaimobiliara.ro')) return 'BursaImobiliara.ro';
  if (q.includes('facebook.com')) return 'Facebook Marketplace';
  return null;
}

/**
 * Native platform filter toggles. Mirror of `PLATFORM_FILTERS` in
 * src/pages/ScraperLeads.tsx — keep them in sync. Each toggle id maps to a
 * Google operator fragment that is appended to the query when the toggle is
 * enabled for a given keyword.
 */
type PlatformFilterDef = { id: string; hint: string; defaultOn: boolean };

const PLATFORM_FILTER_TOGGLES: Record<string, PlatformFilterDef[]> = {
  'OLX': [
    { id: 'private',       hint: 'inurl:search%5Bprivate_business%5D=private OR inurl:search[private_business]=private', defaultOn: true },
    { id: 'exclude_firma', hint: '-inurl:business -"de la firma" -"de la companie"', defaultOn: true },
  ],
  'Storia.ro': [
    { id: 'private',        hint: 'inurl:ownerTypeSingleSelect=PRIVATE', defaultOn: true },
    { id: 'exclude_agency', hint: '-inurl:ownerTypeSingleSelect=AGENCY -inurl:by=agency', defaultOn: true },
  ],
  'imobiliare.ro': [
    { id: 'owners',    hint: 'inurl:persoane-fizice OR inurl:proprietari', defaultOn: true },
    { id: 'no_agency', hint: '-inurl:agentii -inurl:agency', defaultOn: true },
    { id: 'no_dev',    hint: '-inurl:dezvoltatori -inurl:developer', defaultOn: false },
  ],
  'Publi24': [
    { id: 'private',  hint: 'inurl:tip-anunt-persoane-fizice OR inurl:proprietari', defaultOn: true },
    { id: 'no_firms', hint: '-inurl:tip-anunt-firma -inurl:agentie', defaultOn: true },
  ],
  'BursaImobiliara.ro': [
    { id: 'private',   hint: 'inurl:proprietar OR inurl:persoane-fizice', defaultOn: true },
    { id: 'no_agency', hint: '-inurl:agentie -inurl:agency', defaultOn: true },
  ],
  'Homezz.ro': [
    { id: 'private',   hint: 'inurl:proprietar OR inurl:persoane-fizice', defaultOn: true },
    { id: 'no_agency', hint: '-inurl:agentie -inurl:agency -agentie', defaultOn: true },
  ],
  'Anuntul.ro': [
    { id: 'private',   hint: 'inurl:proprietar OR inurl:persoane-fizice', defaultOn: true },
    { id: 'no_agency', hint: '-inurl:agentie -inurl:agency -agentie', defaultOn: true },
  ],
  'Anunturi-Imobiliare.ro': [
    { id: 'private',   hint: 'inurl:proprietar OR inurl:persoane-fizice', defaultOn: true },
    { id: 'no_agency', hint: '-inurl:agentie -inurl:agency -agentie', defaultOn: true },
  ],
  'Tocmai.ro': [
    { id: 'private',   hint: 'inurl:proprietar OR inurl:persoane-fizice', defaultOn: true },
    { id: 'no_agency', hint: '-inurl:agentie -inurl:agency -agentie', defaultOn: true },
  ],
  'Facebook Marketplace': [
    { id: 'owner_kw',  hint: '("proprietar" OR "persoana fizica" OR "persoană fizică")', defaultOn: true },
    { id: 'no_agency', hint: '-agentie -agenție -agency -"comision agentie" -broker', defaultOn: true },
  ],
  'Grupuri Facebook': [
    { id: 'owner_kw',  hint: '("proprietar" OR "persoana fizica" OR "persoană fizică")', defaultOn: true },
    { id: 'no_agency', hint: '-agentie -agenție -agency -"comision agentie" -broker', defaultOn: true },
  ],
  'General': [
    { id: 'owner_kw',  hint: '("proprietar" OR "persoana fizica" OR "persoană fizică" OR "fara comision" OR "fără comision" OR "direct proprietar")', defaultOn: true },
    { id: 'no_agency', hint: '-agentie -agenție -agency -"comision agentie" -"comision 2%" -"comision agenție" -broker', defaultOn: true },
  ],
};

function getToggleDefs(platform: string): PlatformFilterDef[] {
  return PLATFORM_FILTER_TOGGLES[platform] ?? PLATFORM_FILTER_TOGGLES['General'];
}

/** Apply the per-keyword owner-only filter toggles, idempotent.
 *  If `override.toggles` is provided we honor exactly that list (admin choice
 *  from the UI). If not, we use the platform's `defaultOn` toggles. */
function applyOwnerOnlyFilter(
  platform: string,
  query: string,
  override?: { toggles?: string[]; text?: string; url_hint?: string },
): string {
  const lower = query.toLowerCase();
  let result = query.trim();

  const defs = getToggleDefs(platform);
  const enabledIds: string[] = Array.isArray(override?.toggles)
    ? override!.toggles!
    : defs.filter((d) => d.defaultOn).map((d) => d.id);

  for (const def of defs) {
    if (!enabledIds.includes(def.id)) continue;
    // Idempotent: skip if the hint's first significant token already appears.
    const firstToken = def.hint.split(/\s+/)[0]?.toLowerCase() ?? '';
    if (firstToken && lower.includes(firstToken)) continue;
    result = `${result} ${def.hint}`;
  }

  // Legacy free-text override (kept for backward compatibility).
  if (override?.text && override.text.trim().length > 0) {
    result = `${result} ${override.text.trim()}`;
  }
  if (override?.url_hint && override.url_hint.trim().length > 0) {
    result = `${result} (${override.url_hint.trim()})`;
  }

  return result;
}

/**
 * Remove diacritics from a string (ă→a, ș→s, ț→t, î→i, â→a).
 */
function removeDiacritics(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const PHONE_PATTERN = /(?:(?:\+|00)\s*40|0)\s*[237](?:[\s().\/-]*\d){8}\b/g;
const CONTEXT_PHONE_PATTERN = /(?:telefon|tel\.?|mobil|mobile|whatsapp|contact|num[ăa]r|phone)\D{0,24}((?:(?:\+|00)\s*40|0)?\s*[237](?:[\s().\/-]*\d){8})/gi;

function normalizeRoPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const raw = String(phone);
  if (/[xX*•]{2,}|\.{3,}/.test(raw)) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0040')) digits = digits.slice(2);
  if (digits.startsWith('40') && digits.length === 11) return /^40[237]\d{8}$/.test(digits) ? `+${digits}` : null;
  if (digits.startsWith('0') && digits.length === 10) return /^0[237]\d{8}$/.test(digits) ? `+4${digits}` : null;
  if (/^[237]\d{8}$/.test(digits)) return `+40${digits}`;
  return null;
}

function decodePhoneText(text: string): string {
  return text
    .replace(/%2B/gi, '+')
    .replace(/%([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u00([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&nbsp;|&thinsp;|&ensp;|&emsp;/gi, ' ');
}

function extractPhonesFromText(text: string | null | undefined): string[] {
  const out = new Set<string>();
  const decoded = decodePhoneText(text ?? '');
  const matches = decoded.match(PHONE_PATTERN) ?? [];
  for (const match of matches) {
    const normalized = normalizeRoPhone(match);
    if (normalized) out.add(normalized);
  }
  for (const match of decoded.matchAll(CONTEXT_PHONE_PATTERN)) {
    const normalized = normalizeRoPhone(match[1]);
    if (normalized) out.add(normalized);
  }
  return [...out].sort((a, b) => Number(!a.startsWith('+407')) - Number(!b.startsWith('+407')));
}

const PHONE_HYDRATION_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

function buildPhoneRevealJavascript(phoneSelectors: string[]): string {
  return `
    try {
      var selectors = ${JSON.stringify(phoneSelectors)};
      var safeClick = function (sel) {
        try {
          document.querySelectorAll(sel).forEach(function (el) {
            try { el.click(); } catch (e) {}
          });
        } catch (e) {}
      };
      [
        '#onetrust-accept-btn-handler',
        'button[data-testid="cookie-policy-banner-accept"]',
        'button[id*="cookie" i][id*="accept" i]',
        'button[class*="cookie" i][class*="accept" i]',
        'button[aria-label*="accept" i]',
        'button[aria-label*="acceptă" i]'
      ].forEach(safeClick);
      try { window.scrollTo(0, Math.max(400, Math.floor(document.body.scrollHeight * 0.35))); } catch (e) {}
      selectors.forEach(safeClick);
      try {
        var textRe = /(afi[șs]eaz[ăa]|arat[ăa]|vezi|apeleaz[ăa]|sun[ăa]|show|reveal|contact)\\b[\\s\\S]{0,44}?(telefon|num[ăa]r|phone|mobile|contact)|^(telefon|tel\\.?|phone)$/i;
        document.querySelectorAll('button, a, [role="button"], [onclick], div, span').forEach(function (el) {
          try {
            var txt = ((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.textContent || '')).trim();
            if (textRe.test(txt)) el.click();
          } catch (e) {}
        });
      } catch (e) {}
    } catch (e) {}
  `;
}

function getPhoneSelectorsForUrl(url: string): string[] {
  const u = url.toLowerCase();
  const generic = [
    'a[href^="tel:"]',
    'button[aria-label*="telefon" i]',
    'button[aria-label*="phone" i]',
    'button[class*="phone" i]',
    'button[id*="phone" i]',
    'button[data-testid*="phone" i]',
    'button[data-cy*="phone" i]',
    '[role="button"][aria-label*="telefon" i]',
  ];
  if (u.includes('olx.ro')) return [
    'button[data-testid="show-phone"]', 'button[data-cy="show-phone"]', 'a[data-testid="contact-phone"]',
    'button[data-testid*="phone" i]', 'a[href^="tel:"]', ...generic,
  ];
  if (u.includes('storia.ro') || u.includes('imobiliare.ro')) return [
    'button[data-cy="phoneButton"]', 'button[data-cy="show-phone-number"]', 'button[data-testid="reveal-phone-button"]',
    'button[data-testid*="phone" i]', 'button[data-cy*="phone" i]', 'a[href^="tel:"]', ...generic,
  ];
  if (u.includes('publi24.ro') || u.includes('anuntul.ro')) return [
    'a.phone-link', 'a[href^="tel:"]', 'button[class*="phone" i]', 'button[id*="phone" i]', ...generic,
  ];
  return generic;
}

function extractPhonesFromPayload(markdown: string, html: string, rawHtml = '', jsonPayload: unknown = null): string[] {
  const telLinks = `${html}\n${rawHtml}`.match(/(?:tel:|callto:|whatsapp:\/\/send\?phone=)[^"'<>\s]+/gi)?.join(' ') ?? '';
  const jsonPhones = `${html}\n${rawHtml}`.match(/"(?:phone|telephone|phoneNumber|contactPhone|mobile|sellerPhone)"\s*:\s*"([^"]+)"/gi)?.join(' ') ?? '';
  return extractPhonesFromText(`${telLinks}\n${jsonPhones}\n${markdown}\n${html}\n${rawHtml}\n${JSON.stringify(jsonPayload ?? '')}`);
}

function legacyPhoneHydrationActions(url: string): any[] {
  const selectors = getPhoneSelectorsForUrl(url);
  const js = buildPhoneRevealJavascript(selectors);
  return [
    { type: 'wait', milliseconds: 2200 },
    { type: 'executeJavascript', script: js },
    { type: 'wait', milliseconds: 2200 },
    { type: 'scroll', direction: 'down', amount: 500 },
    { type: 'executeJavascript', script: js },
    { type: 'wait', milliseconds: 1600 },
  ];
}

function nativeClickPhoneHydrationActions(url: string): any[] {
  const actions: any[] = [
    { type: 'wait', milliseconds: 1800 },
    { type: 'click', selector: '#onetrust-accept-btn-handler' },
    { type: 'click', selector: 'button[data-testid="cookie-policy-banner-accept"]' },
    { type: 'wait', milliseconds: 500 },
    { type: 'scroll', direction: 'down', amount: 800 },
  ];
  for (const selector of getPhoneSelectorsForUrl(url).slice(0, 8)) actions.push({ type: 'click', selector });
  actions.push({ type: 'wait', milliseconds: 1600 });
  return actions;
}

function buildPhoneHydrationActions(url: string, mode: 'js' | 'native' = 'js') {
  return mode === 'native' ? nativeClickPhoneHydrationActions(url) : legacyPhoneHydrationActions(url);
}

function normalizeFirecrawlDoc(data: any) {
  const doc = data?.data ?? data;
  return {
    markdown: doc?.markdown ?? '',
    html: doc?.html ?? '',
    rawHtml: doc?.rawHtml ?? doc?.raw_html ?? '',
  };
}

// ────────────────────────────────────────────────────────────────────────────
// FREE SCRAPING PATH — zero external API cost.
// Direct site search on OLX + DuckDuckGo + Bing HTML fallbacks. Phone
// hydration via plain fetch + regex. Firecrawl path stays opt-in only via
// SCRAPER_USE_FIRECRAWL=true.
// ────────────────────────────────────────────────────────────────────────────
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent': BROWSER_UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'ro-RO,ro;q=0.9,en-US;q=0.6,en;q=0.4',
  'Cache-Control': 'no-cache',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Upgrade-Insecure-Requests': '1',
};

async function fetchHtml(url: string, timeoutMs = 6000, referer?: string): Promise<{ ok: boolean; status: number; html: string }> {
  let last = { ok: false, status: 0, html: '' };
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = { ...BROWSER_HEADERS };
      if (referer) headers['Referer'] = referer;
      const resp = await fetch(url, { signal: ctrl.signal, headers, redirect: 'follow' });
      const html = resp.ok ? await resp.text() : '';
      last = { ok: resp.ok, status: resp.status, html };
      if (resp.ok || (resp.status > 0 && resp.status < 500 && resp.status !== 429)) return last;
    } catch (_e) {
      last = { ok: false, status: 0, html: '' };
    } finally {
      clearTimeout(t);
    }
    if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return last;
}

/**
 * OLX și imobiliare.ro blochează fetch-ul din datacenter (Cloudflare).
 * Deblocarea se face prin proxy real: Apify (IP rezidențial RO, deja
 * configurat pentru OLX) și, ca rezervă, Firecrawl cu proxy stealth.
 * imobiliare.ro a intrat pe Apify pe 20 dec 2026: înainte avea doar
 * Firecrawl stealth (5 credite), deci plafonul zilnic intern Firecrawl
 * atins (156/160) a însemnat 0 carduri la 18:00, deși soldul lunar era
 * 3.580/5.000 și Apify funcționa pentru OLX în aceeași rulare.
 */

// OLX/Apify paused (prospect_ingest_sources OLX off) → no Apify calls with an invalid token.


async function pauseOlxForAuthFailure(status: number) {
  runState().apify.stopped = true;
  runState().apify.lastStatus = status;
  runState().apify.lastError = `Apify authentication failed (HTTP ${status})`;
  const client = runState().client;
  if (!client) return;
  const reason = `OLX pe pauză: Apify respinge autentificarea (HTTP ${status}). Fără retry; verifică APIFY_API_TOKEN în setările proiectului.`;
  await client.from('prospect_ingest_sources').update({ ingest_enabled: false, reason, updated_at: new Date().toISOString() }).eq('source_platform', 'OLX');
  await client.from('platform_scan_config').update({ is_enabled: false, notes: reason }).eq('platform', 'OLX');
  const { data: inc } = await client.from('scraper_health_incidents').select('id,occurrences').eq('target','apify_olx').eq('status','open').limit(1).maybeSingle();
  const row = { kind: 'apify_auth_failed', target: 'apify_olx', severity: 'critical', remediation: reason, detail: { status }, last_seen_at: new Date().toISOString() };
  if (inc) await client.from('scraper_health_incidents').update({ ...row, occurrences: inc.occurrences + 1 }).eq('id',inc.id);
  else await client.from('scraper_health_incidents').insert(row);
}

async function checkApifyCredentials() {
  const token = Deno.env.get('APIFY_API_TOKEN');
  if (!token) return { ok: false, status: 0, error: 'APIFY_API_TOKEN is not set' };
  try {
    const resp = await fetch('https://api.apify.com/v2/users/me', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    await resp.arrayBuffer(); // Never return account data or credential-derived diagnostics.
    if (isApifyAuthFailure(resp.status)) await pauseOlxForAuthFailure(resp.status);
    return { ok: resp.ok, status: resp.status };
  } catch { return { ok: false, status: 0, error: 'Apify verification unavailable' }; }
}

async function proxyFetchHtml(
  url: string,
  timeoutMs = 25000,
  opts?: { raw?: boolean },
): Promise<{ ok: boolean; status: number; html: string; via: 'apify' | 'firecrawl' | 'none'; reasonKind?: string }> {
  // Apify: Actor apify~playwright-scraper cu proxy rezidențial RO; întoarce HTML-ul
  // randat, ca parserele existente (OLX/Storia) să rămână neschimbate.
  const apifyToken = Deno.env.get('APIFY_API_TOKEN') || '';
  const isOlx = /^(?:www\.)?olx\.ro$/i.test(new URL(url).hostname);
  if (isOlx && runState().apify.stopped) return { ok: false, status: runState().apify.lastStatus, html: '', via: 'apify' };
  if (isOlx && !apifyToken && !runState().apifyPaused) runState().apify.missingToken = true;
  if (apifyToken && shouldAttemptApify(url, runState().apify, runState().apifyPaused)) {
    runState().apify.attempts++;
    if (isOlx) runState().apify.olxAttempts++;
    const actorTimeout = apifyActorTimeoutSeconds(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.max(timeoutMs, (actorTimeout + 5) * 1000));
    try {
      // Cheerio (fără browser) pornește în câteva secunde; Playwright depășea
      // limita de 55s (TIMED-OUT). OLX/Storia au datele în HTML-ul brut.
      const endpoint = `https://api.apify.com/v2/acts/apify~cheerio-scraper/run-sync-get-dataset-items?timeout=${actorTimeout}&memory=1024`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { Authorization: `Bearer ${apifyToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startUrls: [{ url }],
          maxRequestsPerCrawl: 1,
          maxConcurrency: 1,
          maxRequestRetries: 0,
          proxyConfiguration: { useApifyProxy: true, apifyProxyGroups: ['RESIDENTIAL'], apifyProxyCountry: 'RO' },
          pageFunction: `async function pageFunction(context) { return { html: context.body ? context.body.toString() : context.$.html() }; }`,
        }),
      });
      if (resp.ok) {
        const items = await resp.json().catch(() => []);
        const html = Array.isArray(items) && typeof items[0]?.html === 'string' ? items[0].html : '';
        if (isUsableApifyHtml(url, html)) { runState().apify.ok++; if (isOlx) runState().apify.olxOk++; runState().apify.lastStatus = resp.status; return { ok: true, status: 200, html, via: 'apify' }; }
        // Challenge/empty page: not a true zero — fall through to Firecrawl.
        runState().apify.lastStatus = 200;
        console.warn(JSON.stringify({ kind: 'proxy_apify_unusable', url, len: html.length }));
      } else {
        const body = await resp.text().catch(() => '');
        runState().apify.lastStatus = resp.status; runState().apify.lastError = `Apify HTTP ${resp.status}`;
        console.warn(JSON.stringify({ kind: 'proxy_apify_failed', status: resp.status }));
        if (isApifyAuthFailure(resp.status)) {
          runState().apify.stopped = true;
          if (isOlx) {
            await pauseOlxForAuthFailure(resp.status);
            return { ok: false, status: resp.status, html: '', via: 'apify' };
          }
          // imobiliare.ro: tokenul Apify respins nu oprește portalul;
          // cădem pe rezerva Firecrawl, fără alte apeluri Apify în rulare.
          console.warn(JSON.stringify({ kind: 'proxy_apify_auth_fallback_firecrawl', url, status: resp.status }));
        }
      }
    } catch (e) {
      runState().apify.lastError = 'Apify request unavailable';
      console.warn(JSON.stringify({ kind: 'proxy_apify_error' }));
    } finally {
      clearTimeout(timer);
    }
  } else if (isOlx && !apifyToken && !runState().apifyPaused) {
    console.warn(JSON.stringify({ kind: 'proxy_apify_missing_token' }));
  }

  // Rezervă fără proxy: citire directă cu antete de browser. Sări peste ea
  // pentru gazdele cunoscute ca blocate (imobiliare.ro/OLX): cererea directă
  // din datacenter expiră previzibil și consuma 25s din bugetul rulării
  // înainte de Firecrawl (diagnostic 14–15 dec 2026).
  if (!isKnownBlockedHost(url)) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      const resp = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ro-RO,ro;q=0.9,en;q=0.8',
        },
      });
      clearTimeout(timer);
      if (resp.ok) {
        const html = await resp.text();
        if (html.length > 500) { runState().apify.ok++; return { ok: true, status: 200, html, via: 'apify' }; }
        console.warn(JSON.stringify({ kind: 'proxy_direct_empty', url, len: html.length }));
      } else {
        console.warn(JSON.stringify({ kind: 'proxy_direct_failed', url, status: resp.status }));
      }
    } catch (e) {
      console.warn(JSON.stringify({ kind: 'proxy_direct_error', url, message: (e as Error).message }));
    }
  }

  const fcKey = Deno.env.get('FIRECRAWL_API_KEY') || '';
  if (!fcKey) return { ok: false, status: 0, html: '', via: 'none' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const scrapeOnce = (maxAge: number, variant: 'stealth' | 'basic' = 'stealth') => firecrawlFetch('https://api.firecrawl.dev/v2/scrape', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${fcKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildFirecrawlScrapeBody(url, { raw: opts?.raw, variant, maxAge })),
    });
    let resp = await scrapeOnce(900000);
    // Diagnostic 16 dec 2026: imobiliare.ro search died on a single
    // Firecrawl HTTP 500 at 06:00 while neighbouring runs read 15 cards.
    // One retry without cache on transient 5xx/429, same budget slot.
    if (!resp.ok && [429, 500, 502, 503, 504].includes(resp.status)) {
      console.warn(JSON.stringify({ kind: 'proxy_firecrawl_retry', url, status: resp.status }));
      await resp.text().catch(() => '');
      resp = await scrapeOnce(0);
    }
    // Diagnostic 30 dec 2026: stealth ↔ imobiliare.ro 500 persistent,
    // 5 rulări, 0 carduri. Un singur retry alternativ basic/waitFor 0/links.
    if (!resp.ok && shouldUseBasicFallback(resp.status)) {
      const failedBody = await resp.text().catch(() => '');
      console.warn(JSON.stringify({ kind: 'proxy_firecrawl_basic_fallback', url, status: resp.status, body: truncateFirecrawlBody(failedBody) }));
      resp = await scrapeOnce(0, 'basic');
    }
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      // Synthetic reserve refusals carry the real cause (daily cap /
      // phone-recovery slice / monthly cap / genuine provider pause);
      // propagate it so the platform error and incident name it correctly.
      let reasonKind: string | undefined;
      try { reasonKind = JSON.parse(body)?.reason_kind; } catch { /* corp non-JSON */ }
      console.warn(JSON.stringify({ kind: 'proxy_firecrawl_failed', url, status: resp.status, reason_kind: reasonKind, body: truncateFirecrawlBody(body) }));
      return { ok: false, status: resp.status, html: '', via: 'firecrawl', reasonKind };
    }
    const json = await resp.json().catch(() => ({} as Record<string, unknown>));
    const doc = (json as { data?: Record<string, unknown> }).data ?? (json as Record<string, unknown>);
    const html = opts?.raw
      ? (typeof doc.rawHtml === 'string' ? doc.rawHtml : typeof doc.html === 'string' ? doc.html : '')
      : (typeof doc.html === 'string' ? doc.html : typeof doc.rawHtml === 'string' ? doc.rawHtml : '');
    if (opts?.raw) return { ok: html.length > 0, status: 200, html, via: 'firecrawl' };
    const rawLinks = Array.isArray(doc.links) ? (doc.links as unknown[]) : [];
    // Linkurile descoperite devin ancore sintetice, ca parserele pe regex
    // existente să le poată folosi fără modificări.
    const synthetic = rawLinks
      .map((l) => (typeof l === 'string' ? l : (l as { url?: string })?.url))
      .filter((l): l is string => typeof l === 'string')
      // Doar anunțuri individuale calificate merg mai departe la extragere (economie credite).
      .filter((l) => !isGenericSearchPage(l, ''))
      .map((l) => `<a href="${l}"></a>`)
      .join('');
    const merged = `${html}${synthetic}`;
    return { ok: merged.length > 0, status: 200, html: merged, via: 'firecrawl' };
  } catch (e) {
    console.warn(JSON.stringify({ kind: 'proxy_firecrawl_error', url, message: (e as Error).message }));
    return { ok: false, status: 0, html: '', via: 'firecrawl' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Buget de apeluri prin proxy (Apify / Firecrawl stealth) pe invocare.
 * Fiecare apel costă credite, deci separăm bugetul pentru listele de căutare
 * (scump și repetitiv) de cel pentru paginile de anunț (valoare mare: preț,
 * telefon, descriere reală).
 */


function resetProxyBudget(opts?: { maxSearchPages?: number; maxDetailPages?: number }) {
  runState().budget.searchPages = 0;
  runState().budget.searchByHost = {};
  runState().budget.detailPages = 0;
  if (opts?.maxSearchPages !== undefined) runState().budget.maxSearchPages = opts.maxSearchPages;
  if (opts?.maxDetailPages !== undefined) runState().budget.maxDetailPages = opts.maxDetailPages;
}

function canSpendProxy(kind: 'search' | 'detail', url?: string): boolean {
  if (kind === 'detail') return runState().budget.detailPages < runState().budget.maxDetailPages;
  if (runState().budget.searchPages >= runState().budget.maxSearchPages) return false;
  // Per-host cap: one portal must not starve the others in the same run.
  const host = url ? hostOf(url) : '';
  return !host || (runState().budget.searchByHost[host] ?? 0) < searchBudgetForHost(host);
}

function spendProxy(kind: 'search' | 'detail', url?: string) {
  if (kind === 'search') {
    runState().budget.searchPages++;
    if (url) { const host = hostOf(url); runState().budget.searchByHost[host] = (runState().budget.searchByHost[host] ?? 0) + 1; }
  } else runState().budget.detailPages++;
}

/**
 * Contor persistent de apeluri prin proxy (pentru panoul din Admin).
 * Cost aproximativ în credite per apel, ca să vedem când bugetul se epuizează.
 */
const PROXY_COST_CREDITS: Record<string, number> = { scrapedo: 5, firecrawl: 5, none: 0 };
// deno-lint-ignore no-explicit-any


function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function logProxyCall(entry: {
  provider: string;
  kind: 'search' | 'detail' | 'other';
  url: string;
  ok: boolean;
  status?: number;
  budgetExhausted?: boolean;
}) {
  if (entry.provider === 'firecrawl' && entry.ok) runState().firecrawlSuccessDomains.add(hostOf(entry.url).replace(/^www\./, ''));
  if (!runState().client) return;
  const row = {
    provider: entry.provider,
    kind: entry.kind,
    domain: hostOf(entry.url),
    url: entry.url.slice(0, 500),
    ok: entry.ok,
    status: entry.status ?? null,
    budget_exhausted: entry.budgetExhausted ?? false,
    cost_credits: entry.provider === 'apify' ? null : entry.budgetExhausted ? 0 : (PROXY_COST_CREDITS[entry.provider] ?? 0),
    function_name: 'scrape-prospects',
  };
  // fire-and-forget: contorizarea nu trebuie să blocheze scanarea
  runState().client.from('proxy_call_log').insert(row).then(
    () => {},
    (e: unknown) => console.warn(JSON.stringify({ kind: 'proxy_log_failed', message: String(e) })),
  );
}

/**
 * fetch normal + deblocare prin proxy. `alwaysProxy` sare peste fetch-ul direct
 * pentru domeniile despre care știm că blochează sau randează din JS (OLX).
 */
async function fetchHtmlUnblockable(
  url: string,
  timeoutMs = 6000,
  referer?: string,
  opts: { alwaysProxy?: boolean; budget?: 'search' | 'detail'; raw?: boolean; proxyTimeoutMs?: number } = {},
): Promise<{ ok: boolean; status: number; html: string; unblocked: boolean }> {
  const res = await fetchHtmlUnblockableInner(url, timeoutMs, referer, opts);
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const prev = runState().lastFetch[host];
    // A budget-exhausted non-request must not erase a real earlier result
    // for the same host (it made successful OLX runs report "Timeout").
    if (!(res.budgetExhausted && prev && (prev.ok || prev.status !== 0))) {
      runState().lastFetch[host] = { status: res.status, ok: res.ok, len: res.html.length, budget: !!res.budgetExhausted, reasonKind: res.reasonKind };
    }
  } catch { /* ignore */ }
  return res;
}

/** Ultimul rezultat de rețea pe domeniu — folosit pentru motivul exact al eșecului pe platformă. */

/** Raport pe platformă: câte căutări, câte carduri și ultima eroare explicită. */


export function describePlatformFailure(label: string, last?: { status: number; ok: boolean; len: number; budget?: boolean; reasonKind?: string }): string {
  return describeFailureReason(label, last);
}

async function fetchHtmlUnblockableInner(
  url: string,
  timeoutMs: number,
  referer: string | undefined,
  opts: { alwaysProxy?: boolean; budget?: 'search' | 'detail'; raw?: boolean; proxyTimeoutMs?: number },
): Promise<{ ok: boolean; status: number; html: string; unblocked: boolean; budgetExhausted?: boolean; reasonKind?: string }> {
  // Known Cloudflare-blocked hosts: skip the doomed direct fetch entirely.
  if (!opts.alwaysProxy && !isKnownBlockedHost(url)) {
    const direct = await fetchHtml(url, timeoutMs, referer);
    if (direct.ok && direct.html) return { ...direct, unblocked: false };
    const blocked = [0, 403, 429, 503].includes(direct.status);
    if (!blocked) return { ...direct, unblocked: false };
  }
  const budget = opts.budget;
  if (budget && !canSpendProxy(budget, url)) {
    console.log(JSON.stringify({ kind: 'proxy_budget_exhausted', url, budget, spent: runState().budget }));
    logProxyCall({ provider: 'none', kind: budget, url, ok: false, status: 0, budgetExhausted: true });
    return { ok: false, status: 0, html: '', unblocked: false, budgetExhausted: true };
  }
  if (budget) spendProxy(budget, url);
  const viaProxy = await proxyFetchHtml(url, opts.proxyTimeoutMs ?? 25000, { raw: opts.raw });
  logProxyCall({
    provider: viaProxy.via,
    kind: budget ?? 'other',
    url,
    ok: viaProxy.ok,
    status: viaProxy.status,
  });
  if (viaProxy.ok) {
    console.log(JSON.stringify({ kind: 'proxy_unblocked', url, via: viaProxy.via, len: viaProxy.html.length }));
    return { ok: true, status: 200, html: viaProxy.html, unblocked: true };
  }
  return { ok: false, status: viaProxy.status, html: '', unblocked: false, reasonKind: viaProxy.reasonKind };
}

function stripQueryOperators(q: string): string {
  return q
    .replace(/site:\S+/gi, '')
    .replace(/inurl:\S+/gi, '')
    .replace(/intitle:\S+/gi, '')
    .replace(/-\S+/g, '')                 // -agentie, -inurl:...
    .replace(/[()"']+/g, ' ')             // strip parens & quotes
    .replace(/\bOR\b/gi, ' ')             // boolean OR
    .replace(/\s+/g, ' ')
    .trim();
}

// For free engines — short, simple keyword form. Long boolean queries return
// 0 hits on DDG/Bing/OLX-direct, so we trim to the most meaningful tokens.
function simplifyForFreeEngine(q: string, maxWords = 6): string {
  const cleaned = stripQueryOperators(q);
  const stop = new Set(['de', 'la', 'cu', 'in', 'în', 'pe', 'si', 'și', 'sau', 'a', 'al', 'ale']);
  // Păstrăm cifrele singulare: „3 camere” trebuie să ajungă la portal, nu doar
  // „camere”. Eliminarea lui 3 lărgea căutarea și consuma limita pe rezultate
  // cu 1/2 camere înainte să poată fi aplicat filtrul din Admin.
  const words = cleaned.split(/\s+/).filter((w) => (w.length > 1 || /^\d+$/.test(w)) && !stop.has(w.toLowerCase()));
  return words.slice(0, maxWords).join(' ').trim();
}

// For DDG/Bing we keep `site:` so results stay on-portal, but drop the noise.
function simplifyForWebEngine(q: string, maxWords = 6): string {
  const siteMatch = q.match(/site:\S+/i);
  const base = simplifyForFreeEngine(q, maxWords);
  return siteMatch ? `${base} ${siteMatch[0]}`.trim() : base;
}

function searchIntent(query: string): { rent: boolean; house: boolean; land: boolean } {
  const q = removeDiacritics(query.toLowerCase());
  return {
    rent: /\b(inchiriere|inchiriat|chirie)\b/.test(q),
    house: /\b(casa|vila|case|vile)\b/.test(q),
    land: /\b(teren|terenuri)\b/.test(q),
  };
}

function pushUniqueResult(out: FreeResult[], seen: Set<string>, result: FreeResult, max: number) {
  const url = normalizeSourceUrl(result.url);
  if (!url || seen.has(url) || out.length >= max) return;
  seen.add(url);
  out.push({ ...result, url });
}

function normalizeSourceUrl(raw: string | null | undefined): string {
  if (!raw) return '';
  try {
    const url = new URL(raw);
    url.hash = '';
    for (const key of Array.from(url.searchParams.keys())) {
      if (/^(utm_|fbclid$|gclid$|ref$|source$)/i.test(key)) url.searchParams.delete(key);
    }
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    url.pathname = url.pathname.replace(/\/$/, '');
    return url.toString();
  } catch {
    return raw.trim();
  }
}

function extractDomainFromSiteOperator(q: string): string | null {
  const m = q.match(/site:([a-z0-9.\-]+(?:\/[a-z0-9._\-/]*)?)/i);
  return m ? m[1].toLowerCase() : null;
}

function platformToDomain(platform: string, query: string): string | null {
  const fromQuery = extractDomainFromSiteOperator(query);
  if (fromQuery) return fromQuery;
  const p = (platform || '').toLowerCase();
  if (p.includes('olx')) return 'olx.ro';
  if (p.includes('storia')) return 'storia.ro';
  if (p.includes('homezz')) return 'homezz.ro';
  if (p.includes('anuntul')) return 'anuntul.ro';
  if (p.includes('anunturi-imobiliare')) return 'anunturi-imobiliare.ro';
  if (p.includes('imobiliare')) return 'imobiliare.ro';
  if (p.includes('publi24')) return 'publi24.ro';
  if (p.includes('bursa')) return 'bursaimobiliara.ro';
  if (p.includes('tocmai')) return 'tocmai.ro';
  if (p.includes('facebook')) return 'facebook.com';
  return null;
}

/**
 * Canonical platform label. Keyword rows historically carried free-text labels
 * ("publi24.ro", "Publi24.ro", "OLX-Chirii", "Custom", "General"), which split
 * source health / auto-disable / reporting across duplicate keys. We derive the
 * canonical name from the listing domain first, then fall back to the label.
 */
const CANONICAL_PLATFORM_BY_DOMAIN: Array<[string, string]> = [
  ['olx.ro', 'OLX'],
  ['storia.ro', 'Storia.ro'],
  ['imobiliare.ro', 'imobiliare.ro'],
  ['publi24.ro', 'Publi24'],
  ['bursaimobiliara.ro', 'BursaImobiliara.ro'],
  ['anunturi-imobiliare.ro', 'Anunturi-Imobiliare.ro'],
  ['homezz.ro', 'Homezz.ro'],
  ['anuntul.ro', 'Anuntul.ro'],
  ['tocmai.ro', 'Tocmai.ro'],
  ['facebook.com', 'Facebook Marketplace'],
];

function canonicalPlatform(label: string, url: string): string {
  const domain = (extractUrlDomain(url) || '').replace(/^www\./, '');
  if (domain) {
    for (const [dom, name] of CANONICAL_PLATFORM_BY_DOMAIN) {
      if (domain === dom || domain.endsWith(`.${dom}`)) return name;
    }
  }
  const p = (label || '').trim();
  const low = p.toLowerCase();
  if (low.includes('olx')) return 'OLX';
  if (low.includes('storia')) return 'Storia.ro';
  if (low.includes('imobiliare') && !low.includes('bursa')) return 'imobiliare.ro';
  if (low.includes('publi24')) return 'Publi24';
  if (low.includes('bursa')) return 'BursaImobiliara.ro';
  if (low.includes('facebook') && low.includes('grup')) return 'Grupuri Facebook';
  if (low.includes('facebook')) return 'Facebook Marketplace';
  if (!p || low === 'custom' || low === 'general' || low === 'unknown') {
    return domain || 'Necunoscut';
  }
  return p;
}

// ownerList: the portal list URL itself enforced private sellers; ownerReview: unfiltered portal list, kept only as to_review.
interface FreeResult { url: string; title?: string; markdown?: string; description?: string; ownerList?: boolean; ownerReview?: boolean }

/**
 * Data publicării anunțului. OLX o expune în feed (`created_time`) și o scriem
 * în textul rezultatului ca „Publicat: <ISO>”; alte portaluri o afișează ca
 * dată locală. Fără ea nu putem filtra anunțurile vechi/expirate.
 */
function extractPublishedAt(text: string): string | null {
  if (!text) return null;
  const iso = text.match(/Publicat:\s*([0-9]{4}-[0-9]{2}-[0-9]{2}(?:[T ][0-9:.+Z-]+)?)/i);
  if (iso) {
    const d = new Date(iso[1].replace(' ', 'T'));
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  const ro = text.match(/Publicat:?\s*(?:la\s*)?([0-9]{1,2})[.\/ -]([0-9]{1,2})[.\/ -]([0-9]{4})/i);
  if (ro) {
    const d = new Date(Number(ro[3]), Number(ro[2]) - 1, Number(ro[1]), 12);
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  if (/publicat/i.test(text) && /\b(astazi|astăzi|azi)\b/i.test(text)) {
    return new Date().toISOString();
  }
  return null;
}

function decodeBasicHtml(text: string): string {
  // Aceeași decodare ca la salvare (numeric, hex, dublu-codat), o definiție.
  return cleanCollectedText(text).replace(/\s+/g, ' ').trim();
}

/**
 * Direct portal searches often expose only a URL or a CSS-contaminated anchor.
 * For manual searches, read the real ad page so keyword/room/deal filters work
 * against its title and description instead of discarding a valid result.
 */
async function hydrateFreeResult(result: FreeResult): Promise<FreeResult> {
  const current = `${result.title || ''} ${result.markdown || ''} ${result.description || ''}`.trim();
  const sparse = current.length < 45 || /(?:listing|display:block|object-fit|aspect-ratio|width:100%)/i.test(current);
  if (!sparse) return result;

  const referer = (() => { try { return new URL(result.url).origin + '/'; } catch { return undefined; } })();
  // OLX blochează fetch-ul direct din datacenter (403) — mergem direct pe proxy
  // stealth, ca să nu pierdem un apel inutil, dar pe bugetul de „detail”.
  const isOlx = /(?:^|\.)olx\.ro$/i.test((() => { try { return new URL(result.url).hostname.replace(/^www\./, ''); } catch { return ''; } })());
  const { ok, html } = await fetchHtmlUnblockable(result.url, isOlx ? 12000 : 4000, referer, {
    alwaysProxy: isOlx,
    budget: isOlx ? 'detail' : undefined,
  });
  if (!ok || !html) return result;

  const pick = (patterns: RegExp[]): string => {
    for (const pattern of patterns) {
      const match = html.match(pattern);
      if (match?.[1]) return decodeBasicHtml(match[1].replace(/<[^>]+>/g, ' '));
    }
    return '';
  };
  const title = pick([
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
    /<title[^>]*>([\s\S]*?)<\/title>/i,
    /<h1[^>]*>([\s\S]*?)<\/h1>/i,
  ]);
  const description = pick([
    /<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["'](?:description|og:description)["']/i,
  ]);
  const jsonLdText = Array.from(html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi))
    .map((match) => match[1])
    .join(' ')
    .slice(0, 12000);
  const combined = `${title} ${description} ${decodeBasicHtml(jsonLdText)}`.trim().slice(0, 12000);
  return {
    ...result,
    title: title || result.title,
    description: description || result.description,
    markdown: combined || result.markdown,
  };
}

/**
 * Răspunsul JSON poate veni împachetat în HTML (unele proxy-uri îl randează
 * într-un `<pre>`), deci extragem primul obiect JSON valid.
 */
function parseJsonPayload(body: string): { data?: Record<string, unknown>[] } | null {
  const attempts: string[] = [];
  const trimmed = body.trim();
  attempts.push(trimmed);
  const pre = trimmed.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
  if (pre) attempts.push(decodeBasicHtml(pre[1]));
  const first = trimmed.indexOf('{"data"');
  if (first >= 0) attempts.push(trimmed.slice(first));
  for (const candidate of attempts) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') return parsed as { data?: Record<string, unknown>[] };
    } catch { /* încercăm următoarea variantă */ }
  }
  return null;
}

/**
 * OLX randează lista din JS, iar HTML-ul returnat de proxy conține doar anunțuri
 * recomandate (taxi, afaceri, cazare) — de aici „niciun anunț găsit”. Feed-ul
 * public folosit de propriul site OLX (`/api/v1/offers`) merge prin proxy și
 * întoarce date reale: titlu, descriere, preț, cameră, suprafață, etaj,
 * compartimentare, localitate și tipul vânzătorului. Un singur apel de proxy
 * per interogare, fără pagini de detaliu.
 */
async function olxApiSearch(query: string, max: number): Promise<FreeResult[]> {
  const clean = simplifyForFreeEngine(query, 6);
  if (!clean) return [];
  const intent = searchIntent(query);
  const terms = /timi[sș]oara/i.test(clean) ? clean : `${clean} timisoara`;
  const limit = Math.min(Math.max(max * 3, 20), 40);
  const fetchOffers = async (q: string): Promise<Record<string, unknown>[]> => {
    const apiUrl = `https://www.olx.ro/api/v1/offers/?offset=0&limit=${limit}` +
      `&query=${encodeURIComponent(q)}&sort_by=created_at%3Adesc`;
    const { ok, html } = await fetchHtmlUnblockable(apiUrl, 25000, 'https://www.olx.ro/', {
      alwaysProxy: true,
      budget: 'search',
      raw: true,
    });
    if (!ok || !html) return [];
    const payload = parseJsonPayload(html);
    if (!payload) {
      console.warn(JSON.stringify({ kind: 'olx_api_parse_failed', len: html.length, head: html.slice(0, 200) }));
      return [];
    }
    return Array.isArray(payload.data) ? payload.data : [];
  };
  let offers = await fetchOffers(terms);
  // Interogările lungi întorc des 0 rezultate: reîncercăm o dată cu o formă scurtă.
  if (!offers.length && !runState().apify.stopped) {
    const short = simplifyForFreeEngine(query, 3);
    const shortTerms = short ? (/timi[sș]oara/i.test(short) ? short : `${short} timisoara`) : '';
    if (shortTerms && shortTerms !== terms) offers = await fetchOffers(shortTerms);
  }
  const out: FreeResult[] = [];
  let skippedBusiness = 0;
  let skippedCategory = 0;

  for (const offer of offers) {
    if (out.length >= max) break;
    const url = typeof offer.url === 'string' ? offer.url : '';
    if (!url) continue;
    const category = offer.category as { type?: string } | undefined;
    // Cazarea în regim hotelier / alte categorii nu sunt anunțuri imobiliare.
    if (category?.type && category.type !== 'real_estate') { skippedCategory++; continue; }
    if (offer.business === true) { skippedBusiness++; tally('OLX', 'rejected', 'firma_sau_agentie'); continue; }
    const partner = offer.partner as { code?: string } | null | undefined;
    if (partner && typeof partner === 'object' && Object.keys(partner).length > 0) { skippedBusiness++; tally('OLX', 'rejected', 'firma_sau_agentie'); continue; }

    const title = typeof offer.title === 'string' ? offer.title : '';
    const rawDesc = typeof offer.description === 'string' ? offer.description : '';
    const description = decodeBasicHtml(rawDesc.replace(/<[^>]+>/g, ' ')).slice(0, 2000);

    const params = Array.isArray(offer.params) ? offer.params as Record<string, unknown>[] : [];
    const facts: string[] = [];
    for (const p of params) {
      const key = typeof p.key === 'string' ? p.key : '';
      const value = p.value as { label?: string; value?: number; currency?: string } | undefined;
      if (!value) continue;
      if (key === 'price') {
        const amount = typeof value.value === 'number' ? value.value : undefined;
        if (amount) facts.push(`Preț: ${amount} ${value.currency || ''}`.trim());
        else if (value.label) facts.push(`Preț: ${value.label}`);
        continue;
      }
      if (value.label) facts.push(`${typeof p.name === 'string' ? p.name : key}: ${value.label}`);
    }
    const location = offer.location as { city?: { name?: string }; district?: { name?: string } } | undefined;
    const city = location?.city?.name || '';
    const districtName = location?.district?.name || '';
    if (city) facts.push(`Localitate: ${city}${districtName ? `, ${districtName}` : ''}`);
    const user = offer.user as { company_name?: string; name?: string } | undefined;
    if (user?.company_name) facts.push(`Vânzător firmă: ${user.company_name}`);
    else if (user?.name) facts.push(`Vânzător persoană fizică: ${user.name}`);
    if (typeof offer.created_time === 'string') facts.push(`Publicat: ${offer.created_time}`);

    // Zona căutată: acceptăm Timișoara și localitățile din Timiș; restul nu are
    // legătură cu portofoliul nostru.
    const cityLow = city.toLowerCase();
    if (cityLow && !/timi/.test(cityLow) && !clean.toLowerCase().includes(cityLow)) continue;

    // Fotografiile din feed: `link` conține șabloane {width}/{height}; le
    // rezolvăm la o dimensiune utilă ca să apară în pagina de detalii din Admin.
    const photos = Array.isArray(offer.photos) ? offer.photos as Record<string, unknown>[] : [];
    const photoMd = photos
      .map((p) => (typeof p.link === 'string' ? p.link : ''))
      .filter(Boolean)
      .slice(0, 12)
      .map((link) => link.replace(/\{width\}/g, '1000').replace(/\{height\}/g, '750'))
      .map((link) => `![](${link})`)
      .join(' ');

    out.push({
      url,
      title,
      description,
      markdown: [title, description, facts.join(' · '), photoMd].filter(Boolean).join('\n'),
      ownerList: offer.business === false,
    });
  }

  const feed = runState().olxFeed;
  feed.offers += offers.length; feed.kept += out.length; feed.business += skippedBusiness;
  console.log(JSON.stringify({
    kind: 'olx_api_search', terms, offers: offers.length, kept: out.length,
    skippedBusiness, skippedCategory, rent: intent.rent,
  }));
  return out;
}

async function directOlxSearch(query: string, max: number): Promise<FreeResult[]> {
  // Prima opțiune: feed-ul oficial OLX (date complete, un singur apel proxy).
  const offersBefore = runState().olxFeed.offers;
  const viaApi = await olxApiSearch(query, max);
  if (viaApi.length > 0) return viaApi;
  if (runState().apify.stopped) return [];
  // API-ul a răspuns, dar toate ofertele erau firme/agenții (94% din volum):
  // rezerva HTML ar consuma buget proxy și ar eticheta rularea „Timeout”
  // deși Apify a reușit. Filtrul de vânzător privat pe API a fost respins
  // cu 400 de fluxul de oferte (notă veche din proiect), deci filtrăm aici,
  // pe câmpul business/partner, ca până acum.
  if (runState().olxFeed.offers > offersBefore) return [];
  const clean = simplifyForFreeEngine(query, 5);
  if (!clean) return [];
  const slug = clean.replace(/\s+/g, '-').toLowerCase();
  const intent = searchIntent(query);
  const transaction = intent.rent ? 'de-inchiriat' : 'de-vanzare';
  const category = intent.house ? 'case' : intent.land ? 'terenuri' : 'apartamente-garsoniere';
  // private_business=1 filtrează direct anunțurile proprietarilor (fără agenții)
  // Probăm 2 pattern-uri URL OLX (categorie imobiliare + cautare globală) ca să prindem mai multe rezultate.
  // Proxy-ul costă, deci mergem pe cel mai productiv URL mai întâi și ne oprim
  // imediat ce avem suficiente rezultate.
  // Doar persoane fizice (private) și cele mai noi anunțuri întâi.
  const OLX_FILTERS = 'search%5Bprivate_business%5D=private&search%5Border%5D=created_at:desc';
  const targetedUrl = `https://www.olx.ro/imobiliare/${category}-${transaction}/timisoara/q-${encodeURIComponent(slug)}/?${OLX_FILTERS}`;
  // Lista generică: rezervă când căutarea țintită nu a returnat aproape nimic.
  const genericUrl = `https://www.olx.ro/imobiliare/${category}-${transaction}/timisoara/?${OLX_FILTERS}`;
  const out: FreeResult[] = [];
  const seen = new Set<string>();
  const urls = [targetedUrl];
  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    if (out.length >= max) break;
    // OLX blochează datacenter-ul și randează lista din JS → mereu prin proxy.
    const { ok, html } = await fetchHtmlUnblockable(url, 5500, 'https://www.olx.ro/', {
      alwaysProxy: true,
      budget: 'search',
    });
    if (!ok || !html) continue;
    // Titluri din ancore + linkuri din payload-ul JSON (OLX randează din JS,
    // deci calea sigură e să luăm orice apariție de /d/oferta/, chiar escapată).
    const anchorTitles = new Map<string, string>();
    const anchorRe = /<a[^>]*href=["']((?:https?:\/\/www\.olx\.ro)?\\?\/d\\?\/oferta\\?\/[^"'\s]+)["'][^>]*>([\s\S]{0,600}?)<\/a>/gi;
    let am: RegExpExecArray | null;
    while ((am = anchorRe.exec(html))) {
      const path = am[1].replace(/\\\//g, '/').split(/[?#]/)[0];
      const href = path.startsWith('http') ? path : `https://www.olx.ro${path}`;
      const title = am[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX_CHARS);
      if (title && !anchorTitles.has(href)) anchorTitles.set(href, title);
    }

    const pathRe = /(?:https?:\/\/www\.olx\.ro)?\\?\/d\\?\/oferta\\?\/[A-Za-z0-9\-_%.]+/gi;
    const candidates: string[] = [];
    let pm: RegExpExecArray | null;
    while ((pm = pathRe.exec(html))) {
      const path = pm[0].replace(/\\\//g, '/');
      const href = path.startsWith('http') ? path : `https://www.olx.ro${path}`;
      if (!/\/d\/oferta\/[A-Za-z0-9\-_%.]+-ID[A-Za-z0-9]{4,}\.html?$/i.test(href)) continue;
      if (seen.has(href)) continue;
      seen.add(href);
      candidates.push(href);
    }

    for (const href of candidates) {
      if (out.length >= max) break;
      // Fără titlu în ancoră: folosim slugul anunțului, care conține deja
      // descrierea. Hidratarea ulterioară aduce datele reale.
      const slugTitle = decodeURIComponent(href.split('/d/oferta/')[1] || '')
        .replace(/\.html?$/i, '')
        .replace(/-[A-Za-z0-9]{6,}$/i, '')
        .replace(/-+/g, ' ')
        .trim();
      const finalTitle = anchorTitles.get(href) || slugTitle;
      if (finalTitle.length > 5) out.push({ url: href, title: finalTitle, markdown: finalTitle });
    }
    console.log(JSON.stringify({
      kind: 'olx_direct_page', url, found: out.length,
      candidates: candidates.length, anchors: anchorTitles.size, htmlLen: html.length,
    }));
    // Rezervă: doar dacă termenul țintit nu a adus nimic util.
    if (i === urls.length - 1 && out.length < 2 && canSpendProxy('search', url)) {
      if (url === targetedUrl) urls.push(genericUrl);
      // Ultima rezervă: toată categoria imobiliare Timișoara, doar proprietari.
      else if (url === genericUrl) urls.push('https://www.olx.ro/imobiliare/timisoara/?search%5Bprivate_business%5D=private&search%5Border%5D=created_at:desc');
    }
  }
  return out;
}

// ── Direct scrapers pentru portalele mari (fără Google/DDG intermediar) ────
async function directStoriaSearch(query: string, max: number): Promise<FreeResult[]> {
  const clean = simplifyForFreeEngine(query, 5);
  if (!clean) return [];
  const intent = searchIntent(query);
  const transaction = intent.rent ? 'inchiriere' : 'vanzare';
  const category = intent.house ? 'casa' : intent.land ? 'teren' : 'apartament';
  // ownerTypeSingleSelect=PRIVATE e un filtru moale (25 dec 2026:
  // 49/49 anunțuri noi Storia în 7 zile erau agenții, deși lista era
  // marcată „doar proprietari”): agențiile promovate rămân în pagină,
  // deci fiecare card e verificat în parseStoriaList după tipul
  // vânzătorului din datele paginii/eticheta cardului. Agenția nu mai
  // intră deloc și nu consumă plafonul; necunoscutul rămâne de
  // verificat (ownerReview), nu proprietar confirmat.
  // URL-ul direct ignoră zona/camerele din cuvântul-cheie, deci citim
  // pagina 1 plus o pagină rotită 2/3 (collectorPolicy), cu sloturi
  // rezervate paginii rotite la îmbinare.
  const pages = directSearchPages('Storia.ro', pageFromQuery(query));
  const perPage: FreeResult[][] = [];
  for (const page of pages) {
    const url = `https://www.storia.ro/ro/rezultate/${transaction}/${category}/timis/timisoara?ownerTypeSingleSelect=PRIVATE&viewType=listing${page > 1 ? `&page=${page}` : ''}`;
    const { ok, html } = await fetchHtmlUnblockable(url, 5500, 'https://www.storia.ro/', { budget: 'search' });
    if (!ok || !html) { perPage.push([]); continue; }
    const stats = { agencyRejected: 0, privateKept: 0, unknownKept: 0 };
    const out = parseStoriaList(html, max, new Set<string>(), stats);
    if (stats.agencyRejected > 0) tally('Storia.ro', 'rejected', 'firma_sau_agentie', stats.agencyRejected);
    console.log(JSON.stringify({ kind: 'storia_direct_page', page, kept: out.length, ...stats }));
    perPage.push(out);
  }
  return perPage.length > 1
    ? mergeRotatedPageResults(perPage[0], perPage[1], max)
    : (perPage[0] ?? []);
}

async function directImobiliareSearch(query: string, max: number, knownUrlKeys?: ReadonlySet<string>): Promise<FreeResult[]> {
  const clean = simplifyForFreeEngine(query, 5);
  if (!clean) return [];
  const intent = searchIntent(query);
  const transaction = intent.rent ? 'inchirieri' : 'vanzare';
  const category = intent.house ? 'case-vile' : intent.land ? 'terenuri' : 'apartamente';
  // O singură pagină per căutare, rotită 1-2-1-3 între rulări
  // (collectorPolicy.directSearchPages; „pagina N” explicit câștigă):
  // două pagini secvențiale prin proxy depășeau bugetul
  // de 42s al rulării și a doua murea pe buget, raportată ca timeout.
  // imobiliare.ro nu permite query params arbitrari pe URL public; folosim
  // categoriile + persoane-fizice. Gazdă blocată Cloudflare → direct pe
  // proxy, cu timeout realist pentru Firecrawl stealth.
  const page = directSearchPages('imobiliare.ro', pageFromQuery(query))[0];
  const url = imobiliareSearchUrl(transaction, category, page);
  const { ok, html } = await fetchHtmlUnblockable(url, 5500, 'https://www.imobiliare.ro/', {
    budget: 'search',
    proxyTimeoutMs: 30000,
  });
  if (!ok || !html) return [];
  // Pagina portalului are 30 de carduri, plafonul per căutare 15: parsăm
  // pagina întreagă și necunoscutele iau locurile plafonate
  // (prioritizeUnknownCards), altfel jumătatea a doua a fiecărei pagini
  // nu e văzută niciodată, iar cunoscutele promovate umplu fiecare lot
  // (zero adevărat la 18:00 și 22:00, 19 dec 2026).
  const pageCap = Math.max(max, Math.min(30, max * 2));
  const parsed = parseImobiliareList(html, pageCap);
  if (parsed.length === 0) {
    const found = parseImobiliareOfferLinks(html, pageCap);
    console.log(JSON.stringify({ kind: 'imobiliare_link_fallback', url, offers: found.length, len: html.length }));
    return prioritizeUnknownCards(found, knownUrlKeys ?? new Set(), max)
      .map((r) => ({ ...r, ownerList: true }));
  }
  return prioritizeUnknownCards(parsed, knownUrlKeys ?? new Set(), max)
    .map((r) => ({ ...r, ownerList: true }));
}

async function directPubli24Search(query: string, max: number): Promise<FreeResult[]> {
  const intent = searchIntent(query);
  // Structura actuală Publi24: /de-vanzare/ și /de-inchiriat/, filtrul de
  // proprietari este `?f=proprietar` (vechile `vanzari`/`inchirieri` dau 404).
  const transaction = intent.rent ? 'de-inchiriat' : 'de-vanzare';
  const category = intent.house ? 'case' : intent.land ? 'terenuri' : 'apartamente';
  const page = pageFromQuery(query);
  const urls = page > 1
    ? [`https://www.publi24.ro/anunturi/imobiliare/${transaction}/${category}/timis/timisoara/?f=proprietar&pag=${page}`]
    : [
      `https://www.publi24.ro/anunturi/imobiliare/${transaction}/${category}/timis/timisoara/?f=proprietar`,
      `https://www.publi24.ro/anunturi/imobiliare/timis/timisoara/?f=proprietar`,
    ];
  const out: FreeResult[] = [];
  const seen = new Set<string>();
  for (const url of urls) {
    if (out.length >= max) break;
    const { ok, html } = await fetchHtmlUnblockable(url, 6500, 'https://www.publi24.ro/', { budget: 'search' });
    if (!ok || !html) continue;
    for (const r of parsePubli24Cards(html)) {
      if (out.length >= max) break;
      pushUniqueResult(out, seen, r, max);
    }
  }
  return out.map((r) => ({ ...r, ownerList: true }));
}

/** Homezz.ro — fără filtru de proprietar în URL (25 dec 2026: 93/93
 * anunțuri noi în 7 zile erau agenții): tipul vânzătorului din datele
 * listei decide în parseHomezzList înainte de hidratare/telefon/scor.
 * Agenția nu intră și nu consumă plafonul; necunoscutul rămâne de
 * verificat (ownerReview), proprietarul confirmat e ownerList. */
async function directHomezzSearch(query: string, max: number): Promise<FreeResult[]> {
  const intent = searchIntent(query);
  const transaction = intent.rent ? 'inchiriere' : 'vanzare';
  const category = intent.house ? 'case-vile' : intent.land ? 'terenuri' : 'apartamente';
  const base = `https://homezz.ro/${transaction}-${category}/timisoara-tm`;
  const out: FreeResult[] = [];
  const seen = new Set<string>();
  for (const url of [base, `${base}?page=2`]) {
    if (out.length >= max) break;
    const { ok, html } = await fetchHtml(url, 5500, 'https://homezz.ro/');
    if (!ok || !html) continue;
    const stats = { agencyRejected: 0, privateKept: 0, unknownKept: 0 };
    out.push(...parseHomezzList(html, max - out.length, seen, stats));
    if (stats.agencyRejected > 0) tally('Homezz.ro', 'rejected', 'firma_sau_agentie', stats.agencyRejected);
    console.log(JSON.stringify({ kind: 'homezz_direct_page', url, kept: out.length, ...stats }));
  }
  return out;
}

/** Anuntul.ro — lista pe județ/oraș; ?q=timisoara prindea mai ales Bd. Timișoara din București (diagnostic 16 dec 2026: 0 noi, aceleași carduri). */
async function directAnuntulSearch(_query: string, max: number, knownUrlKeys?: ReadonlySet<string>): Promise<FreeResult[]> {
  // Ambele tranzacții la fiecare rulare (diagnostic 23 dec 2026): o
  // singură tranzacție per cuvânt-cheie + amânarea celei de-a doua
  // căutări peste bugetul moale făceau vânzările și închirierile să
  // alterneze. Bazinul orașului e mic (19 vânzări + 15 închirieri
  // live), ambele pagini încap într-o căutare directă, fără proxy.
  // Citirile merg în paralel, ca a doua pagină să nu consume bugetul.
  const readPage = async (url: string): Promise<FreeResult[]> => {
    const parse = async (): Promise<{ cards: FreeResult[]; len: number }> => {
      const { ok, html } = await fetchHtml(url, 5500, 'https://www.anuntul.ro/');
      if (!ok || !html) return { cards: [], len: 0 };
      // Pagina întreagă, necunoscutele întâi (diagnostic 20 dec 2026, ca la
      // imobiliare.ro): plafonul tăia pagina la cardurile cunoscute din vârf
      // (19 carduri, 16 cunoscute, 0 noi), jumătatea de jos nu era văzută.
      const cards = parseAnuntulList(html, Math.max(max * 3, 45))
        .map((r) => ({ ...r, ownerReview: true }));
      return { cards, len: html.length };
    };
    const first = await parse();
    // Citire parțială (diagnostic 23 dec 2026): trei rulări au parsat
    // exact 1 card dintr-o pagină de 15–19, fără eroare de fetch —
    // pagină trunchiată/de provocare acceptată ca ok. O reîncercare
    // directă gratuită, câștigă parsarea mai plină; dacă rămâne
    // parțială, se loghează explicit, nu trece drept zero adevărat.
    if (!shouldRetryAnuntulRead(first.cards.length)) return first.cards;
    const retry = await parse();
    const best = retry.cards.length > first.cards.length ? retry : first;
    console.warn(JSON.stringify({
      kind: 'anuntul_partial_read', url,
      first_cards: first.cards.length, retry_cards: retry.cards.length,
      first_len: first.len, retry_len: retry.len,
    }));
    return best.cards;
  };
  const pages = await Promise.all(anuntulSearchUrls().map(readPage));
  // URL-urile alternează vânzare/închiriere; grupăm pe tranzacție ca
  // necunoscutele să rămână intercalate, fără ca o listă să le taie.
  const sale = pages.filter((_, i) => i % 2 === 0).flat();
  const rent = pages.filter((_, i) => i % 2 === 1).flat();
  return mergeAnuntulCards(sale, rent, knownUrlKeys ?? new Set(), max);
}

/** Generic portal scraper: listă de URL-uri + regex pentru linkul de anunț. */
async function directGenericPortal(
  urls: string[],
  adRe: RegExp,
  origin: string,
  referer: string,
  max: number,
): Promise<FreeResult[]> {
  const out: FreeResult[] = [];
  const seen = new Set<string>();
  for (const url of urls) {
    if (out.length >= max) break;
    const { ok, html } = await fetchHtml(url, 5500, referer);
    if (!ok || !html) continue;
    const re = new RegExp(adRe.source, 'gi');
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) && out.length < max) {
      const raw = m[1];
      const href = raw.startsWith('http') ? raw : `${origin}${raw.startsWith('/') ? '' : '/'}${raw}`;
      const title = decodeBasicHtml(
        m[2]?.match(/title="([^"]+)"/i)?.[1] ||
        m[2]?.match(/alt="([^"]+)"/i)?.[1] ||
        (m[3] ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      ).slice(0, TITLE_MAX_CHARS);
      if (title.length > 8) pushUniqueResult(out, seen, { url: href, title, markdown: title }, max);
    }
  }
  return out;
}

/** BursaImobiliara.ro — portal regional cu anunțuri de proprietari. */
async function directBursaSearch(query: string, max: number): Promise<FreeResult[]> {
  const intent = searchIntent(query);
  const transaction = intent.rent ? 'inchirieri' : 'vanzari';
  const category = intent.house ? 'case' : intent.land ? 'terenuri' : 'apartamente';
  return directGenericPortal(
    [
      `https://www.bursaimobiliara.ro/${transaction}-${category}/timis/timisoara`,
      `https://www.bursaimobiliara.ro/anunturi/${transaction}/${category}/timisoara`,
    ],
    /<a[^>]+href="((?:https?:\/\/(?:www\.)?bursaimobiliara\.ro)?\/[^"#?]*(?:anunt|oferta|id-\d+)[^"#?]*)"([^>]*)>([\s\S]{0,700}?)<\/a>/,
    'https://www.bursaimobiliara.ro',
    'https://www.bursaimobiliara.ro/',
    max,
  );
}

/** Anunturi-Imobiliare.ro — agregator cu secțiune dedicată proprietarilor. */
async function directAnunturiImobiliareSearch(query: string, max: number): Promise<FreeResult[]> {
  const intent = searchIntent(query);
  const transaction = intent.rent ? 'de-inchiriat' : 'de-vanzare';
  const category = intent.house ? 'case' : intent.land ? 'terenuri' : 'apartamente';
  return directGenericPortal(
    [
      `https://www.anunturi-imobiliare.ro/${category}-${transaction}/timisoara`,
      `https://www.anunturi-imobiliare.ro/anunturi/${category}/${transaction}/timis/timisoara`,
    ],
    /<a[^>]+href="((?:https?:\/\/(?:www\.)?anunturi-imobiliare\.ro)?\/[^"#?]*(?:anunt|oferta|\d{5,})[^"#?]*)"([^>]*)>([\s\S]{0,700}?)<\/a>/,
    'https://www.anunturi-imobiliare.ro',
    'https://www.anunturi-imobiliare.ro/',
    max,
  );
}

/** Tocmai.ro — mică publicitate cu multe anunțuri de la persoane fizice. */
async function directTocmaiSearch(query: string, max: number): Promise<FreeResult[]> {
  const intent = searchIntent(query);
  const transaction = intent.rent ? 'de-inchiriat' : 'de-vanzare';
  const category = intent.house ? 'case-vile' : intent.land ? 'terenuri' : 'apartamente-de-vanzare';
  return directGenericPortal(
    [
      `https://www.tocmai.ro/imobiliare/${category}/timis/timisoara`,
      `https://www.tocmai.ro/imobiliare-${transaction}/timisoara`,
    ],
    /<a[^>]+href="((?:https?:\/\/(?:www\.)?tocmai\.ro)?\/[^"#?]*(?:anunt|\d{5,})[^"#?]*)"([^>]*)>([\s\S]{0,700}?)<\/a>/,
    'https://www.tocmai.ro',
    'https://www.tocmai.ro/',
    max,
  );
}


async function duckduckgoSearch(query: string, max: number): Promise<FreeResult[]> {
  const simple = simplifyForWebEngine(query, 6) || query;
  const { ok, html } = await fetchHtml(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(simple)}`, 6500);
  if (!ok || !html) return [];
  const out: FreeResult[] = [];
  const seen = new Set<string>();
  const re = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    let href = m[1];
    const wrap = href.match(/[?&]uddg=([^&]+)/);
    if (wrap) { try { href = decodeURIComponent(wrap[1]); } catch { /* keep */ } }
    if (seen.has(href) || !/^https?:\/\//i.test(href)) continue;
    seen.add(href);
    const title = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    out.push({ url: href, title, markdown: title });
  }
  return out;
}

async function bingSearch(query: string, max: number): Promise<FreeResult[]> {
  const simple = simplifyForWebEngine(query, 6) || query;
  const { ok, html } = await fetchHtml(`https://www.bing.com/search?q=${encodeURIComponent(simple)}&setlang=ro&cc=RO`, 6500);
  if (!ok || !html) return [];
  const out: FreeResult[] = [];
  const seen = new Set<string>();
  const re = /<li[^>]*class="b_algo"[^>]*>[\s\S]*?<h2[^>]*><a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    const href = m[1];
    if (seen.has(href) || !/^https?:\/\//i.test(href)) continue;
    seen.add(href);
    const title = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    out.push({ url: href, title, markdown: title });
  }
  return out;
}

export interface EngineStat { hits: number; urls: number; ms: number; errors: number; blocked: number }
export type EngineStats = Record<'olx_direct' | 'duckduckgo' | 'bing' | 'firecrawl', EngineStat>;
export interface BlockedAlert { platform: string; engine: string; reason: string; keyword: string }

export function emptyEngineStats(): EngineStats {
  return {
    olx_direct: { hits: 0, urls: 0, ms: 0, errors: 0, blocked: 0 },
    duckduckgo: { hits: 0, urls: 0, ms: 0, errors: 0, blocked: 0 },
    bing: { hits: 0, urls: 0, ms: 0, errors: 0, blocked: 0 },
    firecrawl: { hits: 0, urls: 0, ms: 0, errors: 0, blocked: 0 },
  };
}

async function freeSearchWithRetry(
  platform: string, query: string, maxResults: number,
  opts: {
    logger?: (ev: Record<string, unknown>) => void;
    stats?: EngineStats;
    blockedAlerts?: BlockedAlert[];
    skipBing?: boolean;  // circuit-breaker: caller disables Bing after N consecutive empties
    knownUrlKeys?: ReadonlySet<string>;  // already-known listings, so unknown cards take capped slots
  } = {},
): Promise<FcSearchOutcome> {
  const domain = platformToDomain(platform, query);
  // Căutările ad-hoc trimit platforma separat, fără operator `site:` în text.
  // Fără această ancoră, DDG/Bing întorc rezultate din tot web-ul, apoi filtrul
  // de domeniu le elimină aproape pe toate.
  const webQuery = domain && !/\bsite:/i.test(query) ? `${query} site:${domain}` : query;
  const aggregated: FreeResult[] = [];
  const seen = new Set<string>();
  const pushAll = (arr: FreeResult[]) => {
    for (const r of arr) { if (r.url && !seen.has(r.url)) { seen.add(r.url); aggregated.push(r); } }
  };
  const stats = opts.stats;
  const blocked = opts.blockedAlerts;
  const kwShort = query.slice(0, 80);

  let attempts = 0;
  let primarySource: FcSearchOutcome['source'] = 'none';

  // ── Direct portal scrapers (no Google intermediary). Mapăm domeniul → scraperul potrivit.
  const directScrapers: { name: string; key: keyof EngineStats; match: (d: string) => boolean; run: () => Promise<FreeResult[]> }[] = [
    { name: 'olx_direct',         key: 'olx_direct', match: (d) => d.includes('olx.ro'),        run: () => directOlxSearch(query, maxResults) },
    { name: 'storia_direct',      key: 'olx_direct', match: (d) => d.includes('storia.ro'),     run: () => directStoriaSearch(query, maxResults) },
    // ordinea contează: `anunturi-imobiliare.ro` conține „imobiliare.ro”
    { name: 'anunturi_imob_direct', key: 'olx_direct', match: (d) => d.includes('anunturi-imobiliare.ro'), run: () => directAnunturiImobiliareSearch(query, maxResults) },
    { name: 'imobiliare_direct',  key: 'olx_direct', match: (d) => d.includes('imobiliare.ro'), run: () => directImobiliareSearch(query, maxResults, opts.knownUrlKeys) },
    { name: 'publi24_direct',     key: 'olx_direct', match: (d) => d.includes('publi24.ro'),    run: () => directPubli24Search(query, maxResults) },
    { name: 'homezz_direct',      key: 'olx_direct', match: (d) => d.includes('homezz.ro'),     run: () => directHomezzSearch(query, maxResults) },
    { name: 'anuntul_direct',     key: 'olx_direct', match: (d) => d.includes('anuntul.ro'),    run: () => directAnuntulSearch(query, maxResults, opts.knownUrlKeys) },
    { name: 'bursa_direct',       key: 'olx_direct', match: (d) => d.includes('bursaimobiliara.ro'), run: () => directBursaSearch(query, maxResults) },
    { name: 'tocmai_direct',      key: 'olx_direct', match: (d) => d.includes('tocmai.ro'),     run: () => directTocmaiSearch(query, maxResults) },
  ];
  const directHit = domain ? directScrapers.find((s) => s.match(domain)) : null;
  if (directHit) {
    attempts++;
    const t0 = Date.now();
    try {
      const direct = await directHit.run();
      const dt = Date.now() - t0;
      if (stats) { stats.olx_direct.hits++; stats.olx_direct.ms += dt; stats.olx_direct.urls += direct.length; }
      opts.logger?.({ kind: `free_${directHit.name}`, platform, results: direct.length, ms: dt });
      const rep = (runState().platformReport[platform] ??= { searches: 0, cards: 0, failures: 0, last_error: null });
      rep.searches++; rep.cards += direct.length;
      if (direct.length > 0) { pushAll(direct); primarySource = 'free_direct'; }
      else {
        const reason = describePlatformFailure(platform, domain ? runState().lastFetch[domain.split('/')[0]] : undefined);
        rep.failures++; rep.last_error = reason;
        console.warn(JSON.stringify({ kind: 'platform_failed', platform, reason, keyword: kwShort }));
        if (stats) stats.olx_direct.blocked++;
        blocked?.push({ platform, engine: directHit.name, reason, keyword: kwShort });
      }
    } catch (e) {
      const rep = (runState().platformReport[platform] ??= { searches: 0, cards: 0, failures: 0, last_error: null });
      rep.searches++; rep.failures++; rep.last_error = `${platform}: ${(e as Error).message}`;
      if (stats) { stats.olx_direct.hits++; stats.olx_direct.errors++; stats.olx_direct.ms += Date.now() - t0; }
      opts.logger?.({ kind: `free_${directHit.name}_error`, platform, message: (e as Error).message });
    }
  }

  if (aggregated.length < maxResults) {
    attempts++;
    const t0 = Date.now();
    try {
      const ddg = await duckduckgoSearch(webQuery, maxResults);
      const dt = Date.now() - t0;
      if (stats) { stats.duckduckgo.hits++; stats.duckduckgo.ms += dt; stats.duckduckgo.urls += ddg.length; }
      opts.logger?.({ kind: 'free_ddg', platform, results: ddg.length, ms: dt });
      pushAll(ddg);
      if (primarySource === 'none' && ddg.length > 0) primarySource = 'fallback_duckduckgo';
      else if (ddg.length === 0 && stats && blocked) {
        stats.duckduckgo.blocked++;
      }
    } catch (e) {
      if (stats) { stats.duckduckgo.hits++; stats.duckduckgo.errors++; stats.duckduckgo.ms += Date.now() - t0; }
      opts.logger?.({ kind: 'free_ddg_error', platform, message: (e as Error).message });
    }
  }

  if (!opts.skipBing && aggregated.length < Math.min(3, maxResults)) {
    attempts++;
    const t0 = Date.now();
    try {
      const bing = await bingSearch(webQuery, maxResults);
      const dt = Date.now() - t0;
      if (stats) { stats.bing.hits++; stats.bing.ms += dt; stats.bing.urls += bing.length; }
      opts.logger?.({ kind: 'free_bing', platform, results: bing.length, ms: dt });
      pushAll(bing);
      if (primarySource === 'none' && bing.length > 0) primarySource = 'fallback_bing';
      else if (bing.length === 0 && stats) { stats.bing.blocked++; }
    } catch (e) {
      if (stats) { stats.bing.hits++; stats.bing.errors++; stats.bing.ms += Date.now() - t0; }
      opts.logger?.({ kind: 'free_bing_error', platform, message: (e as Error).message });
    }
  }

  let filtered = aggregated;
  if (domain) {
    const host = domain.split('/')[0];
    const matches = aggregated.filter((r) => {
      try { return new URL(r.url).hostname.toLowerCase().endsWith(host); } catch { return false; }
    });
    if (matches.length > 0) filtered = matches;
  }

  return {
    ok: filtered.length > 0,
    results: filtered.slice(0, maxResults),
    attempts,
    source: filtered.length > 0 ? primarySource : 'none',
    errorMessage: filtered.length === 0 ? 'no results across free engines (ddg/bing/olx-direct)' : undefined,
  };
}

async function freeHydratePhoneFromUrl(url: string): Promise<string | null> {
  const d = await freeHydrateDetailsFromUrl(url);
  return d.phone;
}

/**
 * O singură deschidere a paginii reale a anunțului din care luăm telefon,
 * preț, suprafață și textul pe care îl folosim pentru zonă. Fără asta multe
 * anunțuri rămâneau fără preț și fără zonă (doar număr în raport).
 */
async function freeHydrateDetailsFromUrl(url: string): Promise<{
  phone: string | null; price: number | null; currency: string; size: number | null;
  rooms: number | null; text: string | null;
}> {
  const empty = { phone: null, price: null, currency: 'EUR', size: null, rooms: null, text: null };
  try {
    const referer = (() => { try { return new URL(url).origin + '/'; } catch { return undefined; } })();
    const { ok, html } = await fetchHtmlUnblockable(url, 4500, referer, { budget: 'detail', proxyTimeoutMs: 20000 });
    if (!ok || !html) return empty;
    const phones = extractPhonesFromPayload('', html, html, null);
    // Pozele din pagina de detaliu (og:image + <img>) intră ca markdown,
    // ca extractFromMarkdown să le salveze în images.
    const gallery = url.includes('publi24.ro') ? extractPubli24GalleryImages(html) : [];
    const imgs = [...new Set([
      ...gallery,
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1],
      ...[...html.matchAll(/<img[^>]+(?:data-src|src)=["'](https?:\/\/[^"']+\.(?:jpe?g|png|webp)[^"']*)["']/gi)].map((x) => x[1]),
    ].filter((x): x is string => !!x))].slice(0, 8).map((u) => `![](${u})`).join(' ');
    const text = `${htmlToText(html).substring(0, 6000)}\n${imgs}`;
    const ex = extractFromMarkdown(text, '', url);
    // Serialized payload fields survive where visible text does not
    // (imobiliare.ro detail pages keep price/surface/phone in JSON).
    const facts = parseDetailFacts(html);
    const factImgs = facts.images.filter((u) => !imgs.includes(u)).map((u) => `![](${u})`).join(' ');
    return {
      phone: phones[0] ?? facts.phone,
      price: ex.price ?? facts.price,
      currency: ex.price ? ex.currency : facts.currency,
      size: ex.size ?? facts.size,
      rooms: ex.rooms ?? facts.rooms,
      text: factImgs ? `${text}\n${factImgs}` : text,
    };
  } catch { return empty; }
}

/** HTML → text simplu, suficient pentru regex de preț / suprafață / zonă. */
function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

// ────────────────────────────────────────────────────────────────────────────
// Firecrawl search with exponential backoff + basic DuckDuckGo fallback.
// Opt-in only via SCRAPER_USE_FIRECRAWL=true. Retries only on transient
// signals (network/408/429/5xx); hard errors (401/402/400) return immediately.
// ────────────────────────────────────────────────────────────────────────────
const TRANSIENT_HTTP = new Set([408, 425, 429, 500, 502, 503, 504]);

interface FcSearchResult { url: string; title?: string; markdown?: string; description?: string }
interface FcSearchOutcome {
  ok: boolean;
  results: FcSearchResult[];
  /** 404/410 = retired endpoint: infrastructure failure, never a zero-result keyword. */
  infraFailure?: boolean;
  status?: number;
  errorBody?: string;
  errorMessage?: string;
  attempts: number;
  source: 'firecrawl' | 'fallback_duckduckgo' | 'fallback_bing' | 'free_direct' | 'none';
}

async function firecrawlSearchOnce(query: string, key: string, maxResults: number, timeoutMs = 35000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await firecrawlFetch(FIRECRAWL_SEARCH_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildFirecrawlSearchBody(query, maxResults, true)),
    });
    return resp;
  } finally { clearTimeout(timer); }
}

async function basicFallbackSearch(query: string, maxResults: number): Promise<FcSearchResult[]> {
  // DuckDuckGo HTML endpoint — no JS, no API key. Best-effort: returns plain URLs/titles.
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    const resp = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
        'Accept-Language': 'ro-RO,ro;q=0.9,en;q=0.5',
      },
    });
    clearTimeout(t);
    if (!resp.ok) return [];
    const html = await resp.text();
    const out: FcSearchResult[] = [];
    // Capture result anchors: <a class="result__a" href="...">Title</a>
    const re = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) && out.length < maxResults) {
      let href = m[1];
      // DuckDuckGo wraps in /l/?uddg=ENCODED
      const wrap = href.match(/[?&]uddg=([^&]+)/);
      if (wrap) { try { href = decodeURIComponent(wrap[1]); } catch { /* keep */ } }
      const title = m[2].replace(/<[^>]+>/g, '').trim();
      if (/^https?:\/\//i.test(href)) out.push({ url: href, title, markdown: title });
    }
    return out;
  } catch (e) {
    console.warn(JSON.stringify({ kind: 'fallback_search_error', message: (e as Error).message }));
    return [];
  }
}

async function firecrawlSearchWithRetry(
  query: string, key: string, maxResults: number,
  opts: { maxAttempts?: number; timeoutMs?: number; logger?: (ev: Record<string, unknown>) => void } = {},
): Promise<FcSearchOutcome> {
  const maxAttempts = opts.maxAttempts ?? 3;
  const timeoutMs = opts.timeoutMs ?? 35000;
  let lastStatus: number | undefined;
  let lastBody = '';
  let lastMsg = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const resp = await firecrawlSearchOnce(query, key, maxResults, timeoutMs);
      lastStatus = resp.status;
      if (resp.ok) {
        const json = await resp.json().catch(() => ({}));
        return {
          ok: true,
          results: extractFirecrawlSearchResults(json) as FcSearchResult[],
          attempts: attempt,
          source: 'firecrawl',
        };
      }
      lastBody = await resp.text().catch(() => '');
      lastMsg = `Firecrawl HTTP ${resp.status}`;
      opts.logger?.({ kind: 'firecrawl_attempt_failed', attempt, status: resp.status, body: lastBody.slice(0, 200), query: query.slice(0, 120) });
      // Hard failures — break immediately, hand off to fallback / surface error
      if (!TRANSIENT_HTTP.has(resp.status)) break;
    } catch (e) {
      lastMsg = (e as Error)?.message || String(e);
      opts.logger?.({ kind: 'firecrawl_attempt_exception', attempt, message: lastMsg, query: query.slice(0, 120) });
      // network / abort — treat as transient
    }
    if (attempt < maxAttempts) {
      const delay = Math.min(9000, 1000 * Math.pow(3, attempt - 1)) + Math.floor(Math.random() * 250);
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  // Attempt fallback when Firecrawl is fully unusable (key/quota/persistent
  // failure, or a retired endpoint: infrastructure failure, not a keyword with
  // zero results — it must never inflate consecutive_zero).
  const infraFailure = isRetiredFirecrawlEndpoint(lastStatus);
  const shouldFallback = lastStatus === 401 || lastStatus === 402 || lastStatus === undefined ||
    infraFailure ||
    (typeof lastStatus === 'number' && TRANSIENT_HTTP.has(lastStatus));
  if (shouldFallback) {
    opts.logger?.({ kind: 'firecrawl_fallback_invoked', last_status: lastStatus, query: query.slice(0, 120) });
    const fallback = await basicFallbackSearch(query, maxResults);
    if (fallback.length > 0) {
      return { ok: true, results: fallback, attempts: maxAttempts, source: 'fallback_duckduckgo', status: lastStatus, errorMessage: lastMsg, infraFailure };
    }
  }

  return {
    ok: false, results: [], attempts: maxAttempts, source: 'none',
    status: lastStatus, errorBody: lastBody, errorMessage: lastMsg, infraFailure,
  };
}

async function scrapePhoneHydrationOnce(url: string, firecrawlKey: string, mode: 'js' | 'native'): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), mode === 'native' ? 7000 : 9000);
  try {
    const res = await firecrawlFetch('https://api.firecrawl.dev/v2/scrape', {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${firecrawlKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        formats: ['markdown', 'html', 'rawHtml'],
        onlyMainContent: false,
        waitFor: mode === 'native' ? 1200 : 1800,
        timeout: mode === 'native' ? 6500 : 8500,
        maxAge: 0,
        proxy: 'stealth',
        actions: buildPhoneHydrationActions(url, mode),
        location: { country: 'RO', languages: ['ro'] },
        headers: {
          'User-Agent': PHONE_HYDRATION_USER_AGENT,
          'Accept-Language': 'ro-RO,ro;q=0.9,en;q=0.5',
        },
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      console.warn(`Phone hydration ${mode} failed for ${url}: ${data?.error || res.status}`);
      return [];
    }
    const { markdown, html, rawHtml } = normalizeFirecrawlDoc(data);
    return extractPhonesFromPayload(markdown, html, rawHtml, data);
  } catch (e) {
    console.warn(`Phone hydration ${mode} exception for ${url}:`, e instanceof Error ? e.message : String(e));
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function hydratePhoneFromListingUrl(url: string, firecrawlKey: string): Promise<string | null> {
  for (const mode of ['js', 'native'] as const) {
    const phones = await scrapePhoneHydrationOnce(url, firecrawlKey, mode);
    if (phones.length > 0) return phones[0];
  }
  return null;
}

function extractUrlDomain(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return String(rawUrl).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '') || null;
  }
}

const OWNER_SIGNALS = [
  'proprietar', 'direct proprietar', 'de la proprietar',
  'fara intermediar', 'persoana privata', 'persoană privată',
  'privat', 'privati', 'privați', 'persoana fizica', 'persoană fizică', 'persoane fizice',
];

const AGENCY_SIGNALS = [
  'agentie imobiliara', 'agenție imobiliară', 'agent imobiliar', 'consultant imobiliar',
  'broker imobiliar', 'brokeraj imobiliar', 'reprezentant vanzari', 'reprezentant vânzări',
  'comision agentie', 'comision agenție', 'comision cumparator', 'comision cumpărător',
  'imobiliare srl', 'real estate srl',
];

const MARKETPLACE_DOMAINS = new Set([
  'olx.ro', 'www.olx.ro', 'storia.ro', 'www.storia.ro', 'imobiliare.ro', 'www.imobiliare.ro',
  'publi24.ro', 'www.publi24.ro', 'bursaimobiliara.ro', 'www.bursaimobiliara.ro',
  'homezz.ro', 'www.homezz.ro', 'anuntul.ro', 'www.anuntul.ro',
  'anunturi-imobiliare.ro', 'www.anunturi-imobiliare.ro',
  'tocmai.ro', 'www.tocmai.ro',
]);

const GENERIC_LISTING_TITLE_SIGNALS = [
  'anunturi gratuite', 'anunturi imobiliare', 'anunturi olx', 'imobiliare olx',
  'second hand si noi', 'apartamente de vanzare in', 'apartamente de vânzare în',
  'apartamente 1 camera de', 'apartamente 1 cameră de', 'apartamente 2 camere de',
  'apartamente 3 camere de', 'apartamente 4 camere de',
  'apartamente noi de vanzare', 'apartamente noi de vânzare', 'apartamente de inchiriat',
  'apartamente de închiriat', 'garsoniere de vanzare', 'garsoniere de vânzare',
  'proprietati noi', 'proprietăți noi', 'pagina ', 'rezultate vanzare', 'rezultate vânzare',
  'wikipedia', 'archives', 'tag:', '- forum', 'pdf', '[pdf]', 'hotararea', 'hcl ',
  'descopera ofertele', 'descoperă ofertele', 'apartamente de vanzare in zona', 'apartamente de vânzare în zona',
  'lista de', 'arhiva', 'top ', 'guide', 'ghid ', 'știri', 'stiri ', 'news',
];

// Domains that NEVER contain individual real-estate offers — instant reject.
const FORBIDDEN_DOMAINS = [
  'wikipedia.org', 'wikimedia.org',
  // News / blogs / portals (no individual ads)
  'tion.ro', 'libertatea.ro', 'opiniatimisoarei.ro', 'ziuadevest.ro',
  'stiridetimisoara.ro', 'tucamaria.ro', 'pressalert.ro', 'renasterea.ro',
  'banatulazi.ro', 'expressdebanat.ro', 'timisplus.ro', 'expressdetimisoara.ro',
  'agerpres.ro', 'digi24.ro', 'adevarul.ro', 'gandul.ro', 'hotnews.ro',
  'g4media.ro', 'mediafax.ro', 'prahova-online.ro', 'monitorulexpres.ro',
  // Official / institutional
  'hcl.civicul.ro', 'civicul.ro', 'gov.ro', 'just.ro', 'monitoruloficial.ro',
  'primariatm.ro', 'cjtimis.ro', 'hub.imobiliare.ro',
  // Generic aggregators / SEO spam / dating spam
  'casaldaritanatura.pt', 'flatspotter.com', 'timisoreni.ro',
  'saint-gobain.ro', 'infinity-skyline.ro', 'ateneo.ro',
  // Facebook group / marketplace INDEX pages (individual posts have /posts/ or /permalink/)
  // We allow /marketplace/item/ and /groups/*/posts/ but block index/landing pages
];

function isGenericSearchPage(url: string | null | undefined, title: string | null | undefined): boolean {
  const rawUrl = String(url || '');
  const u = rawUrl.toLowerCase().split('?')[0];
  const t = removeDiacritics(String(title || '').toLowerCase());

  // 0a. Auction/category pages (imobiliare.ro/licitatii/… and generic
  // „Executări silite în Județul …" titles) list many properties and
  // are never one seller's listing — reject before the individual-ad
  // allow below, even if a slug under /licitatii/ carries a numeric id.
  if (isAuctionCategoryPage(rawUrl, title)) return true;

  // 0. Reject by file extension (PDFs, docs, archives are never live ads)
  if (/\.(pdf|docx?|xlsx?|zip|rar)(\?|$)/i.test(u)) return true;

  // 1. Reject forbidden domains outright
  const host = extractUrlDomain(rawUrl) || '';
  if (FORBIDDEN_DOMAINS.some((d) => host === d || host.endsWith('.' + d))) return true;
  if (/imobiliare\.ro\/imoexpert\//i.test(u)) return true;

  // 2. Facebook group/marketplace INDEX (no specific post/item ID) → reject
  if (/facebook\.com\/(groups\/\d+\/?$|marketplace\/\d+\/?$|marketplace\/[a-z]+\/?$)/i.test(u)) return true;
  if (/facebook\.com\/groups\/[^/]+\/?$/i.test(u)) return true;
  if (/facebook\.com\/marketplace\/[^/]+\/(propertyforsale|propertyforrent)\/?$/i.test(u)) return true;

  // 2b. OLX: doar anunțuri individuale /d/oferta/<slug>-ID<cod>.html; orice altă pagină OLX (căutare, categorie, rezultate) → respinsă
  if (/olx\.ro/i.test(u) && !/olx\.ro\/d\/oferta\/[a-z0-9\-_%.]+-id[a-z0-9]{4,}\.html?(?:[?#]|$)/i.test(u)) return true;

  // 3. Allow recognized individual-ad URL patterns
  const isIndividualAd =
    u.includes('/d/oferta/') ||
    /storia\.ro\/ro\/oferta\//.test(u) ||
    /imobiliare\.ro\/oferta[/-]/.test(u) ||
    // imobiliare.ro: doar anunț real (slug cu ID numeric la final), nu pagini de listare pe zonă
    /imobiliare\.ro\/[^?#]*-\d{6,}(?:[/?#]|$)/i.test(rawUrl) ||
    /publi24\.ro\/anunturi\/[^?#]+\/anunt\/[^?#]+\.html(?:[/?#]|$)/i.test(rawUrl) ||
    /bursaimobiliara\.ro\/.+\/[a-z0-9-]+-\d+\.html/.test(u) ||
    /homezz\.ro\/[a-z0-9-]+-\d{5,}\.html(?:[/?#]|$)/i.test(rawUrl) ||
    /anuntul\.ro\/anunt-(?:vanzare|inchiriere)-[a-z0-9-]+/i.test(u) ||
    /anunturi-imobiliare\.ro\/.+-\d{5,}(?:[/?#]|$)/i.test(rawUrl) ||
    /tocmai\.ro\/.+\/\d{5,}(?:[/?#]|$)/i.test(rawUrl) ||
    /lajumate\.ro\/ad\//.test(u) ||
    /facebook\.com\/marketplace\/item\/\d+/i.test(u) ||
    /facebook\.com\/groups\/[^/]+\/(posts|permalink)\/\d+/i.test(u);
  if (isIndividualAd) return false;

  // Known real-estate portals are allowed only when the URL is an actual offer.
  // This blocks editorial/hub/category pages that search engines return for the
  // same keywords and were polluting the import queue as fake "listings".
  if ([...MARKETPLACE_DOMAINS].some((d) => host === d || host.endsWith('.' + d))) return true;

  // 4. Reject only when URL/title *actively* signals a category/search page.
  //    (Previously we default-rejected any unknown-shape URL — that killed
  //    ~50% of real leads from small platforms & FB posts. Owner-signal +
  //    phone hydration downstream will filter false-positives.)
  const hasCategoryShape =
    u.includes('/q-') || /\/q-[^/]+\/?$/.test(u) ||
    /olx\.ro\/imobiliare(\/|$)/.test(u) ||
    /imobiliare\.ro\/(vanzare|inchirieri)-[^/]+\/?$/.test(u) ||
    /storia\.ro\/ro\/rezultate\//.test(u) ||
    /imoradar24\.ro\/(apartamente|garsoniere|case|terenuri)-de-(vanzare|inchiriat)\//.test(u) ||
    /renaissanceestate\.ro\/apartamente-de-vanzare\//.test(u) ||
    (/\/(apartamente|garsoniere|case)-de-(vanzare|inchiriat)(\/|$)/.test(u) && !/\/anunt\//.test(u));
  const hasGenericTitle =
    GENERIC_LISTING_TITLE_SIGNALS.some((signal) => t.includes(removeDiacritics(signal.toLowerCase()))) ||
    t.endsWith('- olx.ro') ||
    t.endsWith('• olx.ro') ||
    t.endsWith(' storia.ro');
  return hasCategoryShape || hasGenericTitle;
}

function hasExplicitOwnerSignal(title: string | null | undefined, url: string | null | undefined, markdown: string | null | undefined): boolean {
  const blob = removeDiacritics(`${title || ''} ${markdown || ''}`.toLowerCase());
  return OWNER_SIGNALS.some((signal) => blob.includes(removeDiacritics(signal.toLowerCase())));
}

function hasAgencySignal(title: string | null | undefined, url: string | null | undefined, markdown: string | null | undefined): boolean {
  const host = extractUrlDomain(url);
  const blob = removeDiacritics(`${title || ''} ${(markdown || '').substring(0, 2500)}`.toLowerCase());
  if (host && MARKETPLACE_DOMAINS.has(host)) return AGENCY_SIGNALS.some((signal) => blob.includes(removeDiacritics(signal.toLowerCase())));
  return AGENCY_SIGNALS.some((signal) => blob.includes(removeDiacritics(signal.toLowerCase())));
}

function hasOwnerFilterIntent(query: string | null | undefined, url: string | null | undefined): boolean {
  // Only a filter present on the returned URL is evidence that the marketplace
  // enforced owner-only results. Search operators in the outgoing query are
  // merely intent and are not reliably honoured by fallback search engines.
  const blob = removeDiacritics(`${url || ''}`.toLowerCase());
  return [
    'proprietar', 'proprietari', 'persoana fizica', 'persoane fizice', 'persoana privata',
    'private_business', 'ownerTypeSingleSelect=PRIVATE', 'tip-anunt-persoane-fizice',
    'fara comision', 'direct proprietar',
  ].some((signal) => blob.includes(removeDiacritics(signal.toLowerCase())));
}

function titleFromListingUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const last = u.pathname.split('/').filter(Boolean).pop() || '';
    const slug = last
      .replace(/^oferta[-/]/i, '')
      .replace(/-ID[A-Z0-9]+$/i, '')
      .replace(/-X[A-Z0-9]+$/i, '')
      .replace(/\.html?$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    if (slug.length < 8) return null;
    return decodeURIComponent(slug)
      .replace(/\s+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .slice(0, 140);
  } catch {
    return null;
  }
}

/**
 * Expand keyword list with diacritics-free variants for fuzzy matching.
 * Deduplicates by normalized form to avoid double-searching.
 */
function expandKeywordsWithoutDiacritics<T extends { platform: string; query: string }>(
  queries: T[]
): T[] {
  const seen = new Set<string>();
  const expanded: T[] = [];

  for (const q of queries) {
    const key = removeDiacritics(q.query).toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      const clean = removeDiacritics(q.query);
      // Always push diacritics-free version first (broadest match)
      expanded.push({ ...q, query: clean });
      // If original had diacritics, also keep it for exact-match ranking
      if (clean !== q.query) {
        expanded.push({ ...q, query: q.query });
      }
    }
  }
  return expanded;
}

/** Extract property data from markdown text using regex patterns */
function extractFromMarkdown(markdown: string, title: string, url: string): {
  title: string; description: string | null; price: number | null; currency: string;
  location: string | null; size: number | null; rooms: number | null;
  floor: string | null; yearBuilt: number | null; features: string[];
  contactPhone: string | null; contactEmail: string | null; contactName: string | null; images: string[];
} {
  const text = markdown || '';
  
  // Price extraction — parser unic (portalParsers.ts): faptul „Preț: …”
  // de pe card bate primul „euro” din descriere (garanție/utilități/chirie
  // veche), forma de chirie „420 euro pe lună”/„chirie 420/lună” trece și
  // fără monedă, EUR/m2 și garanția nu sunt niciodată prețul (21 dec 2026).
  const parsedPrice = parseListingPrice(`${title || ''}\n${text}`);
  const price: number | null = parsedPrice?.price ?? null;
  const currency = parsedPrice?.currency ?? 'EUR';

  // Size extraction — zecimala se păstrează („54,5 mp” → 54.5, niciodată
  // 545 cu virgula pierdută sau 5 din coada zecimalei; diagnostic 17 dec 2026).
  // Titlul poartă uneori suprafața/camerele („Apartament 70 mp la vilă”);
  // suprafața etichetată din text bate mențiunea generică din titlu.
  const size: number | null = parseSurfaceSqm(`${title || ''}\n${text}`);

  // Rooms — parser unic: etichetat, explicit, dormitoare+living, categoria
  // din URL, garsonieră = 1; „1,5 camere” nu e niciodată 5 (21 dec 2026).
  const rooms: number | null = parseRoomsCount(`${title || ''}\n${text}`, url);

  // Floor
  let floor: string | null = null;
  const floorMatch = text.match(/etaj[:\s]*(\d+)/i) || text.match(/etajul?\s+(\d+)/i);
  if (floorMatch) floor = floorMatch[1];

  // Year built
  let yearBuilt: number | null = null;
  const yearMatch = text.match(/an\s*(?:construc[tț]ie|constru[iî]re)?[:\s]*(\d{4})/i) ||
    text.match(/constru(?:it|cție)[:\s]*(?:în\s*)?(\d{4})/i);
  if (yearMatch) {
    const y = parseInt(yearMatch[1]);
    if (y >= 1900 && y <= 2030) yearBuilt = y;
  }

  // Features
  const features: string[] = [];
  const featurePatterns = [
    'centrală', 'aer condiționat', 'parcare', 'balcon', 'lift', 'mobilat', 'utilat',
    'terasă', 'garaj', 'boxa', 'pod', 'piscină', 'grădină',
  ];
  for (const f of featurePatterns) {
    const clean = removeDiacritics(f);
    if (removeDiacritics(text.toLowerCase()).includes(clean)) features.push(f);
  }

  // Contact — scan the whole scraped body, not only explicit "telefon:" labels.
  const contactPhone = extractPhonesFromText(text)[0] ?? null;
  // E-mailul proprietarului (canal alternativ la WhatsApp). Ignorăm adresele
  // portalului/agenției, care nu duc la proprietar.
  const emailMatch = text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [];
  const contactEmail = emailMatch
    .map((e) => e.toLowerCase())
    .find((e) => !/(olx|storia|imobiliare|publi24|homezz|anuntul|bursaimobiliara|facebook|google|noreply|no-reply|support|sentry)/.test(e))
    ?? null;

  // Images from markdown
  const images: string[] = [];
  const imgRegex = /!\[.*?\]\((https?:\/\/[^\s)]+)\)/g;
  let m;
  while ((m = imgRegex.exec(text)) !== null) {
    if (!images.includes(m[1])) images.push(m[1]);
  }

  // Location
  let location: string | null = null;
  const locMatch = text.match(/(?:locație|adresă|zonă|zona|cartier)[:\s]*([^\n,]{3,40})/i);
  if (locMatch) location = locMatch[1].trim();

  // Description: capul descrierii + faptele etichetate de la coada
  // cardului, pe care trunchierea simplă le tăia (25 dec 2026).
  const desc = listingDescriptionSnippet(text);

  return {
    title: title || titleFromListingUrl(url) || 'Anunț fără titlu',
    description: desc,
    price, currency, location, size, rooms, floor, yearBuilt,
    features, contactPhone, contactEmail, contactName: null, images,
  };
}

Deno.serve((req) => runScope.run(createRunState(), async () => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Gate: pg_cron / internal callers (x-cron-secret, service role) or admin JWT.
  const denied = await requireInternalOrAdminMfa(req, corsHeaders);
  if (denied) return denied;

  try {
    // FREE MODE by default — zero external API cost. Firecrawl is opt-in
    // and only used if SCRAPER_USE_FIRECRAWL=true AND a key is configured,
    // OR if the caller explicitly passes scan_mode='firecrawl'/'auto'.
    const envUseFirecrawl = (Deno.env.get('SCRAPER_USE_FIRECRAWL') || '').toLowerCase() === 'true';
    const firecrawlKey = Deno.env.get('FIRECRAWL_API_KEY') || '';

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    // Explicit, reversible source switch (prospect_ingest_sources); Bursa/Facebook off since audit 11 dec 2026.
    const disabledSources = await loadDisabledSources(supabase);
    Object.assign(runState().apify, { attempts: 0, olxAttempts: 0, ok: 0, olxOk: 0, lastStatus: 0, lastError: '', missingToken: false });
    runState().apifyPaused = disabledSources.includes('OLX');
    // Real Firecrawl balance (free endpoint): lifts the 402 pause and raises the <500 alert.
    let fcBalance: Record<string, unknown> | null = null;

    // Buget de apeluri prin proxy pe rulare, cu plafon per gazdă
    // (collectorPolicy): OLX (Apify, fără credite Firecrawl) primește mai
    // multe căutări; creditele Firecrawl rămân plafonate în DB prin
    // firecrawl_reserve_credits (plan Hobby 5.000/lună, pauză la 402).
    resetProxyBudget({ maxSearchPages: MAX_SEARCH_PAGES_PER_RUN, maxDetailPages: MAX_DETAIL_PAGES_PER_RUN });
    runState().client = supabase;

    // Parse optional params
    let maxResults = 8;
    let customQuery: string | null = null;
    let onlyNewSources = false;
    let preserveAgencyFilter = true;
    let discoveryMode = false;
    // Cap queries per invocation — 78 active keywords × ~15s/Firecrawl >> 150s
    // edge budget, which caused "Scanează acum" to hang silently. Manual scans
    // process a rotated slice; full coverage comes from repeated cron runs.
    let queryLimit = 12;
    let jobId: string | null = null;
    let asyncMode = false;
    let retryBatches: Array<{ platform: string; query: string }> | null = null;
    let scanModeOverride: 'free' | 'firecrawl' | 'auto' | null = null;
    let autoFallbackOpt = true;
    let autoFallbackThreshold = 1; // min URLs to consider "enough" — below this, escalate to Firecrawl
    let hydratePhones = false;
    let customPlatform: string | null = null;
    let balanceOnly = false;
    let apifyOnly = false;
    let triggeredBy = 'manual';
    // Filtru opțional pe portaluri (ex. cronul zilnic pe OLX/Storia/Publi24/Homezz).
    let platformFilter: string[] | null = null;
    try {
      const body = await req.json();
      balanceOnly = body?.check_balance_only === true;
      apifyOnly = body?.verify_apify_only === true;
      if (typeof body?.triggered_by === 'string' && body.triggered_by.trim()) triggeredBy = body.triggered_by.trim().slice(0, 80);
      if (body?.max_results) maxResults = Math.min(body.max_results, 30);
      if (body?.custom_query) customQuery = body.custom_query;
      if (typeof body?.custom_platform === 'string' && body.custom_platform.trim().length > 0) {
        customPlatform = body.custom_platform.trim();
      }
      onlyNewSources = body?.only_new_sources === true;
      preserveAgencyFilter = body?.preserve_agency_filter !== false;
      discoveryMode = body?.discovery_mode === true;
      if (typeof body?.query_limit === 'number') {
        // Keep one Edge run short enough to complete reliably. Larger manual
        // batches were being closed by the UI while still burning time on
        // duplicate URLs; repeated runs/resume cover the rest of the queue.
        queryLimit = Math.min(Math.max(1, Math.floor(body.query_limit)), 20);
      }
      if (typeof body?.job_id === 'string' && body.job_id.length > 0) jobId = body.job_id;
      if (body?.async_mode === true) asyncMode = true;
      if (Array.isArray(body?.retry_batches)) {
        retryBatches = body.retry_batches
          .filter((b: any) => b && typeof b.platform === 'string' && typeof b.query === 'string')
          .slice(0, 30);
      }
      if (body?.scan_mode === 'free' || body?.scan_mode === 'firecrawl' || body?.scan_mode === 'auto') {
        scanModeOverride = body.scan_mode;
      }
      if (body?.auto_fallback === false) autoFallbackOpt = false;
      if (typeof body?.auto_fallback_threshold === 'number') {
        autoFallbackThreshold = Math.min(Math.max(0, Math.floor(body.auto_fallback_threshold)), 20);
      }
      hydratePhones = body?.hydrate_phones === true;
      if (Array.isArray(body?.platforms)) {
        const wanted = body.platforms
          .filter((x: unknown) => typeof x === 'string')
          .map((x: string) => x.toLowerCase().replace(/^www\./, '').trim())
          .filter(Boolean);
        if (wanted.length > 0) platformFilter = wanted;
      }
    } catch { /* no body */ }


    if (apifyOnly) return new Response(JSON.stringify({ apify_verification: await checkApifyCredentials() }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    fcBalance = await checkFirecrawlBalance(balanceOnly).catch(() => null);
    if (balanceOnly) return new Response(JSON.stringify({ success: fcBalance?.ok === true, firecrawl_balance: fcBalance }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

    // Resolve effective scan mode (UI override > env default > free)
    const scanMode: 'free' | 'firecrawl' =
      scanModeOverride === 'firecrawl' && firecrawlKey ? 'firecrawl'
      : scanModeOverride === 'free' ? 'free'
      : scanModeOverride === 'auto' ? 'free'  // 'auto' = start free, escalate per-query
      : envUseFirecrawl && firecrawlKey ? 'firecrawl' : 'free';
    const enableAutoFallback =
      autoFallbackOpt && !!firecrawlKey && scanMode === 'free' &&
      (scanModeOverride === 'auto' || scanModeOverride === 'free' || !scanModeOverride);
    console.log(`🔎 scrape-prospects scan_mode=${scanMode} override=${scanModeOverride ?? 'none'} auto_fallback=${enableAutoFallback}`);

    // Per-scan engine telemetry + alerts + in-session keyword dedupe
    const engineStats = emptyEngineStats();
    const blockedAlerts: BlockedAlert[] = [];
    const sessionSeen = new Set<string>();
    let sessionDedupedSkipped = 0;
    // Auto-disable Firecrawl for the rest of the scan when it returns 402
    // (insufficient credits) or other hard-fail codes — saves seconds per query.
    let firecrawlDisabled = false;


    // ── Structured logging helpers (Sentry-friendly) ─────────────────────
    function logScrapeError(
      where: string,
      err: unknown,
      ctx: Record<string, unknown> = {},
    ) {
      const e = err instanceof Error ? err : new Error(String(err));
      // Structured single-line log → easy to forward to Sentry/Logflare.
      console.error(JSON.stringify({
        kind: 'scrape_prospects_error',
        where,
        message: e.message,
        stack: e.stack?.split('\n').slice(0, 5).join(' | '),
        job_id: jobId,
        ...ctx,
      }));
    }

    const jobErrors: Array<Record<string, unknown>> = [];
    async function updateJob(patch: Record<string, unknown>) {
      if (!jobId) return;
      try {
        await supabase.from('prospect_scan_jobs').update(patch).eq('id', jobId);
      } catch (e) {
        console.warn('updateJob failed', (e as Error).message);
      }
    }

    const results: any[] = [];
    let insertedCount = 0;
    let updatedCount = 0;
    const errors: string[] = [];
    let blacklistedSkipped = 0;
    let blacklistedReviewed = 0;
    let archivedSkipped = 0;
    // ── Split diagnostics: where exactly leads die (so admin sees the real funnel)
    let genericPageSkipped = 0;
    let noOwnerSignalSkipped = 0;
    let geoFilterSkipped = 0;
    let agencySignalSkipped = 0;
    let duplicateSkipped = 0;
    let timedOut = false;
    // ── Bing circuit-breaker (in-session): kills the engine after N consecutive 0-result hits
    let bingConsecutiveEmpty = 0;
    const BING_CIRCUIT_LIMIT = 3;
    const scanStartedAt = Date.now();
    const MAX_BACKGROUND_RUNTIME_MS = customQuery ? 55_000 : 42_000;
    const markTimedOut = async (processed: number, total: number) => {
      timedOut = true;
      const remaining = (queries ?? []).slice(processed).map((q) => ({ platform: q.platform, query: q.query }));
      const message = `Scanarea a fost oprită automat după ${Math.round((Date.now() - scanStartedAt) / 1000)}s ca să nu rămână blocată. Repornește scanarea pentru restul cuvintelor.`;
      jobErrors.push({ phase: 'runtime_guard', message, retryable: true, processed, total, remaining: remaining.length });
      await updateJob({
        status: 'failed',
        finished_at: new Date().toISOString(),
        processed_queries: processed,
        current_keyword: null,
        current_platform: null,
        new_listings: results.length,
        archived_skipped: archivedSkipped,
        duplicate_skipped: duplicateSkipped,
        blacklisted_skipped: blacklistedSkipped,
        error_message: message,
        errors: jobErrors,
        pending_queries: remaining,
      });
    };
    const existingUrls = new Set<string>();
    const existingProspectsByUrl = new Map<string, any>();
    // Duplicatul dincolo de URL: același proprietar+preț+camere+zonă+categorie
    // republicat pe alt URL nu mai intră a doua oară (cheia din prospectQuality).
    const existingDuplicatesByKey = new Map<string, any>();
    const blockedPhones = new Set<string>();
    const blockedDomains = new Set<string>();
    const whitelistedPhones = new Set<string>();
    const whitelistedDomains = new Set<string>();

    // ── Spam-shield permissive mode (global flag) ────────────────────────
    let permissiveSpamShield = false;
    try {
      const { data: settingsRow } = await supabase
        .from('site_settings')
        .select('spam_shield_permissive_mode')
        .limit(1)
        .maybeSingle();
      permissiveSpamShield = !!settingsRow?.spam_shield_permissive_mode;
      if (permissiveSpamShield) {
        console.log('🛡️ Spam shield: PERMISSIVE MODE active — suspect leads pass through tagged as suspect_spam.');
      }
    } catch (e) {
      console.warn('Could not read spam_shield_permissive_mode, defaulting to strict.', e);
    }


    // Load keywords from DB, fallback to hardcoded defaults
    // `originalKeyword` = cuvântul exact din DB; folosit pentru `record_keyword_outcome` (auto-improvement).
    let queries: { platform: string; query: string; originalKeyword?: string; originalPlatform?: string; ownerFilters?: { toggles?: string[]; text?: string; url_hint?: string } }[];
    if (retryBatches && retryBatches.length > 0) {
      // Retry path — use the exact failed batches verbatim, skip expansion/owner filter.
      queries = retryBatches.map((b) => ({ platform: b.platform, query: b.query, originalKeyword: b.query }));
      console.log(`Retry mode: re-running ${queries.length} failed batches`);
    } else if (customQuery) {
      queries = [{ platform: customPlatform || 'Custom', query: customQuery, originalKeyword: customQuery }];
    } else {
      const { data: dbKeywords } = await supabase
        .from('scraper_search_keywords')
        .select('keyword, platform, owner_filters, consecutive_zero, success_count, last_success_at, last_zero_at')
        .eq('is_active', true);
      // Auto-park keywords with 12+ consecutive zeros so they stop burning
      // budget every scan. Admin can re-enable manually from the UI.
      const toAutoPark = (dbKeywords || []).filter((k: any) => (k.consecutive_zero ?? 0) >= 12);
      if (toAutoPark.length > 0) {
        const ids = toAutoPark.map((k: any) => k.keyword);
        await supabase
          .from('scraper_search_keywords')
          .update({ is_active: false, auto_disabled_reason: KEYWORD_AUTO_PARK_REASON })
          .in('keyword', ids);
        console.log(`⏸️ Auto-parked ${toAutoPark.length} dead keywords (12+ consecutive zeros)`);
      }
      const usable = (dbKeywords || []).filter((k: any) => (k.consecutive_zero ?? 0) < 8);
      // Sort: proven winners first, but rotate away from keywords that already
      // produced URLs in the last few hours. Otherwise every manual rerun hits
      // the same Storia/OLX URLs and returns 0 *new* listings.
      // Proven keywords lead their platform queue (collectorPolicy.keywordScore).
      const sortedUsable = sortKeywords(usable);
      usable.length = 0; usable.push(...sortedUsable);
      queries = (usable.length > 0)
        ? usable.map((k: any) => ({
            platform: k.platform,
            query: k.keyword,
            originalKeyword: k.keyword,
            ownerFilters: (k.owner_filters && typeof k.owner_filters === 'object') ? k.owner_filters : undefined,
          }))
        : DEFAULT_SEARCH_QUERIES.map((q) => ({ ...q, originalKeyword: q.query }));
    }

    const beforeSources = queries.length;
    queries = queries.map((q) => ({ ...q, originalPlatform: q.platform, platform: querySource(q.platform, q.query) }))
      .filter((q) => sourceAllowed(q.platform, q.query, disabledSources));
    if (platformFilter) {
      const wanted = platformFilter.map((p) => querySource(p, ''));
      queries = queries.filter((q) => wanted.includes(q.platform));
    }
    if (queries.length !== beforeSources) console.log(`⏸️ Source filter: ${beforeSources} → ${queries.length}; paused=[${disabledSources.join(', ')}]`);
    if (!retryBatches && !customQuery) {
      // Interleave portals before capping: every enabled portal gets a slot, including Homezz and Anuntul.
      const groups = new Map<string, typeof queries>();
      for (const q of queries) { if (!groups.has(q.platform)) groups.set(q.platform, []); groups.get(q.platform)!.push(q); }
      const rr: typeof queries = [];
      for (let i = 0; rr.length < queries.length; i++) for (const g of groups.values()) if (g[i]) rr.push(g[i]);
      queries = rr;
    }

    if (!retryBatches) {
      // Expand keywords with diacritics-free variants for fuzzy matching
      // Păstrăm originalKeyword pe toate variantele expandate ca tracking-ul să ajungă la rândul corect.
      const expanded = queries; // One canonical query per keyword; avoid variants taking all source slots.
      queries = expanded.map((q, idx) => ({
        ...q,
        originalKeyword: (q as any).originalKeyword ?? queries[Math.min(idx, queries.length - 1)]?.originalKeyword,
      }));

      // Default path stays owner-focused. Keyword Radar can use discovery mode
      // for broader URL discovery, then agency/geo gates keep the queue clean.
      queries = queries.map((q) => ({
        platform: q.platform,
        originalKeyword: q.originalKeyword,
        originalPlatform: q.originalPlatform,
        query: discoveryMode ? q.query.trim() : applyOwnerOnlyFilter(q.platform, q.query, q.ownerFilters),
      }));
      // Keep winners at the top (order preserved from success-based sort).
      // Only shuffle the *tail* so we still explore fresh keywords over time.
      // Căutările directe Storia/imobiliare.ro ignoră zona/camerele din
      // cuvântul-cheie: cuvintele care diferă doar prin zonă sunt aceeași
      // căutare și ar consuma sloturi din plafon recitind aceeași pagină
      // (diagnostic 19 dec 2026). Păstrăm primul cuvânt per căutare
      // identică, sloturile eliberate merg la celelalte portaluri.
      // Selecția pe rulare garantează primul slot fiecărui portal
      // (diagnostic 20 dec 2026: partiția lent/rapid + plafonul de 12
      // lăsau doar OLX/imobiliare.ro, Anunțul la poziția 63). Lentele
      // conduc prima rundă, deci pornesc tot în primul lot.
      if (!customQuery) queries = selectRunQueries(dedupeDirectIntentQueries(queries), queryLimit);
    }
    console.log(`Expanded to ${queries.length} ${discoveryMode ? 'discovery' : 'owner-only'} search queries (cap=${queryLimit})`);

    // Initial job state (best-effort)
    await updateJob({
      status: 'running',
      started_at: new Date().toISOString(),
      total_queries: queries.length,
      processed_queries: 0,
    });

    // Wrap the heavy work so we can fire-and-forget under async mode.
    const runScan = async () => {
    if (onlyNewSources || preserveAgencyFilter) {
      // Citire pe pagini: serverul întoarce maximum 1000 de rânduri per cerere; fără paginare,
      // anunțurile deja cunoscute peste primele 1000 erau re-salvate la fiecare scanare.
      const fetchAllRows = async (table: string, columns: string) => {
        const out: any[] = [];
        for (let from = 0; from < 50_000; from += 1000) {
          const { data, error } = await supabase.from(table).select(columns).order('id').range(from, from + 999);
          if (error || !data?.length) break;
          out.push(...data);
          if (data.length < 1000) break;
        }
        return { data: out };
      };
      const [{ data: archiveRows }, { data: prospectRows }, { data: blockRows }, { data: whitelistRows }] = await Promise.all([
        fetchAllRows('scraper_leads_archive_2026', 'url, phone, prospect_category, status'),
        fetchAllRows('prospect_listings', 'id, source_url, title, description, price, size, contact_phone, phone_normalized, zone, rooms, category, source_platform, prospect_type, is_active, lifecycle_status, images'),
        fetchAllRows('agency_blocklist', 'phone_normalized, domain'),
        fetchAllRows('agency_whitelist', 'phone_normalized, domain'),
      ]);

      for (const row of archiveRows || []) {
        if (row.url) existingUrls.add(existingUrlKey(row.url));
        if (row.prospect_category === 'agentie' || row.status === 'archived') {
          const phone = normalizeRoPhone(row.phone);
          const domain = extractUrlDomain(row.url);
          if (phone) blockedPhones.add(phone);
          if (domain && !MARKETPLACE_DOMAINS.has(domain)) blockedDomains.add(domain);
        }
      }
      for (const row of prospectRows || []) {
        if (row.source_url) {
          // Stored rows mix www/bare hosts; fetched cards are normalised
          // to the bare host, so key both sides the same way or known
          // listings re-insert as duplicates (diagnostic 19 dec 2026).
          existingUrls.add(existingUrlKey(row.source_url));
          existingProspectsByUrl.set(existingUrlKey(row.source_url), row);
        }
        if (row.is_active !== false && row.lifecycle_status !== 'expired' && row.lifecycle_status !== 'rejected') {
          const dupKey = prospectDuplicateKey({
            phone: row.phone_normalized || row.contact_phone, price: row.price,
            rooms: row.rooms, zone: row.zone, category: row.category, size: row.size,
          });
          if (dupKey && !existingDuplicatesByKey.has(dupKey)) existingDuplicatesByKey.set(dupKey, row);
        }
        if (row.prospect_type === 'agentie' || row.is_active === false) {
          const phone = normalizeRoPhone(row.phone_normalized || row.contact_phone);
          const domain = extractUrlDomain(row.source_url);
          if (phone) blockedPhones.add(phone);
          if (domain && !MARKETPLACE_DOMAINS.has(domain)) blockedDomains.add(domain);
        }
      }
      for (const row of blockRows || []) {
        const phone = normalizeRoPhone(row.phone_normalized);
        if (phone) blockedPhones.add(phone);
        if (row.domain && !MARKETPLACE_DOMAINS.has(row.domain)) blockedDomains.add(row.domain);
      }
      for (const row of whitelistRows || []) {
        const phone = normalizeRoPhone(row.phone_normalized);
        if (phone) whitelistedPhones.add(phone);
        if (row.domain) whitelistedDomains.add(row.domain);
      }
    }

    // ── Preload phone_intelligence blacklist once (kills N+1 in inner loop) ─
    const phoneIntelBlacklist = new Set<string>();
    try {
      const { data: blRows } = await supabase
        .from('phone_intelligence')
        .select('phone_number')
        .eq('is_blacklisted', true);
      for (const r of blRows || []) {
        if (r.phone_number) phoneIntelBlacklist.add(String(r.phone_number));
      }
      console.log(`📞 Preloaded ${phoneIntelBlacklist.size} blacklisted phones`);
    } catch (e) {
      console.warn('phone_intelligence preload failed', (e as Error).message);
    }

    // Parallelize free-engine batches (separate hosts → no shared quota).
    // Manual single-query stays at 1; cron sweeps run 4-wide
    // (collectorPolicy.COLLECTOR_BATCH_SIZE — 2-wide made the first batch
    // exactly the two slow proxy portals, and when they ate the whole
    // soft budget no fast portal ever started, diagnostic 21 dec 2026).
    const BATCH_SIZE = customQuery ? 1 : COLLECTOR_BATCH_SIZE;
    const startedPlatforms = new Set<string>();
    for (let i = 0; i < queries.length; i += BATCH_SIZE) {
      // Past the soft budget only a not-yet-started platform's first
      // query may still start, inside the grace (queriesToStart): the
      // guaranteed per-platform slot must execute, not just be selected.
      const batch = queriesToStart({
        elapsedMs: Date.now() - scanStartedAt,
        maxRuntimeMs: MAX_BACKGROUND_RUNTIME_MS,
        batch: queries.slice(i, i + BATCH_SIZE),
        startedPlatforms,
      });
      if (batch.length === 0) {
        // Deferred second-depth queries are normal rotation, not a
        // timeout; only a platform that never started is a failure.
        if (queries.slice(i).some((q) => !startedPlatforms.has(q.platform))) {
          await markTimedOut(i, queries.length);
        }
        break;
      }
      for (const q of batch) startedPlatforms.add(q.platform);

      // ── progress update (best-effort) ────────────────────────────────
      await updateJob({
        processed_queries: i,
        current_keyword: batch[0]?.query?.slice(0, 200) ?? null,
        current_platform: batch[0]?.platform ?? null,
        new_listings: results.length,
        archived_skipped: archivedSkipped,
        duplicate_skipped: duplicateSkipped,
        blacklisted_skipped: blacklistedSkipped,
        result: {
          partial: true,
          scan_mode: scanMode,
          auto_fallback_enabled: enableAutoFallback, auto_fallback_threshold: autoFallbackThreshold,
          engine_stats: engineStats,
          blocked_alerts: blockedAlerts.slice(-20),
          platform_report: runState().platformReport,
          session_deduped: sessionDedupedSkipped,
        },
      });


      
      const batchPromises = batch.map(async ({ platform, query, originalKeyword, originalPlatform }) => {
        // ── In-session dedupe: skip if same (platform,query) was already scanned
        //    in this invocation (saves network + dedup before DB layer).
        const dedupeKey = `${platform.toLowerCase()}|${(query || '').toLowerCase().trim()}`;
        if (sessionSeen.has(dedupeKey)) {
          sessionDedupedSkipped++;
          console.log(`[session-dedupe] skipping repeated ${dedupeKey}`);
          return;
        }
        sessionSeen.add(dedupeKey);

        console.log(`Searching ${platform}: ${query}`);
        try {
          const bingHitsBefore = engineStats.bing.hits;
          const bingUrlsBefore = engineStats.bing.urls;
          let outcome = scanMode === 'firecrawl'
            ? await (async () => {
                const t0 = Date.now();
                engineStats.firecrawl.hits++;
                const res = await firecrawlSearchWithRetry(query, firecrawlKey, maxResults, {
                  maxAttempts: 2, timeoutMs: 11_000,
                  logger: (ev) => console.warn(JSON.stringify({ ...ev, platform })),
                });
                engineStats.firecrawl.ms += Date.now() - t0;
                if (res.ok) engineStats.firecrawl.urls += res.results.length;
                else engineStats.firecrawl.errors++;
                return res;
              })()
            : await freeSearchWithRetry(platform, query, maxResults, {
                logger: (ev) => console.warn(JSON.stringify({ ...ev, platform })),
                stats: engineStats,
                blockedAlerts,
                skipBing: bingConsecutiveEmpty >= BING_CIRCUIT_LIMIT,
                knownUrlKeys: existingUrls,
              });

          // Bing circuit-breaker bookkeeping (track per-query delta).
          if (scanMode !== 'firecrawl') {
            const bingCalled = engineStats.bing.hits > bingHitsBefore;
            const bingProduced = engineStats.bing.urls > bingUrlsBefore;
            if (bingCalled) {
              if (bingProduced) bingConsecutiveEmpty = 0;
              else bingConsecutiveEmpty++;
              if (bingConsecutiveEmpty === BING_CIRCUIT_LIMIT) {
                console.warn(`🔌 Bing circuit-breaker OPEN after ${BING_CIRCUIT_LIMIT} empty hits — skipping for rest of scan.`);
              }
            }
          }


          // ── Auto-fallback: if FREE mode returned fewer than `autoFallbackThreshold`
          //    URLs (or failed) and Firecrawl is available + enabled, retry this
          //    single query via Firecrawl.
          const freeUrlCount = outcome.ok ? outcome.results.length : 0;
          const belowThreshold = freeUrlCount < autoFallbackThreshold;
          if (belowThreshold && enableAutoFallback && firecrawlKey && !firecrawlDisabled) {
            const t0 = Date.now();
            engineStats.firecrawl.hits++;
            const fc = await firecrawlSearchWithRetry(query, firecrawlKey, maxResults, {
              maxAttempts: 2, timeoutMs: 11_000,
              logger: (ev) => console.warn(JSON.stringify({ ...ev, platform, auto_fallback: true, threshold: autoFallbackThreshold, free_urls: freeUrlCount })),
            });
            engineStats.firecrawl.ms += Date.now() - t0;
            if (fc.ok && fc.results.length > 0) {
              engineStats.firecrawl.urls += fc.results.length;
              outcome = fc;
              console.log(`[auto-fallback] firecrawl rescued ${platform} [${query.slice(0, 60)}] free=${freeUrlCount}<${autoFallbackThreshold} → ${fc.results.length} URL`);
            } else {
              engineStats.firecrawl.errors++;
              if (fc.infraFailure || fc.status === 402 || fc.status === 401 || fc.status === 403) {
                firecrawlDisabled = true;
                console.warn(`[auto-fallback] firecrawl disabled for rest of scan (status=${fc.status})`);
              }
            }
          }


          if (!outcome.ok) {
            const msg = `${outcome.errorMessage || 'search failed'} (after ${outcome.attempts} attempts, mode=${scanMode}${enableAutoFallback ? '+autofallback' : ''})`;
            // Un cuvânt-cheie fără rezultate e normal (alte cuvinte/portaluri aduc anunțuri) → warn, nu error.
            if (!outcome.status && /no results/i.test(outcome.errorMessage || '')) {
              console.warn(JSON.stringify({ kind: 'search_no_results', platform, keyword: query.slice(0, 80), attempts: outcome.attempts }));
            } else {
              logScrapeError('search_http', new Error(msg), {
                platform, keyword: query, http_status: outcome.status, attempts: outcome.attempts, scan_mode: scanMode,
              });
            }
            jobErrors.push({
              platform, keyword: query, http_status: outcome.status ?? null,
              message: msg, phase: `${scanMode}_search`, retryable: outcome.infraFailure || ![400, 401, 402, 403, 404].includes(outcome.status ?? 0), attempts: outcome.attempts,
            });
            errors.push(`${platform} [${query.slice(0, 60)}]: ${msg}`);
            // Defecțiune de infrastructură (endpoint retras): nu e un cuvânt fără
            // rezultate — nu umfla consecutive_zero și nu parca keywords bune.
            if (outcome.infraFailure) {
              console.warn(JSON.stringify({ kind: 'search_infra_failure', platform, keyword: query.slice(0, 80), status: outcome.status }));
              return;
            }
            // Auto-improve: înregistrează 0 rezultate pentru cuvântul original (15 consecutiv → auto-disable)
            try {
              const { error: rpcErr } = await supabase.rpc('record_keyword_outcome', {
                _platform: originalPlatform ?? platform ?? '',
                _keyword: originalKeyword ?? query,
                _found: 0,
              });
              if (rpcErr) console.warn(`[auto-improve-fail] ${rpcErr.message} | plat="${platform}" key="${(originalKeyword ?? query).slice(0,60)}"`);
              else console.log(`[auto-improve] fail tracked: plat="${platform}" key="${(originalKeyword ?? query).slice(0,60)}"`);
            } catch (e) { console.warn(`[auto-improve-exc] ${(e as Error).message}`); }
            return;
          }
          // Auto-improve: înregistrează succesul (resetează contorul de eșecuri)
          try {
            const { error: rpcErr } = await supabase.rpc('record_keyword_outcome', {
              _platform: originalPlatform ?? platform ?? '',
              _keyword: originalKeyword ?? query,
              _found: outcome.results.length,
            });
            if (rpcErr) console.warn(`[auto-improve-fail] ${rpcErr.message}`);
            else console.log(`[auto-improve] success tracked: ${outcome.results.length} urls`);
          } catch (e) { console.warn(`[auto-improve-exc] ${(e as Error).message}`); }


          if (outcome.source !== 'firecrawl' && outcome.source !== 'free_direct') {
            console.warn(JSON.stringify({
              kind: 'search_fallback_used', platform, keyword: query.slice(0, 120),
              source: outcome.source, results: outcome.results.length, last_status: outcome.status,
            }));
          }

          const searchResults = outcome.results;
          console.log(`Found ${searchResults.length} results from ${platform} (source=${outcome.source}, mode=${scanMode})`);

          // Two-pass (29 dec 2026, aprobat de Adrian după rularea
          // imobiliare.ro de la 06:00: HTTP 500, failures 2,
          // buget_timp_expirat 10, 0 noi): trecerea 1 procesează
          // ieftin TOATE cardurile deja citite, din datele cardului,
          // fără poartă de timp — niciun card citit/plătit nu mai e
          // respins pe buget. Hidratarea detaliului se pune în coadă
          // și rulează în trecerea 2, în bugetul rămas, cu aceeași
          // poartă shouldHydrateDetail (start doar înainte de 42 s,
          // cap per interogare). O hidratare lungă sau eșuată
          // (HTTP 500) nu mai consumă grația cardurilor din spate:
          // ele sunt deja salvate/actualizate/respinse pe faptele
          // cardului, iar completarea rămasă o face revizita, ca
          // până acum. Căutarea manuală (customQuery) păstrează
          // hidratarea inline, ca rezultatele afișate să fie complete.
          let hydratedDetails = 0;
          type PendingHydration = {
            kind: 'known' | 'new';
            url: string;
            sourceUrl: string;
            rowId?: string | null;
            allowInactive?: boolean;
            category?: string;
            ownerReviewOnly?: boolean;
            suspectSpam?: boolean;
            failedValidation?: boolean;
            validationIssues?: string[];
            phoneOnly?: boolean;
          };
          // Trecerea 2: completează DOAR câmpuri goale din detaliu
          // (aceeași semantică de completare la revizită, niciodată
          // suprascriere), cu rândul recitit, ca o completare
          // paralelă să nu fie călcată. Verdictul agenție/proprietar
          // din trecerea 1 e cel de pe card, ca până acum
          // (proprietar doar pe semnal explicit, altfel necunoscut);
          // singurul verdict pe care hidratarea îl putea schimba și
          // înainte e telefonul de pe blacklist — dacă detaliul îl
          // aduce, rândul se parchează suspect_spam/to_review și
          // proprietarul marcat pe semnal de card revine la
          // necunoscut, nu rămâne definitiv privat.
          const completeFromDetail = async (job: PendingHydration) => {
            let detailPhone: string | null = null;
            let detailPrice: number | null = null;
            let detailCurrency = 'EUR';
            let detailSize: number | null = null;
            let detailRooms: number | null = null;
            let detailText: string | null = null;
            if (job.phoneOnly) {
              detailPhone = await hydratePhoneFromListingUrl(job.url, firecrawlKey);
            } else {
              const d = await freeHydrateDetailsFromUrl(job.url);
              detailPhone = d.phone;
              detailPrice = d.price;
              detailCurrency = d.currency;
              detailSize = d.size;
              detailRooms = d.rooms;
              detailText = d.text;
            }
            const rowQuery = supabase.from('prospect_listings')
              .select('id, source_url, title, price, size, rooms, zone, contact_phone, phone_normalized, images, tags, category, prospect_type, is_active, lifecycle_status, floor, year_built, features');
            const { data: row, error: rowErr } = await (job.rowId
              ? rowQuery.eq('id', job.rowId)
              : rowQuery.eq('source_url', job.sourceUrl)).maybeSingle();
            if (rowErr || !row) {
              console.warn(JSON.stringify({ kind: 'detail_hydration_row_missing', url: job.url, error: rowErr?.message ?? null }));
              return;
            }
            if (row.prospect_type === 'agentie' || row.lifecycle_status === 'expired' || row.lifecycle_status === 'rejected') return;
            if (!job.allowInactive && row.is_active === false) return;
            const patch: Record<string, unknown> = { last_seen_at: new Date().toISOString() };
            const jobCategory = job.category || row.category || 'vanzare';
            const minRealisticPrice = jobCategory === 'vanzare' ? 15000 : 100;
            const maxRealisticPrice = jobCategory === 'vanzare' ? 3_000_000 : 10_000;
            if (!job.phoneOnly) {
              const fromDetail = completeListingFields(row, detailText || '', '', job.url);
              const detailPriceEur = detailPrice
                ? (detailCurrency === 'RON' ? Math.round(detailPrice * 0.2) : detailPrice)
                : null;
              const priceCandidate = fromDetail.price ?? detailPriceEur;
              // Prețul din detaliu intră doar dacă e realist pentru
              // categorie; altfel rândul rămâne parcat incomplet,
              // ca la respingerea pret_nerealist din trecerea 1.
              if (row.price == null && priceCandidate != null
                && priceCandidate >= minRealisticPrice && priceCandidate <= maxRealisticPrice) {
                patch.price = priceCandidate;
              }
              const sizeCandidate = fromDetail.size ?? detailSize;
              if (row.size == null && sizeCandidate) patch.size = sizeCandidate;
              const roomsCandidate = fromDetail.rooms ?? detailRooms;
              if (row.rooms == null && roomsCandidate) patch.rooms = roomsCandidate;
              if (row.zone == null) {
                const foundZone = detectZone(`${row.title || ''} ${job.url} ${(detailText || '').substring(0, 1500)}`);
                if (foundZone) patch.zone = foundZone;
              }
              const detailImages = [...(detailText || '').matchAll(/!\[\]\((https?:[^)]+)\)/g)].map((m) => m[1]);
              if (detailImages.length > 0) {
                const currentImages = Array.isArray(row.images)
                  ? row.images.filter((x: unknown) => typeof x === 'string') as string[]
                  : [];
                const mergedImages = [...new Set([...currentImages, ...detailImages])].slice(0, 8);
                if (mergedImages.length > currentImages.length) patch.images = mergedImages;
              }
            }
            let blacklistReason: string | null = null;
            const normalizedDetailPhone = normalizeRoPhone(detailPhone);
            if (!row.phone_normalized && normalizedDetailPhone) {
              patch.contact_phone = detailPhone;
              patch.phone_normalized = normalizedDetailPhone;
              if (preserveAgencyFilter && blockedPhones.has(normalizedDetailPhone) && !whitelistedPhones.has(normalizedDetailPhone)) {
                blacklistReason = 'agency_blocklist_phone';
              }
              if ((detailPhone && phoneIntelBlacklist.has(detailPhone)) || phoneIntelBlacklist.has(normalizedDetailPhone)) {
                blacklistReason = blacklistReason || 'phone_intelligence_blacklist';
              }
            }
            const finalPrice = (patch.price as number | undefined) ?? row.price;
            const finalSize = (patch.size as number | undefined) ?? row.size;
            const finalZone = (patch.zone as string | undefined) ?? row.zone;
            if ((patch.price || patch.size) && finalPrice && finalSize) {
              patch.price_per_sqm = Math.round(finalPrice / finalSize);
            }
            // Telefonul din detaliu poate dovedi duplicatul aceluiași
            // proprietar pe alt URL, verdict imposibil în trecerea 1
            // fără telefon: rândul se parchează, nu rămâne a doua
            // copie activă și nu se șterge definitiv.
            let duplicateOf: string | null = null;
            if (job.kind === 'new' && normalizedDetailPhone && !row.phone_normalized) {
              const duplicateCandidate = {
                phone: normalizedDetailPhone, price: finalPrice,
                rooms: (patch.rooms as number | undefined) ?? row.rooms,
                zone: finalZone, category: jobCategory, size: finalSize,
              };
              const duplicateKey = prospectDuplicateKey(duplicateCandidate);
              const knownDuplicate = duplicateKey ? existingDuplicatesByKey.get(duplicateKey) : null;
              if (knownDuplicate && existingUrlKey(knownDuplicate.source_url || '') !== existingUrlKey(row.source_url || job.url)
                && isSameProspectDuplicate(duplicateCandidate, {
                  phone: knownDuplicate.phone_normalized || knownDuplicate.contact_phone,
                  price: knownDuplicate.price, rooms: knownDuplicate.rooms,
                  zone: knownDuplicate.zone, category: knownDuplicate.category, size: knownDuplicate.size,
                })) {
                duplicateOf = knownDuplicate.source_url ?? null;
              } else if (duplicateKey) {
                existingDuplicatesByKey.set(duplicateKey, {
                  source_url: row.source_url || job.url, phone_normalized: normalizedDetailPhone,
                  price: finalPrice, rooms: duplicateCandidate.rooms,
                  zone: finalZone, category: jobCategory, size: finalSize,
                });
              }
            }
            const currentTags: string[] = Array.isArray(row.tags)
              ? row.tags.filter((t: unknown) => typeof t === 'string') as string[]
              : [];
            if (blacklistReason) {
              patch.is_active = false;
              patch.lifecycle_status = 'to_review';
              patch.last_failure_reason = blacklistReason;
              if (row.prospect_type === 'proprietar') patch.prospect_type = 'necunoscut';
              patch.tags = [...new Set([...currentTags.filter((t) => t !== 'semnal-proprietar'), 'suspect_spam'])];
              patch.admin_notes = `⚠️ SUSPECT SPAM (telefon din detaliu pe blacklist: ${blacklistReason}) — necesită aprobare manuală din Rescue Log înainte de rutare la Andrei.`;
              blacklistedReviewed++;
            } else if (duplicateOf) {
              patch.is_active = false;
              patch.lifecycle_status = 'to_review';
              patch.tags = [...new Set([...currentTags, 'duplicat-acelasi-proprietar'])];
              patch.admin_notes = `Duplicat al aceluiași proprietar dovedit de telefonul din detaliu (trecerea 2): ${duplicateOf}. Parcat, necesită verificare manuală.`;
              duplicateSkipped++;
            } else if (job.kind === 'new' && job.failedValidation && !job.ownerReviewOnly && !job.suspectSpam) {
              // Dacă detaliul completează exact lipsurile pentru care
              // rândul a fost parcat în trecerea 1, el devine activ
              // ca la inserarea hidratată dintr-o singură trecere.
              const resolved = (job.validationIssues ?? []).every((issue) =>
                issue === 'missing_price' || issue === 'price_below_realistic'
                  ? !!finalPrice && finalPrice >= 15000
                  : issue === 'unknown_zone'
                    ? !!finalZone
                    : issue === 'missing_size'
                      ? !!finalSize && finalSize > 0
                      : false);
              if (resolved) {
                patch.is_active = true;
                patch.lifecycle_status = 'new';
                patch.rejection_reason = null;
                patch.tags = currentTags.filter((t) => t !== 'invalid-data' && t !== 'needs-manual-review');
              }
            }
            if (job.kind === 'new' && !blacklistReason && !duplicateOf && (patch.price || patch.size || patch.zone || patch.rooms)) {
              const finalRooms = (patch.rooms as number | undefined) ?? row.rooms;
              const rescored = scoreListing({
                zone: finalZone, size: finalSize, rooms: finalRooms, price: finalPrice,
                pricePerSqm: finalPrice && finalSize ? Math.round(finalPrice / finalSize) : null,
                floor: row.floor, yearBuilt: row.year_built,
                features: Array.isArray(row.features) ? row.features : [],
              });
              patch.score = rescored.score;
              patch.lead_score = rescored.score;
              patch.score_breakdown = rescored.breakdown;
            }
            const { error: updateErr } = await supabase.from('prospect_listings')
              .update(patch).eq('id', row.id);
            if (updateErr) {
              console.warn(JSON.stringify({ kind: 'detail_hydration_update_failed', url: job.url, error: updateErr.message }));
            } else {
              console.log(JSON.stringify({ kind: 'detail_hydration_completed', url: job.url, filled: Object.keys(patch) }));
            }
          };
          await runTwoPassCards<(typeof searchResults)[number], PendingHydration>(searchResults, {
            processCheap: async (rawResult, queueHydration) => {
            const url = normalizeSourceUrl(rawResult.url);
            if (!url || !sourceAllowed(canonicalPlatform(platform, url), '', disabledSources)) {
              tally(canonicalPlatform(platform, rawResult.url), 'rejected', 'sursa_nepermisa');
              return;
            }
            if (platformToDomain(platform, query) && extractUrlDomain(url)?.replace(/^www\./, '') !== platformToDomain(platform, query)?.replace(/^www\./, '')) {
              tally(canonicalPlatform(platform, url), 'rejected', 'domeniu_nepotrivit');
              return;
            }

            // Reject obvious category/search URLs before spending a detail request.
            if (isGenericSearchPage(url, rawResult.title || '')) {
              tally(canonicalPlatform(platform, url), 'rejected', 'pagina_de_categorie');
              genericPageSkipped++;
              archivedSkipped++;
              return;
            }
            const result = customQuery ? await hydrateFreeResult(rawResult) : rawResult;

            // New-yield mode: skip already-known source URLs before any costly
            // filters/phone hydration. The previous flow spent most of the 50s
            // budget re-processing duplicate marketplace cards, so jobs ended
            // with 0 new listings even when fresh keywords were still queued.
            if (existingUrls.has(url)) {
              duplicateSkipped++;
              // Căutarea manuală trebuie să afișeze și potrivirile cunoscute,
              // nu doar rândurile inserate pentru prima dată în această rulare.
              const known = existingProspectsByUrl.get(url);
              // A verified individual item on the portal's live list is a genuine sighting;
              // indexed search-engine links are not. Preserve every CRM field.
              if (known && ((rawResult as FreeResult).ownerList || (rawResult as FreeResult).ownerReview)) {
                // Completion of known incomplete rows (21 dec 2026): the
                // 12 imobiliare.ro listings with recovered phones were all
                // without price, 11 without surface, and a known sighting
                // only refreshed last_seen_at, so they could never become
                // complete. Fill ONLY empty price/size/rooms from the card
                // facts now parsed at ingest; CRM fields stay untouched.
                // Completarea folosește și titlul/descrierea deja salvate
                // și categoria din URL, nu doar cardul proaspăt
                // (25 dec 2026: suprafața era scrisă în descrierea
                // salvată, camerele doar în URL, iar cardul nu le mai
                // purta). Doar câmpuri goale; prețul RON convertit.
                const completed = completeListingFields(
                  known,
                  `${result.title || ''}\n${result.markdown || result.description || ''}`,
                  `${known.title || ''}\n${(known.description || '').substring(0, 1500)}`,
                  url,
                );
                const fill: Record<string, unknown> = { last_seen_at: new Date().toISOString(), ...completed };
                // Dacă nici cardul, nici descrierea salvată nu poartă
                // prețul/suprafața, faptele etichetate sunt pe pagina de
                // detaliu (imobiliare.ro, 25 dec 2026: două închirieri
                // cunoscute rămâneau incomplete la fiecare revedere,
                // pentru că duplicatul cunoscut nu deschidea niciodată
                // detaliul). Aceeași poartă/cap de hidratare ca la
                // colectare; agențiile/expiratele nu consumă buget.
                const stillMissing = (known.price == null && fill.price == null)
                  || (known.size == null && fill.size == null)
                  || (known.rooms == null && fill.rooms == null)
                  || (url.includes('publi24.ro') && (!Array.isArray(known.images) || known.images.length < 2));
                if (
                  stillMissing
                  && known.prospect_type !== 'agentie'
                  && known.is_active !== false
                  && known.lifecycle_status !== 'expired'
                  && known.lifecycle_status !== 'rejected'
                  && !customQuery
                ) {
                  // Trecerea 2 deschide detaliul în bugetul rămas;
                  // cardul cunoscut e deja actualizat ieftin mai jos.
                  queueHydration({ kind: 'known', url, sourceUrl: known.source_url, rowId: known.id ?? null });
                } else if (
                  stillMissing
                  && known.prospect_type !== 'agentie'
                  && known.is_active !== false
                  && known.lifecycle_status !== 'expired'
                  && known.lifecycle_status !== 'rejected'
                  && shouldHydrateDetail({
                    needsDetails: true,
                    elapsedMs: Date.now() - scanStartedAt,
                    maxRuntimeMs: MAX_BACKGROUND_RUNTIME_MS,
                    hydratedThisQuery: hydratedDetails,
                    url,
                  })
                ) {
                  hydratedDetails++;
                  const d = await freeHydrateDetailsFromUrl(url);
                  const fromDetail = completeListingFields(
                    { price: fill.price ?? known.price, size: fill.size ?? known.size, rooms: fill.rooms ?? known.rooms },
                    d.text || '',
                    '',
                    url,
                  );
                  if (fromDetail.price == null && known.price == null && fill.price == null && d.price) {
                    fromDetail.price = d.currency === 'RON' ? Math.round(d.price * 0.2) : d.price;
                  }
                  if (fromDetail.size == null && known.size == null && fill.size == null && d.size) fromDetail.size = d.size;
                  if (fromDetail.rooms == null && known.rooms == null && fill.rooms == null && d.rooms) fromDetail.rooms = d.rooms;
                  Object.assign(fill, fromDetail);
                }
                // Zona la fel (21 dec 2026): rândurile cu zona null o poartă
                // uneori doar în descrierea deja salvată („Complexul
                // Studentesc", „zona AEM") — completăm doar zona goală.
                if (known.zone == null) {
                  const foundZone = detectZone(
                    `${result.title || ''} ${url} ${result.markdown || result.description || ''} ${known.title || ''} ${(known.description || '').substring(0, 1500)}`,
                  );
                  if (foundZone) fill.zone = foundZone;
                }
                const fillPrice = (fill.price as number | undefined) ?? known.price;
                const fillSize = (fill.size as number | undefined) ?? known.size;
                if ((fill.price || fill.size) && fillPrice && fillSize) {
                  fill.price_per_sqm = Math.round(fillPrice / fillSize);
                }
                const { data: refreshed, error } = await supabase.from('prospect_listings')
                  .update(fill).eq('source_url', known.source_url)
                  .select('id');
                if (!error) { updatedCount += refreshed?.length ?? 0; tally(canonicalPlatform(platform, url), 'updated', '', refreshed?.length ?? 0); }
                else tally(canonicalPlatform(platform, url), 'rejected', 'duplicat_deja_in_baza');
              } else tally(canonicalPlatform(platform, url), 'rejected', 'duplicat_deja_in_baza');
              if (
                customQuery &&
                known &&
                known.prospect_type !== 'agentie' &&
                known.is_active !== false &&
                known.lifecycle_status !== 'expired' &&
                known.lifecycle_status !== 'rejected'
              ) {
                results.push({
                  title: known.title || result.title || titleFromListingUrl(url),
                  description: known.description || result.markdown || result.description || null,
                  url,
                  source_url: url,
                  price: known.price ?? null,
                  phone: known.contact_phone ?? null,
                  contact_phone: known.contact_phone ?? null,
                  zone: known.zone ?? null,
                  rooms: known.rooms ?? null,
                  source_platform: canonicalPlatform(known.source_platform || platform, url),
                  prospect_type: known.prospect_type ?? null,
                  owner_verified: known.prospect_type === 'proprietar',
                  is_active: known.is_active ?? true,
                  lifecycle_status: known.lifecycle_status ?? null,
                });
              } else if (customQuery && !known) {
                // URL cunoscut doar din arhivă: îl afișăm cu datele din rezultatul live.
                results.push({
                  title: result.title || titleFromListingUrl(url),
                  description: result.markdown || result.description || null,
                  url,
                  source_url: url,
                  price: null,
                  phone: null,
                  contact_phone: null,
                  zone: null,
                  rooms: null,
                  source_platform: canonicalPlatform(platform, url),
                  prospect_type: null,
                  owner_verified: false,
                  is_active: true,
                  lifecycle_status: 'to_review',
                });
              }
              return;
            }

            const markdown = result.markdown || result.description || '';
            if (isGenericSearchPage(url, result.title || '')) {
              tally(canonicalPlatform(platform, url), 'rejected', 'pagina_de_categorie');
              genericPageSkipped++;
              archivedSkipped++;
              return;
            }

            const explicitOwnerSignal = hasExplicitOwnerSignal(result.title || '', url, markdown);
            const ownerFilterIntent = hasOwnerFilterIntent(query, url) || (rawResult as FreeResult).ownerList === true;
            const ownerReviewOnly = !explicitOwnerSignal && !ownerFilterIntent && (rawResult as FreeResult).ownerReview === true;
            if (!explicitOwnerSignal && !ownerFilterIntent && !ownerReviewOnly && !discoveryMode) {
              tally(canonicalPlatform(platform, url), 'rejected', 'fara_semnal_de_proprietar');
              noOwnerSignalSkipped++;
              archivedSkipped++;
              return;
            }

            if (hasAgencySignal(result.title || '', url, markdown)) {
              tally(canonicalPlatform(platform, url), 'rejected', 'firma_sau_agentie');
              agencySignalSkipped++;
              blacklistedSkipped++;
              return;
            }

            const resultDomain = extractUrlDomain(url);
            if (preserveAgencyFilter && resultDomain && blockedDomains.has(resultDomain) && !whitelistedDomains.has(resultDomain)) {
              tally(canonicalPlatform(platform, url), 'rejected', 'firma_sau_agentie');
              blacklistedSkipped++;
              return;
            }

            const extracted = extractFromMarkdown(markdown, result.title || '', url);
            const phoneFromSearchPayload = normalizeRoPhone(extracted.contactPhone) ??
              extractPhonesFromText(`${markdown}\n${result.title || ''}\n${result.description || ''}`).find(Boolean) ??
              null;
            const timeLeft = Date.now() - scanStartedAt < MAX_BACKGROUND_RUNTIME_MS - 10_000;
            const canHydratePhone = hydratePhones && timeLeft;
            // Deschidem pagina reală și când lipsesc prețul/suprafața, nu doar
            // pentru telefon — altfel anunțul apare doar la numărătoare.
            // Diagnostic 16 dec 2026: Publi24 cards carry price/surface but
            // never the phone, and hydrate_phones is not set by the cron —
            // so complete-looking cards were never opened and 146/292 saved
            // without phone. Missing phone/photos also need the detail page
            // (direct fetch for these hosts; proxy stays detail-budget capped).
            // Publi24: cardul poartă doar coperta, galeria e pe detaliu
            // (30 dec 2026, Sorlea publicat cu 1 poză din 4) — o singură
            // poză înseamnă galerie necompletată, detaliul se deschide.
            const needsDetails = !extracted.price || !extracted.size || !phoneFromSearchPayload || extracted.images.length === 0
              || (url.includes('publi24.ro') && extracted.images.length < 2);
            const phoneOnlyHydration = scanMode === 'firecrawl' && hydratePhones;
            let detailPrice: number | null = null;
            let detailCurrency = 'EUR';
            let detailSize: number | null = null;
            let detailText: string | null = null;

            if (!customQuery) {
              // Trecerea 1: doar faptele cardului. Detaliul se pune
              // în coadă după inserare și rulează în trecerea 2.
              extracted.contactPhone = phoneFromSearchPayload;
            } else if (scanMode === 'firecrawl' && canHydratePhone) {
              extracted.contactPhone = phoneFromSearchPayload || await hydratePhoneFromListingUrl(url, firecrawlKey);
            } else if ((canHydratePhone && !phoneFromSearchPayload) || shouldHydrateDetail({
              needsDetails,
              elapsedMs: Date.now() - scanStartedAt,
              maxRuntimeMs: MAX_BACKGROUND_RUNTIME_MS,
              hydratedThisQuery: hydratedDetails,
              url,
            })) {
              hydratedDetails++;
              const d = await freeHydrateDetailsFromUrl(url);
              extracted.contactPhone = phoneFromSearchPayload || d.phone;
              detailPrice = d.price;
              detailCurrency = d.currency;
              detailSize = d.size;
              detailText = d.text;
              if (!extracted.rooms && d.rooms) extracted.rooms = d.rooms;
              for (const img of (d.text || '').matchAll(/!\[\]\((https?:[^)]+)\)/g)) {
                if (!extracted.images.includes(img[1])) extracted.images.push(img[1]);
              }
            } else {
              if (needsDetails) {
                console.log(JSON.stringify({
                  kind: 'detail_hydration_skipped', url,
                  elapsed_ms: Date.now() - scanStartedAt,
                  hydrated_this_query: hydratedDetails,
                }));
              }
              extracted.contactPhone = phoneFromSearchPayload;
            }

            let price = extracted.price;
            let priceCurrency = extracted.currency;
            if (!price && detailPrice) { price = detailPrice; priceCurrency = detailCurrency; }
            if (price && priceCurrency === 'RON') {
              price = Math.round(price * 0.2);
            }

            const size = extracted.size ?? detailSize;
            const pricePerSqm = (price && size && size > 0) ? Math.round(price / size) : null;

            const locationText = extracted.location || result.title || '';
            const zone = detectZone(
              `${locationText} ${result.title || ''} ${url} ${(detailText || markdown || '').substring(0, 1500)}`,
            );
            const features = extracted.features;

            // ───── HARD GEO FILTER (Timișoara only) ─────
            // URL-first check (path tokens carry the city deterministically),
            // then text body with strict word boundaries on city names so
            // "Calea Aradului" (Timișoara street) doesn't get blocked by "arad".
            const urlPath = (url || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const textBlob = (
              (result.title || '') + ' ' +
              (markdown || '').substring(0, 2000) + ' ' +
              (locationText || '') + ' ' +
              (query || '')
            ).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const fullBlob = urlPath + ' ' + textBlob;

            // Timișoara positive signals (URL token, text token, postal code, or known zone)
            const hasTimisoaraToken =
              /\btimi(s|soara|s-|soara-)/i.test(fullBlob) ||
              /\bjud(\.|etul)?[-\s]?timis\b/i.test(fullBlob) ||
              /\b30\d{4}\b/.test(fullBlob) ||  // strict TM zip (5 digits after "30")
              zone !== null;

            // Forbidden cities — strict word boundaries; "aradului" is OK (TM street).
            const FORBIDDEN_CITY_RE = /\b(bucuresti|sector\s*-?[1-6]|pipera|cluj-?napoca|cluj24|fagaras|sibiu|oradea|brasov|iasi|constanta|ploiesti|gura\s*vaii|arad(?!ului))\b/i;
            const hasForbiddenGeo = FORBIDDEN_CITY_RE.test(fullBlob);

            // Zonă nedovedită pe un card de portal direct (lista e
            // deja filtrată pe Timișoara): nu respingem definitiv pe
            // semnal slab — detaliul din trecerea 2 sau revizita
            // poate aduce zona. Cardul se parchează incomplet
            // (unknown_zone mai jos), ca orice validare eșuată.
            // Oraș interzis dovedit rămâne respingere, la fel
            // rezultatele de motor de căutare fără semnal.
            const geoUnproven = !hasTimisoaraToken && !hasForbiddenGeo && !customQuery
              && ((rawResult as FreeResult).ownerList === true || (rawResult as FreeResult).ownerReview === true);
            if ((!hasTimisoaraToken && !geoUnproven) || hasForbiddenGeo) {
              tally(canonicalPlatform(platform, url), 'rejected', 'in_afara_timisoarei');
              geoFilterSkipped++;
              archivedSkipped++;
              console.log(`Geo-filter rejected ${url} (timisoara=${hasTimisoaraToken}, forbidden=${hasForbiddenGeo})`);
              return;
            }


            const { score, breakdown } = scoreListing({
              zone, size, rooms: extracted.rooms, price, pricePerSqm,
              floor: extracted.floor, yearBuilt: extracted.yearBuilt, features,
            });

            // Detect intent from listing text AND from the originating search query.
            // - `hotelier` = short-term-rental / regim hotelier owner → RECRUITMENT target for Andrei
            //   (NEVER auto-published as a listing on realtrust.ro).
            // - `inchiriere` = classic monthly rental owner → also RECRUITMENT (Andrei pitches management).
            // - `vanzare` = sale → eligible for auto-publish pipeline.
            const blob = `${extracted.title || ''} ${result.title || ''} ${query || ''}`.toLowerCase();
            const isHotelier = /(regim\s*hotelier|short[-\s]?term|nightly|pe\s*noapte|airbnb|booking\.com|cazare\s*timisoara|cazare\s*timi[șs]oara)/i.test(blob);
            const isRental = !isHotelier && /(inchiriere|închiriere|chirie|de\s*inchiriat|de\s*închiriat)/i.test(blob);
            const category: 'hotelier' | 'inchiriere' | 'vanzare' =
              isHotelier ? 'hotelier' : isRental ? 'inchiriere' : 'vanzare';

            let monthlyExtra: number | null = null;
            let extraProfit3Y: number | null = null;

            if ((isRental || isHotelier) && price) {
              // For rentals, price is monthly rent; estimate STR uplift ~70%
              monthlyExtra = Math.round(price * 0.7);
              extraProfit3Y = monthlyExtra * 36;
            } else if (!isRental && !isHotelier && price && size) {
              // For sales, estimate monthly rental income based on price/sqm
              const estimatedMonthlyRent = Math.round(price * 0.004); // ~0.4% of price
              monthlyExtra = Math.round(estimatedMonthlyRent * 0.7);
              extraProfit3Y = monthlyExtra * 36;
            }

            // Check phone blacklist
            let skipBlacklist = false;
            let blacklistReason: string | null = null;
            if (extracted.contactPhone) {
              const normalizedPhone = normalizeRoPhone(extracted.contactPhone);
              if (preserveAgencyFilter && normalizedPhone && blockedPhones.has(normalizedPhone) && !whitelistedPhones.has(normalizedPhone)) {
                skipBlacklist = true;
                blacklistReason = 'agency_blocklist_phone';
              }
              // Use preloaded set — eliminates per-result DB roundtrip (was N+1).
              if (phoneIntelBlacklist.has(extracted.contactPhone) || (normalizedPhone && phoneIntelBlacklist.has(normalizedPhone))) {
                skipBlacklist = true;
                blacklistReason = blacklistReason || 'phone_intelligence_blacklist';
              }
            }

            // In strict mode, drop suspect leads. In permissive mode, let them
            // through tagged as `suspect_spam` with lifecycle_status='to_review'
            // so admins can manually approve via the Rescue Log UI.
            const suspectSpam = skipBlacklist && permissiveSpamShield;
            if (skipBlacklist && !permissiveSpamShield) {
              tally(canonicalPlatform(platform, url), 'rejected', 'firma_sau_agentie');
              blacklistedSkipped++;
              return;
            }
            if (suspectSpam) {
              blacklistedReviewed++;
            }

            const baseTags = [
              'scrape-prospects',
              category === 'vanzare' ? 'auto-import' : 'recrutare-management',
              category === 'hotelier' ? 'regim-hotelier' : null,
              category === 'inchiriere' ? 'inchiriere-proprietar' : null,
              explicitOwnerSignal ? 'semnal-proprietar' : discoveryMode ? 'descoperire-broad' : 'filtru-proprietari',
              suspectSpam ? 'suspect_spam' : null,
            ].filter(Boolean) as string[];

            // ───── PRE-SAVE VALIDATION (Cerință 3) ─────
            // Reject/park anunțuri fără date esențiale pentru pipeline. Nu le
            // publicăm live (is_active=false) ca să nu polueze coada, dar le
            // păstrăm pentru diagnostic în panoul de reconciliere.
            // Pagină generică sau preț nerealist (preț de card din pagină de categorie) → INVALID, nu se salvează.
            if (isGenericSearchPage(url, result.title || rawResult.title || '')) { tally(canonicalPlatform(platform, url), 'rejected', 'pagina_de_categorie'); genericPageSkipped++; return; }
            const minRealisticPrice = category === 'vanzare' ? 15000 : 100;
            // Cap superior: chirii > 10.000 €/lună (de obicei preț de vânzare salvat greșit
            // ca lună) sau vânzări > 3.000.000 € → preț de card din pagină de categorie.
            const maxRealisticPrice = category === 'vanzare' ? 3_000_000 : 10_000;
            if (price && price > 0 && (price < minRealisticPrice || price > maxRealisticPrice)) {
              console.log(JSON.stringify({ kind: 'invalid_price_skipped', url, price, category, reason: price > maxRealisticPrice ? 'price_above_max' : 'price_below_min' }));
              tally(canonicalPlatform(platform, url), 'rejected', 'pret_nerealist');
              genericPageSkipped++;
              return;
            }
            const validationIssues: string[] = [];
            if (category === 'vanzare') {
              if (!price || price <= 0) validationIssues.push('missing_price');
              if (price && price < 15000) validationIssues.push('price_below_realistic');
              if (!zone) validationIssues.push('unknown_zone');
              if (!size || size <= 0) validationIssues.push('missing_size');
            }
            if (geoUnproven && !validationIssues.includes('unknown_zone')) validationIssues.push('unknown_zone');
            const failedValidation = validationIssues.length > 0;
            const validationRejectionReason = failedValidation
              ? `invalid_data: ${validationIssues.join(',')}`
              : null;

            // Shared quality gate (mirror of DB trigger zzz_prospect_data_quality).
            const qualityPlatform = canonicalPlatform(platform, url);
            const quality = assessProspect({
              title: cleanTitle(extracted.title || result.title), source_url: url, source_platform: qualityPlatform,
              category, price, size, rooms: extracted.rooms, zone,
            }, { disabledSources });
            if (quality.status === 'junk') {
              console.log(JSON.stringify({ kind: 'quality_junk_skipped', url, flags: quality.flags }));
              tally(qualityPlatform, 'rejected', 'calitate_respins');
              genericPageSkipped++;
              return;
            }

            // Duplicat republicat pe alt URL: același proprietar, preț, camere,
            // zonă și categorie ca un rând activ cunoscut. Nu intră a doua
            // oară; suprafața clar diferită înseamnă alt apartament, nu duplicat.
            const duplicateCandidate = {
              phone: normalizeRoPhone(extracted.contactPhone), price,
              rooms: extracted.rooms, zone: quality.zone, category, size,
            };
            const duplicateKey = prospectDuplicateKey(duplicateCandidate);
            const knownDuplicate = duplicateKey ? existingDuplicatesByKey.get(duplicateKey) : null;
            if (knownDuplicate && existingUrlKey(knownDuplicate.source_url || '') !== url
              && isSameProspectDuplicate(duplicateCandidate, {
                phone: knownDuplicate.phone_normalized || knownDuplicate.contact_phone,
                price: knownDuplicate.price, rooms: knownDuplicate.rooms,
                zone: knownDuplicate.zone, category: knownDuplicate.category, size: knownDuplicate.size,
              })) {
              duplicateSkipped++;
              tally(qualityPlatform, 'rejected', 'duplicat_acelasi_proprietar');
              console.log(JSON.stringify({ kind: 'duplicate_owner_listing_skipped', url, duplicate_of: knownDuplicate.source_url ?? null }));
              return;
            }
            // Rezervăm cheia înainte de upsert, ca loturile paralele să nu
            // insereze amândouă același apartament de pe URL-uri diferite.
            const duplicateReservation = duplicateKey && !knownDuplicate
              ? { source_url: url, phone_normalized: duplicateCandidate.phone, price,
                  rooms: extracted.rooms, zone: quality.zone, category, size }
              : null;
            if (duplicateKey && duplicateReservation) existingDuplicatesByKey.set(duplicateKey, duplicateReservation);

            const { data: inserted, error: insertErr } = await supabase
              .from('prospect_listings')
              .upsert({
                source_platform: canonicalPlatform(platform, url),
                source_url: url,
                title: cleanTitle(extracted.title || result.title) || 'Anunț fără titlu',
                description: cleanCollectedText(extracted.description || markdown.substring(0, 500)) || null,
                price,
                currency: 'EUR',
                location: cleanCollectedText(extracted.location) || 'Timișoara',
                zone: quality.zone,
                rooms: extracted.rooms,
                size,
                floor: extracted.floor,
                year_built: extracted.yearBuilt,
                features,
                images: extracted.images,
                contact_name: cleanCollectedText(extracted.contactName) || null,
                contact_phone: extracted.contactPhone,
                contact_email: extracted.contactEmail,
                phone_normalized: normalizeRoPhone(extracted.contactPhone),
                score,
                lead_score: score,
                score_breakdown: breakdown,
                ai_score_breakdown: {
                  source: 'scrape-prospects',
                  discovery_mode: discoveryMode,
                  owner_filter_intent: ownerFilterIntent,
                  explicit_owner_signal: explicitOwnerSignal,
                  estimated_monthly_extra: monthlyExtra,
                  estimated_extra_profit_3y: extraProfit3Y,
                  spam_shield_permissive: permissiveSpamShield,
                  suspect_spam: suspectSpam,
                },
                status: 'new',
                // A query containing „proprietar” is search intent, not proof.
                // Only explicit wording on the listing can confirm ownership.
                prospect_type: explicitOwnerSignal ? 'proprietar' : 'necunoscut',
                category,
                lifecycle_status: suspectSpam || failedValidation || ownerReviewOnly ? 'to_review' : 'new',
                is_active: failedValidation ? false : true,
                last_failure_reason: blacklistReason,
                rejection_reason: validationRejectionReason,
                search_keywords: [query],
                tags: failedValidation
                  ? [...baseTags, 'invalid-data', 'needs-manual-review']
                  : baseTags,
                admin_notes: failedValidation
                  ? `⚠️ VALIDARE EȘUATĂ: ${validationIssues.join(', ')}. Anunț parcat (is_active=false) — completează datele lipsă pentru a-l publica.`
                  : suspectSpam
                  ? `⚠️ SUSPECT SPAM (mod permisiv activ) — motiv: ${blacklistReason}. Necesită aprobare manuală din Rescue Log înainte de rutare la Andrei.`
                  : category !== 'vanzare'
                    ? `Prospect ${category === 'hotelier' ? 'regim hotelier' : 'închiriere'} de la proprietar — NU se publică pe site. Lead pentru Andrei: propunere administrare ${category === 'hotelier' ? 'regim hotelier' : 'totală/parțială'}.`
                    : explicitOwnerSignal
                      ? 'Import automat: semnal explicit proprietar/persoană fizică.'
                    : discoveryMode
                      ? 'Import automat: descoperire broad din marketplace; fără semnal de agenție, necesită verificare rapidă înainte de publicare.'
                      : 'Import automat: rezultat din query filtrat pe proprietari/persoane fizice; necesită verificare rapidă.',
                published_at: extractPublishedAt(`${markdown}\n${result.markdown || ''}`),
                scraped_at: new Date().toISOString(),
                last_seen_at: new Date().toISOString(),
              }, { onConflict: 'source_url', ignoreDuplicates: true })
              .select('id, title, description, price, contact_phone, zone, rooms, source_platform, lead_score, source_url, prospect_type, is_active, lifecycle_status')
              .maybeSingle();


            if (insertErr) {
              if (duplicateKey && duplicateReservation && existingDuplicatesByKey.get(duplicateKey) === duplicateReservation) {
                existingDuplicatesByKey.delete(duplicateKey);
              }
              console.error(`Insert error for ${url}:`, insertErr.message);
              errors.push(`${url}: ${insertErr.message}`);
            } else if (inserted) {
              insertedCount++;
              tally(canonicalPlatform(platform, url), 'new');
              results.push({
                ...inserted,
                url: inserted.source_url,
                phone: inserted.contact_phone,
                prospect_type: explicitOwnerSignal ? 'proprietar' : 'necunoscut',
                owner_verified: explicitOwnerSignal,
                is_active: !failedValidation,
                lifecycle_status: suspectSpam || failedValidation || ownerReviewOnly ? 'to_review' : 'new',
              });
              existingUrls.add(url);
              if (!customQuery && (phoneOnlyHydration ? !phoneFromSearchPayload : needsDetails)) {
                queueHydration({
                  kind: 'new', url, sourceUrl: inserted.source_url || url,
                  rowId: inserted.id ?? null, allowInactive: true, category,
                  ownerReviewOnly, suspectSpam, failedValidation,
                  validationIssues: [...validationIssues],
                  phoneOnly: phoneOnlyHydration,
                });
              }
            } else {
              // Already known URL. Previously we dropped it silently, so
              // `last_seen_at` never advanced and a phone discovered on a later
              // pass was lost. Refresh the "still live" markers instead.
              duplicateSkipped++;
              const refreshedPhone = normalizeRoPhone(extracted.contactPhone);
              const { data: existingRow } = await supabase
                .from('prospect_listings')
                .select('id, search_keywords, phone_normalized, source_platform, title, description, price, size, contact_phone, zone, rooms, prospect_type, is_active, lifecycle_status, created_at, last_seen_at, images')
                .eq('source_url', url)
                .maybeSingle();
              if (existingRow) {
                const prevKeywords: string[] = Array.isArray(existingRow.search_keywords)
                  ? existingRow.search_keywords.filter((k: unknown) => typeof k === 'string')
                  : [];
                const mergedKeywords = query && !prevKeywords.includes(query)
                  ? [...prevKeywords, query].slice(-25)
                  : prevKeywords;
                const patch: Record<string, unknown> = {
                  last_seen_at: new Date().toISOString(),
                  search_keywords: mergedKeywords,
                  source_platform: canonicalPlatform(existingRow.source_platform || platform, url),
                };
                // Zona goală se completează la revedere din titlu/URL/text,
                // niciodată suprascrisă (21 dec 2026).
                if (!existingRow.zone) {
                  const foundZone = detectZone(
                    `${result.title || ''} ${url} ${(markdown || '').substring(0, 1500)} ${existingRow.title || ''} ${(existingRow.description || '').substring(0, 1500)}`,
                  );
                  if (foundZone) patch.zone = foundZone;
                }
                // Prețul/suprafața/camerele goale se completează la
                // revedere din card + detaliu + descrierea salvată,
                // niciodată suprascrise (25 dec 2026).
                Object.assign(patch, completeListingFields(
                  existingRow,
                  `${result.title || ''}\n${markdown || ''}\n${detailText || ''}`,
                  `${existingRow.title || ''}\n${(existingRow.description || '').substring(0, 1500)}`,
                  url,
                ));
                const patchPrice = (patch.price as number | undefined) ?? existingRow.price;
                const patchSize = (patch.size as number | undefined) ?? existingRow.size;
                if ((patch.price || patch.size) && patchPrice && patchSize) {
                  patch.price_per_sqm = Math.round(patchPrice / patchSize);
                }
                // Completăm data publicării dacă lipsea (filtrarea anunțurilor vechi).
                const freshPublishedAt = extractPublishedAt(`${markdown}\n${result.markdown || ''}`);
                if (freshPublishedAt) patch.published_at = freshPublishedAt;
                // Only fill a missing phone — never overwrite a verified one.
                if (!existingRow.phone_normalized && refreshedPhone) {
                  patch.contact_phone = extracted.contactPhone;
                  if (extracted.contactEmail && !(existingRow as { contact_email?: string | null }).contact_email) {
                    patch.contact_email = extracted.contactEmail;
                  }
                  patch.phone_normalized = refreshedPhone;
                  if (extracted.contactName) patch.contact_name = extracted.contactName;
                }
                const { error: refreshErr } = await supabase
                  .from('prospect_listings')
                  .update(patch)
                  .eq('id', existingRow.id);
                if (refreshErr) {
                  console.warn(`[refresh-duplicate] ${url}: ${refreshErr.message}`);
                  tally(canonicalPlatform(platform, url), 'rejected', 'duplicat_deja_in_baza');
                } else tally(canonicalPlatform(platform, url), 'updated');
                const stillMissingAfterRefresh = (existingRow.price == null && patch.price == null)
                  || (existingRow.size == null && patch.size == null)
                  || (existingRow.rooms == null && patch.rooms == null)
                  || (!existingRow.phone_normalized && !patch.phone_normalized)
                  || (url.includes('publi24.ro') && (!Array.isArray(existingRow.images) || existingRow.images.length < 2));
                if (!customQuery && stillMissingAfterRefresh
                  && existingRow.prospect_type !== 'agentie'
                  && existingRow.lifecycle_status !== 'expired'
                  && existingRow.lifecycle_status !== 'rejected') {
                  queueHydration({
                    kind: 'known', url, sourceUrl: existingRow.source_url || url,
                    rowId: existingRow.id ?? null, allowInactive: true,
                  });
                }
                // Căutarea manuală trebuie să arate linkul fiecărui anunț găsit,
                // inclusiv al celor deja salvate ("deja în listă").
                if (
                  customQuery &&
                  existingRow.prospect_type !== 'agentie' &&
                  existingRow.is_active !== false &&
                  existingRow.lifecycle_status !== 'expired' &&
                  existingRow.lifecycle_status !== 'rejected'
                ) {
                  results.push({
                    title: existingRow.title || result.title || titleFromListingUrl(url),
                    description: existingRow.description || result.markdown || result.description || null,
                    url,
                    source_url: url,
                    price: existingRow.price ?? extracted.price ?? null,
                    phone: existingRow.contact_phone ?? extracted.contactPhone ?? null,
                    contact_phone: existingRow.contact_phone ?? extracted.contactPhone ?? null,
                    zone: existingRow.zone ?? extracted.location ?? null,
                    rooms: existingRow.rooms ?? extracted.rooms ?? null,
                    source_platform: canonicalPlatform(existingRow.source_platform || platform, url),
                    prospect_type: existingRow.prospect_type ?? 'necunoscut',
                    is_active: existingRow.is_active !== false,
                    lifecycle_status: existingRow.lifecycle_status ?? 'new',
                    created_at: existingRow.created_at ?? null,
                    last_seen_at: existingRow.last_seen_at ?? null,
                  } as any);
                }
              }
            }
            },
            hydrationKey: (job) => job.url,
            shouldHydrate: (job, hydratedThisQuery) => job.phoneOnly
              ? hydratePhones && Date.now() - scanStartedAt < MAX_BACKGROUND_RUNTIME_MS - 10_000
              : shouldHydrateDetail({
                  needsDetails: true,
                  elapsedMs: Date.now() - scanStartedAt,
                  maxRuntimeMs: MAX_BACKGROUND_RUNTIME_MS,
                  hydratedThisQuery,
                  url: job.url,
                }),
            hydrate: completeFromDetail,
            onHydrationSkipped: (job, hydratedThisQuery) => {
              // Cardul e deja procesat ieftin; completarea rămâne
              // la revizită. Nu e respingere pe buget de timp.
              console.log(JSON.stringify({
                kind: 'detail_hydration_skipped', url: job.url,
                elapsed_ms: Date.now() - scanStartedAt,
                hydrated_this_query: hydratedThisQuery,
              }));
            },
            onHydrationError: (job, error) => {
              console.warn(JSON.stringify({
                kind: 'detail_hydration_failed', url: job.url,
                error: error instanceof Error ? error.message : String(error),
              }));
            },
            onCheapError: (card, error) => {
              // Un card care aruncă nu mai oprește restul paginii
              // deja citite; eroarea se numără pe motivul ei.
              tally(canonicalPlatform(platform, card.url), 'rejected', 'eroare_procesare');
              logScrapeError('card_processing', error, { platform, keyword: query, url: card.url });
              errors.push(`${card.url}: ${error instanceof Error ? error.message : String(error)}`);
            },
          });
        } catch (err: any) {
          logScrapeError('platform_loop', err, { platform, keyword: query });
          jobErrors.push({
            platform, keyword: query, message: String(err?.message ?? err),
            phase: 'platform_loop',
          });
          errors.push(`${platform} [${(query || '').slice(0, 60)}]: ${err.message}`);
        }
      });

      await Promise.all(batchPromises);
      if (timedOut) break;
      await updateJob({
        processed_queries: Math.min(i + batch.length, queries.length),
        current_keyword: null,
        current_platform: null,
        new_listings: results.length,
        archived_skipped: archivedSkipped,
        duplicate_skipped: duplicateSkipped,
        blacklisted_skipped: blacklistedSkipped,
      });
      // No inter-batch sleep: free engines hit different hosts, no shared quota.
    }

    // Alertă Admin (Sănătate scraper) când Apify eșuează la toate paginile sau lipsește cheia.
    try {
      const target = 'apify_olx';
      const failedAll = !runState().apifyPaused && (runState().apify.missingToken || (runState().apify.olxAttempts > 0 && runState().apify.olxOk === 0));
      const { data: openInc } = await supabase.from('scraper_health_incidents')
        .select('id, occurrences').eq('target', target).eq('status', 'open').limit(1).maybeSingle();
      if (failedAll) {
        const authBad = runState().apify.lastStatus === 401 || runState().apify.lastStatus === 403;
        const remediation = runState().apify.missingToken
          ? 'Cheia APIFY_API_TOKEN lipsește. Salveaz-o din nou.'
          : authBad
            ? 'Apify respinge cheia (cheie greșită sau expirată). Creează o cheie nouă în contul Apify.'
            : runState().apify.lastStatus === 402
              ? 'Contul Apify nu mai are credite. Adaugă credite.'
              : `Apify a eșuat la toate paginile OLX (cod ${runState().apify.lastStatus || 'rețea'}).`;
        const detail = { ...runState().apify, at: new Date().toISOString() };
        if (openInc) {
          await supabase.from('scraper_health_incidents').update({
            occurrences: (openInc.occurrences ?? 1) + 1, last_seen_at: new Date().toISOString(), detail, remediation,
          }).eq('id', openInc.id);
        } else {
          await supabase.from('scraper_health_incidents').insert({
            kind: runState().apify.missingToken || authBad ? 'apify_auth_failed' : 'apify_failed',
            target, severity: 'critical', detail, remediation,
          });
        }
      } else if (openInc && runState().apify.olxOk > 0) {
        await supabase.from('scraper_health_incidents').update({
          status: 'resolved', resolved_at: new Date().toISOString(),
        }).eq('id', openInc.id);
      }
    } catch (e) {
      console.warn(JSON.stringify({ kind: 'apify_alert_error', message: (e as Error).message }));
    }

    // Alertă pe platformă când serviciul de deblocare răspunde 402 (fără credite).
    // Doar se înregistrează — celelalte platforme au rulat deja normal.
    for (const [platform, rep] of Object.entries(runState().platformReport)) {
      try {
        const target = `proxy_402_${platform.toLowerCase()}`;
        const { data: openInc } = await supabase.from('scraper_health_incidents')
          .select('id, occurrences').eq('target', target).eq('status', 'open').limit(1).maybeSingle();
        const now = new Date().toISOString();
        if (rep.last_error && /HTTP 402/.test(rep.last_error) && rep.cards === 0) {
          const remediation = `${platform}: cauza numită în eroare e cotă lunară Firecrawl atinsă sau pauză după 402 real de la furnizor. Verifică soldul Firecrawl înainte de orice reîncărcare; celelalte platforme continuă normal.`;
          const detail = { ...rep, at: now };
          if (openInc) {
            await supabase.from('scraper_health_incidents').update({
              occurrences: (openInc.occurrences ?? 1) + 1, last_seen_at: now, detail, remediation,
            }).eq('id', openInc.id);
          } else {
            await supabase.from('scraper_health_incidents').insert({
              kind: 'proxy_no_credits', target, severity: 'warning', detail, remediation,
            });
          }
        } else if (openInc && runState().firecrawlSuccessDomains.has(hostOf(`https://${platform}`).replace(/^www\./, ''))) {
          await supabase.from('scraper_health_incidents').update({ status: 'resolved', resolved_at: now }).eq('id', openInc.id);
        }
        // Diagnostic 30 dec: 500/timeout cu 0 carduri nu deschidea niciun
        // incident (doar 402 o făcea) — 5 rulări moarte în tăcere.
        const failTarget = `proxy_provider_failure_${platform.toLowerCase()}`;
        const { data: failInc } = await supabase.from('scraper_health_incidents')
          .select('id, occurrences').eq('target', failTarget).eq('status', 'open').limit(1).maybeSingle();
        if (isZeroCardProviderFailure(rep)) {
          const remediation = `${platform}: furnizorul de deblocare a eșuat (5xx/timeout) și rularea a citit 0 carduri, inclusiv după varianta de rezervă basic. Verifică logul proxy_firecrawl_failed/basic_fallback; celelalte platforme continuă normal.`;
          const detail = { ...rep, at: now };
          if (failInc) {
            await supabase.from('scraper_health_incidents').update({
              occurrences: (failInc.occurrences ?? 1) + 1, last_seen_at: now, detail, remediation,
            }).eq('id', failInc.id);
          } else {
            await supabase.from('scraper_health_incidents').insert({
              kind: 'proxy_provider_failure', target: failTarget, severity: 'warning', detail, remediation,
            });
          }
        } else if (failInc && rep.cards > 0) {
          await supabase.from('scraper_health_incidents').update({ status: 'resolved', resolved_at: now }).eq('id', failInc.id);
        }
      } catch (e) {
        console.warn(JSON.stringify({ kind: 'platform_alert_error', platform, message: (e as Error).message }));
      }
    }

    // Raport per sursă pentru fiecare colectare (noi / actualizate / respinse), păstrat în prospect_collection_reports.
    let collectionReport: ReturnType<typeof buildCollectionRows> = [];
    try {
      const startedAt = new Date(scanStartedAt).toISOString();
      const { data: savedRows } = await supabase.from('prospect_listings')
        .select('source_platform, data_quality_status, median_eligible')
        .gte('created_at', startedAt).limit(1000);
      const apifyStats = { ...runState().apify };
      const olxFeed = { ...runState().olxFeed };
      // Feed-ul OLX citit cu succes, dar fără oferte de la privați, nu este o eroare de colectare.
      const reportStats = Object.fromEntries(Object.entries(runState().platformReport).map(([label, rep]) => {
        if (canonicalPlatform(label, '') !== 'OLX' || olxFeed.offers === 0) return [label, rep];
        return [label, { ...rep, cards: Math.max(rep.cards, olxFeed.offers), failures: olxFeed.kept > 0 ? rep.failures : 0,
          last_error: olxFeed.kept > 0 ? rep.last_error : `OLX: ${olxFeed.offers} oferte citite, niciuna de la proprietar privat` }];
      }));
      collectionReport = buildCollectionRows({
        runId: crypto.randomUUID(), triggeredBy, startedAt, finishedAt: new Date().toISOString(),
        tallies: runState().collection, platformReport: reportStats,
        savedRows: savedRows ?? [], canonical: (label) => canonicalPlatform(label, ''),
        providerStats: apifyStats.attempts > 0 || apifyStats.missingToken ? { OLX: { apify: apifyStats, feed: olxFeed } } : undefined,
      });
      if (collectionReport.length > 0) {
        const { error: reportErr } = await supabase.from('prospect_collection_reports').insert(collectionReport);
        if (reportErr) console.warn(JSON.stringify({ kind: 'collection_report_error', message: reportErr.message }));
      }
      console.log(JSON.stringify({ kind: 'collection_report', triggered_by: triggeredBy, sources: collectionReport.map((r) => ({
        source: r.source_platform, new: r.new_listings, updated: r.updated_listings, rejected: r.rejected_listings,
      })) }));
    } catch (e) {
      console.warn(JSON.stringify({ kind: 'collection_report_error', message: (e as Error).message }));
    }

    const payload = {
      success: true,
      collection_report: collectionReport,
      firecrawl_balance: fcBalance,
      paused_sources: disabledSources,
      scan_mode: scanMode,
      scan_mode_override: scanModeOverride,
      auto_fallback_enabled: enableAutoFallback, auto_fallback_threshold: autoFallbackThreshold,
      new_listings: insertedCount,
      updated_listings: updatedCount,
      count: results.length,
      blacklisted_skipped: blacklistedSkipped,
      blacklisted_reviewed: blacklistedReviewed,
      spam_shield_permissive_mode: permissiveSpamShield,
      discovery_mode: discoveryMode,
      archived_skipped: archivedSkipped,
      duplicate_skipped: duplicateSkipped,
      // ── Granular funnel diagnostics (where leads die) ─────
      funnel_breakdown: {
        generic_page: genericPageSkipped,
        no_owner_signal: noOwnerSignalSkipped,
        agency_signal: agencySignalSkipped,
        geo_filter: geoFilterSkipped,
        duplicate: duplicateSkipped,
        blacklisted: blacklistedSkipped,
        session_deduped: sessionDedupedSkipped,
        accepted: results.length,
      },
      bing_circuit_open: bingConsecutiveEmpty >= BING_CIRCUIT_LIMIT,
      existing_sources_checked: existingUrls.size,
      session_deduped_skipped: sessionDedupedSkipped,
      engine_stats: engineStats,
      blocked_alerts: blockedAlerts,
      platform_report: runState().platformReport,
      apify_stats: { ...runState().apify },
      agency_filter: {
        blocked_phones: blockedPhones.size,
        blocked_domains: blockedDomains.size,
        whitelisted_phones: whitelistedPhones.size,
        whitelisted_domains: whitelistedDomains.size,
      },
      listings: results,
      errors: errors.length > 0 ? errors : undefined,
    };

    return payload;
    }; // ── end runScan ──

    if (asyncMode && jobId) {
      // Fire-and-forget; UI polls the job row for progress.
      // @ts-ignore — EdgeRuntime is a Deno Deploy global.
      (globalThis as any).EdgeRuntime?.waitUntil?.((async () => {
        try {
          const payload = await runScan();
          if (timedOut) return;
          await updateJob({
            status: 'completed',
            finished_at: new Date().toISOString(),
            processed_queries: queries.length,
            current_keyword: null,
            current_platform: null,
            new_listings: payload.new_listings ?? 0,
            archived_skipped: payload.archived_skipped ?? 0,
            duplicate_skipped: payload.duplicate_skipped ?? 0,
            blacklisted_skipped: payload.blacklisted_skipped ?? 0,
            errors: jobErrors,
            result: payload,
          });
        } catch (e) {
          logScrapeError('async_runScan', e, { phase: 'async_root' });
          await updateJob({
            status: 'failed',
            finished_at: new Date().toISOString(),
            error_message: (e as Error)?.message ?? String(e),
            errors: jobErrors,
          });
        }
      })());
      return new Response(
        JSON.stringify({
          success: true,
          accepted: true,
          job_id: jobId,
          total_queries: queries.length,
          message: 'Scan started in background',
        }),
        { status: 202, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Sync mode
    const syncPayload = await runScan();
    if (jobId) {
      await updateJob({
        status: 'completed',
        finished_at: new Date().toISOString(),
        processed_queries: queries.length,
        new_listings: syncPayload.new_listings ?? 0,
        archived_skipped: syncPayload.archived_skipped ?? 0,
        duplicate_skipped: syncPayload.duplicate_skipped ?? 0,
        blacklisted_skipped: syncPayload.blacklisted_skipped ?? 0,
        errors: jobErrors,
        result: syncPayload,
      });
    }
    return new Response(
      JSON.stringify(syncPayload),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error(JSON.stringify({
      kind: 'scrape_prospects_error',
      where: 'outer_handler',
      message: error?.message ?? String(error),
      stack: error?.stack?.split('\n').slice(0, 5).join(' | '),
    }));
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}));
