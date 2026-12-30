import { supabase } from "@/lib/supabaseClient";
import { hasImplausiblePrice, isActiveOwnerListing, isIndividualOwnerListing, isResidentialRealEstate, ownerVerification } from "@/lib/ownerListingRules";
import { isWhatsappCapable, normalizeRoPhone } from "@/lib/ownerOutreachTemplates";
import { isAgencyProspect, OUTREACH_MIN_SCORE } from "../../supabase/functions/_shared/ownerOutreachEligibility";
import { needsPhoneForContact } from "@/lib/needsPhone";
import { isEligibleOwner, isPendingClassification, isReadyFirstMessage } from "@/lib/classifyRubrics";
import { CONTACTED_OUTREACH_STATUSES, isClosedCycle, reviewBlockReason, sortReviewRows } from "@/lib/reviewBlockReason";

/** Filtrele rubricilor din cardul de clasificare: fiecare deschide lista exactă pe care o numără. */
export type OwnerFlowFilter = "needs-phone" | "eligible" | "ready-first-message" | "to-classify";

export const OWNER_FLOW_QUERY_KEY = ["owner-flow"] as const;
const COLUMNS = "id,title,description,zone,location,rooms,price,currency,contact_name,contact_phone,phone_normalized,contact_email,prospect_type,source_platform,lead_score,lifecycle_status,source_url,category,created_at,is_active,dismissed_at,do_not_call,ai_score_breakdown,rejection_reason,score,images,quality_score,quality_analysis,quality_analyzed_at,scraped_at,seller_type,agency_suspicion_score,owner_sentiment,tags,outreach_status,short_code,private_confirmed_at,published_at,expiry_check_status,auto_blacklisted_at,size,agency_classified_at";

export function candidateOf(r: { title: string | null; description: string | null; source_url: string | null; prospect_type: string | null; seller_type?: string | null; private_confirmed_at?: string | null; is_active: boolean | null; lifecycle_status: string | null; ai_score_breakdown: unknown }) {
  const b = r.ai_score_breakdown;
  return { ...r, url: r.source_url, owner_verified: b !== null && typeof b === "object" && "explicit_owner_signal" in b && b.explicit_owner_signal === true };
}

async function activeCandidates() {
  const rows = [];
  for (let page = 0; ; page++) {
    const { data, error } = await supabase.from("prospect_listings").select(COLUMNS)
      .eq("is_active", true).is("dismissed_at", null).eq("do_not_call", false).or("prospect_type.is.null,prospect_type.neq.agentie")
      .order("created_at", { ascending: false }).order("id").range(page * 500, page * 500 + 499);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 500) break;
  }
  return rows.filter((r) => {
    const c = candidateOf(r);
    return !r.dismissed_at && !isAgencyProspect(r) && isActiveOwnerListing(c) && isResidentialRealEstate(c) && isIndividualOwnerListing(c) && ownerVerification(c) !== "agency" && !hasImplausiblePrice(c);
  });
}

/**
 * Lista din spatele butonului „Necesită telefon pentru contactare”: aceleași
 * candidate active ca restul fluxului (neagenție, rezidențial, individual),
 * fără mobil valid și în limita de 30 de zile. Numărul din card vine din
 * aceeași interogare, deci număr și listă nu pot diverge.
 */
export async function fetchOwnerNeedsPhone() {
  return (await activeCandidates())
    .filter((r) => needsPhoneForContact(r))
    .sort((a, b) => (b.lead_score ?? 0) - (a.lead_score ?? 0)
      || String(b.created_at).localeCompare(String(a.created_at)));
}

export async function fetchOwnerReview() {
  // Doar ce chiar cere verificare: un anunț confirmat manual sau clasificat
  // `privat` nu reintră în coadă doar pentru că lifecycle-ul a rămas
  // `to_review` (RPC-ul de confirmare nu îl schimbă).
  const rows = (await activeCandidates()).filter((r) => ownerVerification(candidateOf(r)) === "review");
  // Garda listei „de verificat”: un anunț al cărui număr e deja agenție,
  // do-not-call sau deja contactat vreodată (aceeași dovadă ca deduplicarea
  // „o dată per proprietar” din excludeContacted) nu e o decizie reală de
  // confirmare. Rămâne în listă, cu motivul blocării atașat, ca numărul din
  // antet să rămână egal cu lista deschisă. `owner_first_contact_claims` e
  // doar service_role, deci claim-ul se dovedește prin istoricul de contact.
  const phones = rows.map((r) => normalizeRoPhone(r.phone_normalized || r.contact_phone)).filter((p): p is string => p !== null);
  const variants = [...new Set(phones.flatMap((p) => [p, p.slice(1), `0${p.slice(3)}`, `00${p.slice(1)}`]))];
  const agencyPhones = new Set<string>();
  const doNotCallPhones = new Set<string>();
  const contactedPhones = new Set<string>();
  const contactedIds = new Set<string>();
  for (let start = 0; start < variants.length; start += 100) {
    const slice = variants.slice(start, start + 100);
    const { data: blocked, error: blockedError } = await supabase.from("agency_blocklist").select("phone_normalized").in("phone_normalized", slice);
    if (blockedError) throw blockedError;
    for (const b of blocked ?? []) {
      const phone = normalizeRoPhone(b.phone_normalized);
      if (phone) agencyPhones.add(phone);
    }
    const { data: siblings, error: siblingError } = await supabase.from("prospect_listings")
      .select("id,phone_normalized,seller_type,prospect_type,do_not_call,outreach_status").in("phone_normalized", slice);
    if (siblingError) throw siblingError;
    const ownIds = new Set(rows.map((r) => r.id));
    for (const s of siblings ?? []) {
      if (ownIds.has(s.id)) continue;
      const phone = normalizeRoPhone(s.phone_normalized);
      if (!phone) continue;
      if (s.seller_type === "agentie" || s.prospect_type === "agentie" || s.outreach_status === "blocked_agency") agencyPhones.add(phone);
      if (s.do_not_call) doNotCallPhones.add(phone);
    }
    const { data: messages, error: messageError } = await supabase.from("owner_outreach_messages").select("phone_normalized").in("phone_normalized", slice);
    if (messageError) throw messageError;
    for (const m of messages ?? []) {
      const phone = normalizeRoPhone(m.phone_normalized);
      if (phone) contactedPhones.add(phone);
    }
  }
  for (let start = 0; start < rows.length; start += 100) {
    const { data, error } = await supabase.from("owner_outreach_messages").select("prospect_listing_id,phone_normalized")
      .in("prospect_listing_id", rows.slice(start, start + 100).map((r) => r.id));
    if (error) throw error;
    for (const m of data ?? []) {
      contactedIds.add(m.prospect_listing_id);
      const phone = normalizeRoPhone(m.phone_normalized);
      if (phone) contactedPhones.add(phone);
    }
  }
  for (const c of await conversationsFor(phones)) {
    const phone = normalizeRoPhone(c.phone_normalized);
    if (phone && (c.last_inbound_at || c.last_outbound_at)) contactedPhones.add(phone);
  }
  return sortReviewRows(rows.map((r) => {
    const phone = normalizeRoPhone(r.phone_normalized || r.contact_phone);
    const block = reviewBlockReason({
      phone,
      agencyPhone: !!phone && agencyPhones.has(phone),
      doNotCall: !!r.do_not_call || (!!phone && doNotCallPhones.has(phone)),
      alreadyContacted: contactedIds.has(r.id)
        || (!!phone && contactedPhones.has(phone))
        || CONTACTED_OUTREACH_STATUSES.has(r.outreach_status ?? ""),
      closedCycle: isClosedCycle(r),
    });
    return { ...r, review_block_code: block?.code ?? null, review_block_label: block?.label ?? null };
  }));
}

/**
 * Listele din spatele rubricilor „Eligibili”, „Gata de primul mesaj” și
 * „De clasificat”: aceleași candidate active ca restul fluxului, definițiile
 * unice din classifyRubrics. Numerele din card vin din aceleași interogări,
 * deci număr și listă nu pot diverge.
 */
export async function fetchOwnerEligible() {
  return (await activeCandidates())
    .filter((r) => isEligibleOwner(r))
    .sort((a, b) => (b.lead_score ?? 0) - (a.lead_score ?? 0)
      || String(b.created_at).localeCompare(String(a.created_at)));
}

export async function fetchOwnerToClassify() {
  return (await activeCandidates())
    .filter((r) => isPendingClassification(r))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

async function conversationsFor(phones: string[]) {
  const conversations = [];
  const variants = [...new Set(phones.flatMap((p) => [p, p.slice(1), `0${p.slice(3)}`, `00${p.slice(1)}`]))];
  for (let start = 0; start < variants.length; start += 100) {
    const { data, error } = await supabase.from("wa_conversations").select("phone_normalized,last_inbound_at,last_outbound_at").in("phone_normalized", variants.slice(start, start + 100));
    if (error) throw error;
    conversations.push(...(data ?? []));
  }
  return conversations;
}

/**
 * Scoate proprietarii deja contactați vreodată (mesaj de prospectare pe
 * anunț sau pe număr, conversație WhatsApp existentă) și deduplică pe
 * număr — regula „o dată per proprietar, vreodată”, aceeași pentru lista
 * manuală Contactează și pentru rubrica „Gata de primul mesaj”.
 */
async function excludeContacted<T extends { id: string; phone_normalized: string | null; contact_phone: string | null; lead_score: number | null; outreach_status?: string | null }>(candidates: T[]) {
  const contacted = new Set<string>();
  const blockedPhones = new Set<string>();
  for (let start = 0; start < candidates.length; start += 100) {
    const { data, error } = await supabase.from("owner_outreach_messages").select("prospect_listing_id,phone_normalized").in("prospect_listing_id", candidates.slice(start, start + 100).map((r) => r.id));
    if (error) throw error;
    for (const m of data ?? []) {
      contacted.add(m.prospect_listing_id);
      const phone = normalizeRoPhone(m.phone_normalized);
      if (phone) blockedPhones.add(phone);
    }
  }
  // Contact automat: coada WhatsApp dovedește trimiterea chiar fără mesaj
  // în istoricul manual (cazul Dacia 380 €, scor 84, whatsapp_sent).
  for (let start = 0; start < candidates.length; start += 100) {
    const { data, error } = await supabase.from("wa_outbound_queue").select("prospect_listing_id").in("prospect_listing_id", candidates.slice(start, start + 100).map((r) => r.id));
    if (error) throw error;
    for (const m of data ?? []) contacted.add(m.prospect_listing_id);
  }
  const phones = candidates.map((r) => normalizeRoPhone(r.phone_normalized || r.contact_phone)).filter((p): p is string => p !== null);
  const variants = [...new Set(phones.flatMap((p) => [p, p.slice(1), `0${p.slice(3)}`, `00${p.slice(1)}`]))];
  for (let start = 0; start < variants.length; start += 100) {
    const { data, error } = await supabase.from("owner_outreach_messages").select("phone_normalized").in("phone_normalized", variants.slice(start, start + 100));
    if (error) throw error;
    for (const message of data ?? []) {
      const phone = normalizeRoPhone(message.phone_normalized);
      if (phone) blockedPhones.add(phone);
    }
  }
  for (const c of await conversationsFor(phones)) {
    const phone = normalizeRoPhone(c.phone_normalized);
    if (phone && (c.last_inbound_at || c.last_outbound_at)) blockedPhones.add(phone);
  }
  const seen = new Set<string>();
  return candidates.sort((a, b) => (b.lead_score ?? 0) - (a.lead_score ?? 0)).filter((r) => {
    const phone = normalizeRoPhone(r.phone_normalized || r.contact_phone);
    if (!phone || contacted.has(r.id) || blockedPhones.has(phone) || seen.has(phone) || CONTACTED_OUTREACH_STATUSES.has(r.outreach_status ?? "")) return false;
    seen.add(phone);
    return true;
  });
}

export async function fetchOwnerContactReady() {
  const candidates = (await activeCandidates()).filter((r) => (["new", "callback"].includes(r.lifecycle_status ?? "")
    // Confirmat manual din coada de verificare: lifecycle-ul rămâne
    // `to_review`, dar proprietarul e verificat și poate fi contactat.
    || (r.lifecycle_status === "to_review" && !!r.private_confirmed_at))
    && ownerVerification(candidateOf(r)) === "confirmed" && isWhatsappCapable(normalizeRoPhone(r.phone_normalized || r.contact_phone))
    // Selecția implicită: agențiile niciodată, doar scor peste 60.
    && r.outreach_status !== "blocked_agency" && !isAgencyProspect(r) && (r.lead_score ?? 0) > OUTREACH_MIN_SCORE);
  return excludeContacted(candidates);
}

/**
 * „Gata de primul mesaj”: poarta automată din classifyRubrics plus
 * istoricul de contact pe număr, ca lista să nu promită un prim mesaj
 * către un proprietar deja contactat pe alt anunț.
 */
export async function fetchOwnerReadyFirstMessage() {
  const candidates = (await activeCandidates()).filter((r) => isReadyFirstMessage(r));
  return excludeContacted(candidates);
}

export async function fetchOwnerReminders() {
  const { data: rows, error } = await supabase.from("owner_outreach_messages")
    .select("id,prospect_listing_id,phone_normalized,offer_price,currency,duration_months,reminder_stage,next_reminder_at,sent_at,channel,template_key")
    .is("replied_at", null).not("next_reminder_at", "is", null).lt("reminder_stage", 2)
    .in("status", ["sent", "followed_up"]).order("next_reminder_at", { ascending: true }).limit(500);
  if (error) throw error;
  const ids = [...new Set((rows ?? []).map((r) => r.prospect_listing_id))];
  const listings = new Map<string, Awaited<ReturnType<typeof activeCandidates>>[number]>();
  for (let start = 0; start < ids.length; start += 100) {
    const { data, error: listingError } = await supabase.from("prospect_listings").select(COLUMNS).in("id", ids.slice(start, start + 100));
    if (listingError) throw listingError;
    for (const l of data ?? []) listings.set(l.id, l);
  }
  const phones = (rows ?? []).map((r) => normalizeRoPhone(r.phone_normalized)).filter((p): p is string => p !== null);
  const inbound = new Set<string>();
  for (const c of await conversationsFor(phones)) {
    const phone = normalizeRoPhone(c.phone_normalized);
    if (phone && c.last_inbound_at) inbound.add(phone);
  }
  const seen = new Set<string>();
  const all = (rows ?? []).flatMap((r) => {
    const listing = listings.get(r.prospect_listing_id);
    const phone = normalizeRoPhone(r.phone_normalized);
    if (!listing || listing.do_not_call || !isActiveOwnerListing(candidateOf(listing)) || !phone || !isWhatsappCapable(phone)
      || ownerVerification(candidateOf(listing)) !== "confirmed" || seen.has(phone) || inbound.has(phone)) return [];
    seen.add(phone);
    return [{ ...r, phone_normalized: phone, listing }];
  });
  const now = Date.now();
  return {
    due: all.filter((r) => r.next_reminder_at && new Date(r.next_reminder_at).getTime() <= now),
    upcoming: all.filter((r) => r.next_reminder_at && new Date(r.next_reminder_at).getTime() > now),
  };
}