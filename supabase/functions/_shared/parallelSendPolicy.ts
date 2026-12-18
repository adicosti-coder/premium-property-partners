// Căile paralele de trimitere (decizie Adrian, 18 dec 2026).
//
// Regulile aprobate pentru prim contact către proprietari: proprietari
// verificați (`privat`, scor > 60), prag agenție 85, maximum 10
// prim-contacte pe zi pe toate căile cumulat, o singură dată per
// proprietar, 09:00–19:00 ora României, WhatsApp întâi și voce doar
// după răspuns interesat. Contorul comun WhatsApp e poarta atomică din
// `wa-outbound-queue-worker` (PR #59); aici sunt regulile pentru căile
// care nu trec prin coadă: campania vocală secvențială
// (`voice-batch-campaign-tick`) și campania vocală în masă manuală
// (`voice-agent-bulk-campaign`).
//
// Campania în masă sună direct, fără WhatsApp întâi, deci nu e o cale
// aliniată: e permisă doar ca override manual conștient, confirmat
// explicit în Admin (`manual_override: true`), în fereastra aprobată,
// maximum cât capul zilnic comun și doar către proprietari eligibili.
// Fișier pur (fără Deno/Supabase), folosit de funcții și de teste.

import { autoOutreachBlockReason, type OutreachProspect } from "./ownerOutreachEligibility.ts";
import { OWNER_OUTREACH_DAILY_CAP } from "./ownerOutreachAutomation.ts";

export const PARALLEL_VOICE_WINDOW_LABEL = "Luni–Sâmbătă, 09:00–19:00";
export const BULK_VOICE_MAX_PER_CAMPAIGN = OWNER_OUTREACH_DAILY_CAP;

const TZ = "Europe/Bucharest";

/** Fereastra aprobată pentru campaniile vocale: L–S 09:00–19:00, ora României. */
export function parallelVoiceWindowOpen(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  if (get("weekday") === "Sun") return false;
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  return minutes >= 9 * 60 && minutes < 19 * 60;
}

export type ParallelVoiceProspect = OutreachProspect & {
  do_not_call?: boolean | null;
  is_active?: boolean | null;
};

/**
 * De ce nu poate fi sunat un proprietar pe o cale paralelă, sau null dacă
 * poate: aceleași garduri ca prim contactul WhatsApp (privat verificat,
 * scor > 60, prag agenție 85), plus do_not_call și anunț inactiv.
 */
export function parallelVoiceBlockReason(p: ParallelVoiceProspect | null | undefined): string | null {
  if (!p) return "not_private";
  if (p.do_not_call) return "do_not_call";
  if (p.is_active === false) return "inactive";
  return autoOutreachBlockReason(p);
}

/** Totalul prim-contactelor de azi pe toate căile (WhatsApp + voce). */
export function commonFirstContactTotal(whatsappSentToday: number, voiceCallsToday: number): number {
  return Math.max(0, whatsappSentToday) + Math.max(0, voiceCallsToday);
}

export function commonFirstContactCapReached(whatsappSentToday: number, voiceCallsToday: number): boolean {
  return commonFirstContactTotal(whatsappSentToday, voiceCallsToday) >= OWNER_OUTREACH_DAILY_CAP;
}

export type BulkVoiceCampaignBlock =
  | "manual_override_required"
  | "outside_window"
  | "too_many_targets";

/**
 * Poarta campaniei vocale în masă: override manual conștient confirmat,
 * fereastra aprobată și maximum capul zilnic comun per campanie.
 * Fără override explicit campania nu pornește deloc.
 */
export function bulkVoiceCampaignBlock(input: {
  manualOverride?: unknown;
  targetCount: number;
  now?: Date;
}): BulkVoiceCampaignBlock | null {
  if (input.manualOverride !== true) return "manual_override_required";
  if (!parallelVoiceWindowOpen(input.now ?? new Date())) return "outside_window";
  if (input.targetCount > BULK_VOICE_MAX_PER_CAMPAIGN) return "too_many_targets";
  return null;
}
