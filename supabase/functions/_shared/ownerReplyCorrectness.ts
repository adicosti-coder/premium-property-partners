// Corectitudinea răspunsurilor proprietarilor, în raportul zilnic de la
// 08:00 (Adrian, 25 dec 2026). După garda deterministă în doi pași
// (PR #181/#182/#184), jurnalul de decizii (PR #183) și starea unică per
// proprietar (PR #185), raportul de dimineață trebuie să spună, pentru ziua
// anterioară (Europe/Bucharest), câte răspunsuri au fost tratate corect și
// câte greșit — din dovezi, nu din impresii, și fără numere de telefon.
//
// Definiția unică, verificabilă din `wa_decision_log` / `owner_flow_state` /
// `wa_messages` / `wa_dnc_list`. Unitatea e episodul de răspuns al unui
// proprietar aflat în fluxul în doi pași (pasul 1 trimis): primul răspuns
// fără refuz dinaintea pasului 2, respectiv refuzul (inclusiv butonul
// „Nu doresc” după pasul 2).
//   - Corect, fără refuz: pasul 2 aprobat COMPLET (kind `owner_two_step2`,
//     textul aprobat și butoanele exacte „DA, publicați / Am o întrebare /
//     Nu doresc”, verificate cu `isApprovedStep2Message`) trimis în
//     fereastra de 24 de ore de la răspuns, dovedit în jurnalul de decizii.
//   - Corect, la refuz: închiderea exactă aprobată trimisă o dată după
//     refuz ȘI numărul pe lista do-not-contact.
//   - Greșit: variantă blocată de gardă fără ca pasul 2 corect să plece în
//     fereastră; fereastră de 24 de ore expirată fără pasul 2; refuz fără
//     do-not-contact sau fără închiderea exactă.
//   - Încă în fereastră la ora raportului: nici corect, nici greșit încă —
//     se numără separat, ca ziua să nu fie judecată înainte de expirare.
//   - Nemăsurabil încă: pasul 2 apare trimis în `wa_messages`, dar fără
//     rândul din jurnal care dovedește textul + butoanele (rută dinaintea
//     jurnalului sau în afara porții comune) — nu se inventează verdictul.
//
// Modul pur în partea de calcul, testat din
// src/lib/ownerReplyCorrectness.test.ts; citirea din bază e jos și eșecul
// ei nu blochează raportul zilnic (secțiunea spune explicit că a eșuat).

import { isApprovedStep2Message } from "./ownerTwoStepGuard.ts";
import {
  APPROVED_REFUSAL_CLOSINGS,
  isApprovedRefusalClosing,
} from "./waExitGuard.ts";
import { detectPublishIntent, isClearRefusal } from "./waAutoReply.ts";
import { toWaDigits } from "./waPhone.ts";
import {
  classifyTwoStepFirstReply,
  classifyTwoStepSecondReply,
  WA_OWNER_TWO_STEP_TEMPLATE,
} from "./waOwnerOutreachTemplate.ts";

// deno-lint-ignore no-explicit-any
type Sb = any;

const DAY_MS = 24 * 3_600_000;

export interface CorrectnessReplyRow {
  conversation_id?: string | null;
  content?: string | null;
  created_at?: string | null;
}
export interface CorrectnessConversationRow {
  id?: string | null;
  phone_normalized?: string | null;
}
export interface CorrectnessDecisionRow {
  conversation_id?: string | null;
  phone_normalized?: string | null;
  decision?: string | null;
  reason_code?: string | null;
  reason_ro?: string | null;
  auto_kind?: string | null;
  message_text?: string | null;
  buttons_sent?: unknown;
  created_at?: string | null;
}
export interface CorrectnessOutboundRow {
  conversation_id?: string | null;
  content?: string | null;
  template_name?: string | null;
  tool_call?: { auto_reply?: string } | null;
  error?: string | null;
  created_at?: string | null;
}
export interface CorrectnessFlowRow {
  phone_normalized?: string | null;
  state?: string | null;
  owner_corrected_zone?: string | null;
  listing_zone?: string | null;
  prospect_listing_id?: string | null;
}
export interface CorrectnessListingRow {
  id?: string | null;
  zone?: string | null;
  category?: string | null;
}

export interface OwnerReplyCorrectness {
  /** Episoade de răspuns de ieri, în fluxul doi pași. */
  repliesYesterday: number;
  correct: number;
  correctStep2: number;
  correctRefusal: number;
  wrong: number;
  wrongBlockedWithoutStep2: number;
  wrongWindowExpired: number;
  wrongRefusal: number;
  /** Fereastra încă deschisă la ora raportului (cu / fără blocare). */
  pendingInWindow: number;
  pendingAfterBlock: number;
  /** Pasul 2 trimis, dar completitudinea nedovedită în jurnal. */
  unmeasurable: number;
  /** Răspunsuri de ieri fără dovadă de pasul 1: apartenența nemăsurabilă. */
  excludedNoStep1Evidence: number;
  /** Blocările gărdei de ieri, grupate pe motivul în română. */
  blocksYesterday: Array<{ label: string; count: number }>;
  /** Ferestre expirate ieri fără pasul 2, pe zonă · tip anunț. */
  expiredYesterday: number;
  expiredByZoneType: Array<{ label: string; count: number }>;
}

const at = (iso: string | null | undefined): number => {
  const t = Date.parse(String(iso ?? ""));
  return Number.isFinite(t) ? t : NaN;
};
const phoneKey = (raw: string | null | undefined): string | null =>
  toWaDigits(raw ?? null);

/** Motivul unei blocări, în română, fără numere de telefon în e-mail. */
export function blockReasonLabel(row: CorrectnessDecisionRow): string {
  const ro = String(row.reason_ro ?? "").trim();
  const label = ro || String(row.reason_code ?? "").trim() ||
    "fără motiv înregistrat";
  return label.replace(/\+?\d[\d\s-]{7,}\d/g, "[număr]").slice(0, 160);
}

const CATEGORY_LABELS: Record<string, string> = {
  vanzare: "vânzare",
  inchiriere: "închiriere",
  hotelier: "regim hotelier",
};

interface Episode {
  conversationId: string;
  phone: string | null;
  repliedAt: number;
  refusal: boolean;
}

export function computeOwnerReplyCorrectness(input: {
  yesterdayStartIso: string;
  dayStartIso: string;
  /** Ora raportului (08:00 azi); ferestrele deschise încă nu sunt greșite. */
  now?: Date;
  replies?: CorrectnessReplyRow[] | null;
  conversations?: CorrectnessConversationRow[] | null;
  decisions?: CorrectnessDecisionRow[] | null;
  outbound?: CorrectnessOutboundRow[] | null;
  /** Numere cu dovadă de pasul 1 (consimțământ/coadă), orice formă. */
  step1Phones?: Array<string | null | undefined> | null;
  flowStates?: CorrectnessFlowRow[] | null;
  dncPhones?: Array<string | null | undefined> | null;
  listings?: CorrectnessListingRow[] | null;
}): OwnerReplyCorrectness {
  const start = at(input.yesterdayStartIso);
  const end = at(input.dayStartIso);
  const nowMs = (input.now ?? new Date(end)).getTime();
  const decisions = input.decisions ?? [];
  const outbound = (input.outbound ?? []).filter((m) => !m.error);
  const flowByPhone = new Map<string, CorrectnessFlowRow>();
  for (const f of input.flowStates ?? []) {
    const k = phoneKey(f.phone_normalized);
    if (k) flowByPhone.set(k, f);
  }
  const listingById = new Map<string, CorrectnessListingRow>();
  for (const l of input.listings ?? []) if (l.id) listingById.set(l.id, l);
  const dnc = new Set(
    (input.dncPhones ?? []).map(phoneKey).filter(Boolean) as string[],
  );
  const step1Phones = new Set(
    (input.step1Phones ?? []).map(phoneKey).filter(Boolean) as string[],
  );
  const phoneByConversation = new Map<string, string | null>();
  for (const c of input.conversations ?? []) {
    if (c.id) phoneByConversation.set(c.id, phoneKey(c.phone_normalized));
  }
  // Pasul 1 dovedit și prin mesajul-șablon trimis pe conversație.
  const step1Conversations = new Set(
    outbound
      .filter((m) => m.template_name === WA_OWNER_TWO_STEP_TEMPLATE)
      .map((m) => String(m.conversation_id ?? "")),
  );

  const inFlow = (ep: Episode): boolean => {
    if (step1Conversations.has(ep.conversationId)) return true;
    if (!ep.phone) return false;
    if (step1Phones.has(ep.phone)) return true;
    const flow = flowByPhone.get(ep.phone);
    return !!flow && flow.state !== "necontactat";
  };

  // Dovezi de trimitere, per conversație / număr.
  const sameOwner = (
    convId: string | null | undefined,
    phone: string | null | undefined,
    ep: Episode,
  ) =>
    (convId && convId === ep.conversationId) ||
    (!!ep.phone && phoneKey(phone) === ep.phone);

  const approvedStep2SentAt = (ep: Episode): number | null => {
    let best: number | null = null;
    for (const d of decisions) {
      if (d.decision !== "sent" || !sameOwner(d.conversation_id, d.phone_normalized, ep)) {
        continue;
      }
      const buttons = Array.isArray(d.buttons_sent)
        ? d.buttons_sent as Array<{ title?: string }>
        : [];
      if (!isApprovedStep2Message({
        kind: d.auto_kind, text: d.message_text, buttons,
      })) continue;
      const t = at(d.created_at);
      if (Number.isFinite(t) && (best === null || t < best)) best = t;
    }
    return best;
  };
  const anyStep2MessageAt = (ep: Episode): number | null => {
    let best: number | null = null;
    for (const m of outbound) {
      if (m.conversation_id !== ep.conversationId) continue;
      if (m.tool_call?.auto_reply !== "owner_two_step2") continue;
      const t = at(m.created_at);
      if (Number.isFinite(t) && (best === null || t < best)) best = t;
    }
    return best;
  };
  const refusalClosingSentAfter = (ep: Episode): boolean => {
    for (const d of decisions) {
      if (d.decision !== "sent" || !sameOwner(d.conversation_id, d.phone_normalized, ep)) {
        continue;
      }
      if (at(d.created_at) < ep.repliedAt) continue;
      if (isApprovedRefusalClosing(d.auto_kind, d.message_text)) return true;
    }
    const closings = new Set(Object.values(APPROVED_REFUSAL_CLOSINGS));
    return outbound.some((m) =>
      m.conversation_id === ep.conversationId &&
      at(m.created_at) >= ep.repliedAt &&
      closings.has(String(m.content ?? "").trim())
    );
  };
  const blockedAfterReply = (ep: Episode): boolean =>
    decisions.some((d) =>
      d.decision === "blocked" &&
      sameOwner(d.conversation_id, d.phone_normalized, ep) &&
      at(d.created_at) >= ep.repliedAt &&
      String(d.reason_code ?? "").startsWith("two_step_")
    );

  // Episoadele: primul răspuns fără refuz din fereastra de 48 de ore
  // (ieri + ziua dinainte, pentru ferestrele expirate ieri) și primul
  // refuz de ieri, per conversație.
  const replies = (input.replies ?? [])
    .map((r) => ({
      conversationId: String(r.conversation_id ?? ""),
      content: String(r.content ?? ""),
      t: at(r.created_at),
    }))
    .filter((r) => r.conversationId && Number.isFinite(r.t))
    .sort((a, b) => a.t - b.t);
  // Aceeași clasificare ca fluxul viu: refuzul la pasul 1 sau la pasul 2
  // (butonul „Nu doresc”), refuzul clar și retragerea publicării.
  const isRefusal = (content: string) =>
    classifyTwoStepFirstReply(content) === "refusal" ||
    classifyTwoStepSecondReply(content) === "refusal" ||
    isClearRefusal(content) ||
    detectPublishIntent(content, { pendingConsent: true }) === "revoke";

  const episodes: Episode[] = [];
  const seenNonRefusal = new Set<string>();
  const seenRefusal = new Set<string>();
  let excludedNoStep1Evidence = 0;
  for (const r of replies) {
    const refusal = isRefusal(r.content);
    if (refusal && (r.t < start || r.t >= end)) continue;
    const seen = refusal ? seenRefusal : seenNonRefusal;
    if (seen.has(r.conversationId)) continue;
    seen.add(r.conversationId);
    const ep: Episode = {
      conversationId: r.conversationId,
      phone: phoneByConversation.get(r.conversationId) ?? null,
      repliedAt: r.t,
      refusal,
    };
    if (!inFlow(ep)) {
      if (r.t >= start && r.t < end) excludedNoStep1Evidence++;
      continue;
    }
    // Răspunsul fără refuz de după pasul 2 nu mai e episodul doi pași
    // (acordul contează doar după pasul 2, tratat de fluxul de publicare).
    if (!refusal) {
      const step2At = approvedStep2SentAt(ep) ?? anyStep2MessageAt(ep);
      if (step2At !== null && step2At < ep.repliedAt) continue;
    }
    episodes.push(ep);
  }

  const stats: OwnerReplyCorrectness = {
    repliesYesterday: 0, correct: 0, correctStep2: 0, correctRefusal: 0,
    wrong: 0, wrongBlockedWithoutStep2: 0, wrongWindowExpired: 0,
    wrongRefusal: 0, pendingInWindow: 0, pendingAfterBlock: 0,
    unmeasurable: 0, excludedNoStep1Evidence,
    blocksYesterday: [], expiredYesterday: 0, expiredByZoneType: [],
  };
  const expiredGroups = new Map<string, number>();

  for (const ep of episodes) {
    const expiry = ep.repliedAt + DAY_MS;
    if (!ep.refusal && expiry >= start && expiry < end) {
      // Fereastră expirată ieri: pasul 2 corect trebuia să plece până la
      // expirare; trimis după expirare nu mai repară fereastra.
      const step2At = approvedStep2SentAt(ep);
      if (step2At === null || step2At > expiry) {
        stats.expiredYesterday++;
        const flow = ep.phone ? flowByPhone.get(ep.phone) : undefined;
        const listing = flow?.prospect_listing_id
          ? listingById.get(flow.prospect_listing_id)
          : undefined;
        const zone = String(
          flow?.owner_corrected_zone || flow?.listing_zone ||
            listing?.zone || "",
        ).trim() || "zonă necunoscută";
        const type = CATEGORY_LABELS[String(listing?.category ?? "")] ??
          "tip necunoscut";
        const label = `${zone} · ${type}`;
        expiredGroups.set(label, (expiredGroups.get(label) ?? 0) + 1);
      }
    }
    if (ep.repliedAt < start || ep.repliedAt >= end) continue;
    stats.repliesYesterday++;
    if (ep.refusal) {
      const hasDnc = !!ep.phone && dnc.has(ep.phone);
      if (hasDnc && refusalClosingSentAfter(ep)) {
        stats.correct++;
        stats.correctRefusal++;
      } else {
        stats.wrong++;
        stats.wrongRefusal++;
      }
      continue;
    }
    const step2At = approvedStep2SentAt(ep);
    if (step2At !== null && step2At >= ep.repliedAt && step2At <= expiry) {
      stats.correct++;
      stats.correctStep2++;
      continue;
    }
    const anyStep2At = anyStep2MessageAt(ep);
    if (
      anyStep2At !== null && anyStep2At >= ep.repliedAt &&
      anyStep2At <= expiry
    ) {
      stats.unmeasurable++;
      continue;
    }
    if (expiry > nowMs) {
      stats.pendingInWindow++;
      if (blockedAfterReply(ep)) stats.pendingAfterBlock++;
      continue;
    }
    stats.wrong++;
    if (blockedAfterReply(ep)) stats.wrongBlockedWithoutStep2++;
    else stats.wrongWindowExpired++;
  }

  const blocks = new Map<string, number>();
  for (const d of decisions) {
    const t = at(d.created_at);
    if (d.decision !== "blocked" || t < start || t >= end) continue;
    const label = blockReasonLabel(d);
    blocks.set(label, (blocks.get(label) ?? 0) + 1);
  }
  stats.blocksYesterday = [...blocks.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  stats.expiredByZoneType = [...expiredGroups.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return stats;
}

/** Secțiunea de corectitudine din raportul zilnic de la 08:00. */
export function ownerReplyCorrectnessText(s: OwnerReplyCorrectness): string {
  const lines = ["", "Corectitudine răspunsuri proprietari (ieri):"];
  if (s.repliesYesterday === 0) {
    lines.push("- Niciun răspuns de proprietar ieri în fluxul în doi pași.");
  } else {
    lines.push(
      `- Răspunsuri tratate: ${s.repliesYesterday} — corect ${s.correct} ` +
        `(pasul 2 aprobat complet în fereastră ${s.correctStep2}, refuz cu ` +
        `închidere exactă + do-not-contact ${s.correctRefusal}), greșit ` +
        `${s.wrong} (variantă blocată fără pasul 2 corect ` +
        `${s.wrongBlockedWithoutStep2}, fereastră expirată fără pasul 2 ` +
        `${s.wrongWindowExpired}, refuz fără do-not-contact/închidere ` +
        `${s.wrongRefusal}).`,
    );
    if (s.pendingInWindow > 0) {
      lines.push(
        `- Încă în fereastra de 24 de ore la ora raportului: ` +
          `${s.pendingInWindow} (dintre care după o blocare a gărdei: ` +
          `${s.pendingAfterBlock}) — verdictul vine la expirare.`,
      );
    }
    if (s.unmeasurable > 0) {
      lines.push(
        `- Nemăsurabil încă: ${s.unmeasurable} (pasul 2 apare trimis, dar ` +
          `jurnalul de decizii nu dovedește textul + butoanele).`,
      );
    }
  }
  if (s.excludedNoStep1Evidence > 0) {
    lines.push(
      `- În afara măsurării: ${s.excludedNoStep1Evidence} răspunsuri fără ` +
        `dovadă de pasul 1 (apartenența la flux nu se poate măsura încă).`,
    );
  }
  if (s.blocksYesterday.length) {
    lines.push("- Blocări ale gărdei ieri, pe motiv:");
    for (const b of s.blocksYesterday) lines.push(`  · ${b.label}: ${b.count}`);
  } else {
    lines.push("- Blocări ale gărdei ieri: nicio blocare.");
  }
  if (s.expiredYesterday > 0) {
    lines.push(
      `- Ferestre de 24 de ore expirate ieri fără pasul 2 trimis: ` +
        `${s.expiredYesterday}`,
    );
    for (const g of s.expiredByZoneType) {
      lines.push(`  · ${g.label}: ${g.count}`);
    }
  } else {
    lines.push(
      "- Ferestre de 24 de ore expirate ieri fără pasul 2 trimis: niciuna.",
    );
  }
  return lines.join("\n");
}

/** Eșecul citirii nu blochează raportul; secțiunea o spune explicit. */
export function ownerReplyCorrectnessUnavailableText(): string {
  return [
    "",
    "Corectitudine răspunsuri proprietari (ieri):",
    "- Citirea datelor de corectitudine a eșuat azi; secțiunea nu a putut " +
      "fi calculată (raportul zilnic continuă fără ea).",
  ].join("\n");
}

/**
 * Citește dovezile din tabelele existente (fără migrare); eșecul citirii e
 * aruncat, raportul zilnic continuă cu mențiunea explicită de mai sus.
 */
export async function gatherOwnerReplyCorrectness(
  db: Sb, yesterdayStartIso: string, dayStartIso: string, now: Date,
): Promise<OwnerReplyCorrectness> {
  const startMs = at(yesterdayStartIso);
  const fromIso = new Date(startMs - DAY_MS).toISOString();
  const nowIso = now.toISOString();
  const [replies, decisions, consents, queue, flow, dnc] = await Promise.all([
    db.from("wa_messages").select("conversation_id,content,created_at")
      .eq("direction", "inbound")
      .gte("created_at", fromIso).lt("created_at", dayStartIso).limit(5000),
    db.from("wa_decision_log")
      .select("conversation_id,phone_normalized,decision,reason_code,reason_ro,auto_kind,message_text,buttons_sent,created_at")
      .gte("created_at", fromIso).lte("created_at", nowIso).limit(5000),
    db.from("wa_publish_consents").select("phone_normalized")
      .eq("request_template", WA_OWNER_TWO_STEP_TEMPLATE).limit(10000),
    db.from("wa_outbound_queue").select("phone_normalized")
      .eq("template_name", WA_OWNER_TWO_STEP_TEMPLATE)
      .in("status", ["sent", "replied"]).limit(10000),
    db.from("owner_flow_state")
      .select("phone_normalized,state,owner_corrected_zone,listing_zone,prospect_listing_id")
      .limit(10000),
    db.from("wa_dnc_list").select("phone_normalized").limit(10000),
  ]);
  for (const q of [replies, decisions, consents, queue, flow, dnc]) {
    if (q.error) throw q.error;
  }
  const convIds = [...new Set(
    (replies.data ?? []).map((r: CorrectnessReplyRow) => r.conversation_id)
      .filter(Boolean),
  )] as string[];
  let conversations: CorrectnessConversationRow[] = [];
  let outbound: CorrectnessOutboundRow[] = [];
  if (convIds.length) {
    const [convs, out] = await Promise.all([
      db.from("wa_conversations").select("id,phone_normalized")
        .in("id", convIds).limit(5000),
      db.from("wa_messages")
        .select("conversation_id,content,template_name,tool_call,error,created_at")
        .eq("direction", "outbound").in("conversation_id", convIds)
        .lte("created_at", nowIso).limit(10000),
    ]);
    if (convs.error) throw convs.error;
    if (out.error) throw out.error;
    conversations = convs.data ?? [];
    outbound = out.data ?? [];
  }
  const listingIds = [...new Set(
    (flow.data ?? []).map((f: CorrectnessFlowRow) => f.prospect_listing_id)
      .filter(Boolean),
  )] as string[];
  let listings: CorrectnessListingRow[] = [];
  if (listingIds.length) {
    const { data, error } = await db.from("prospect_listings")
      .select("id,zone,category").in("id", listingIds).limit(10000);
    if (error) throw error;
    listings = data ?? [];
  }
  return computeOwnerReplyCorrectness({
    yesterdayStartIso, dayStartIso, now,
    replies: replies.data ?? [],
    conversations,
    decisions: decisions.data ?? [],
    outbound,
    step1Phones: [
      ...(consents.data ?? []).map(
        (r: { phone_normalized?: string }) => r.phone_normalized,
      ),
      ...(queue.data ?? []).map(
        (r: { phone_normalized?: string }) => r.phone_normalized,
      ),
    ],
    flowStates: flow.data ?? [],
    dncPhones: (dnc.data ?? []).map(
      (r: { phone_normalized?: string }) => r.phone_normalized,
    ),
    listings,
  });
}
