// Monitorizarea ratei de răspuns la prim contact (decizie Adrian, 18 dec 2026):
// raportul zilnic măsoară cohorta trimisă în ultimele 14 zile — trimise,
// răspunsuri, acorduri, refuzuri, rata per tip de anunț și per buton — cu
// praguri clare pentru PROPUNEREA ridicării capului la 20, apoi 30. Capul nu
// se schimbă niciodată automat: rămâne decizia lui Adrian. Primul mesaj e
// forma finală aprobată de el și nu se adaptează aici; adaptarea textelor de
// continuare și a răspunsurilor la obiecții se face doar prin lecții propuse
// pending, spre aprobarea lui, măsurate la 14 zile.
// Modul pur (fără importuri Deno/DB în partea de calcul), testat din
// src/lib/ownerOutreachRate.test.ts.

export type OutreachListingKind = "vanzare" | "inchiriere" | "altul";
export type OutreachButtonKind = "acord" | "intrebare" | "refuz" | "scris";

export interface OutreachSentRow {
  phone_normalized?: string | null;
  template_name?: string | null;
  template_params?: unknown;
  sent_at?: string | null;
}
export interface OutreachReplyRow {
  phone_normalized?: string | null;
  content?: string | null;
  created_at?: string | null;
}

export interface OutreachRateBucket {
  sent: number;
  replies: number;
  consents: number;
  declines: number;
  questions: number;
}
export interface OutreachRateStats extends OutreachRateBucket {
  byKind: Record<OutreachListingKind, OutreachRateBucket>;
  byButton: Record<OutreachButtonKind, number>;
  replyRate: number | null;
  consentRate: number | null;
  declineRate: number | null;
}

const emptyBucket = (): OutreachRateBucket => ({ sent: 0, replies: 0, consents: 0, declines: 0, questions: 0 });

/** Ultimele 9 cifre — aceeași cheie de proprietar ca în contorul comun. */
export function ownerPhoneTail(phone: unknown): string {
  return String(phone ?? "").replace(/\D/g, "").slice(-9);
}

/** Tipul anunțului din șablonul trimis; necunoscutul rămâne vizibil, nu ascuns. */
export function outreachKindForTemplate(templateName: unknown, templateParams?: unknown): OutreachListingKind {
  const t = String(templateName ?? "");
  if (/preluare_vanzare/.test(t)) return "vanzare";
  if (/preluare_inchiriere/.test(t)) return "inchiriere";
  // Pasul 1 (2 pași, salut fix): tipul e parametrul {{1}}; rândurile vechi
  // cu 3 parametri (salut, tip, zonă) îl au pe poziția a doua.
  if (t === "outreach_disponibilitate_v1" && Array.isArray(templateParams)) {
    const kind = norm(String(templateParams[templateParams.length === 3 ? 1 : 0] ?? ""));
    if (kind === "vanzare") return "vanzare";
    if (kind === "inchiriere") return "inchiriere";
  }
  return "altul";
}

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Primul răspuns al proprietarului, clasificat după buton sau text scris. */
export function classifyOwnerReply(content: unknown): OutreachButtonKind {
  const t = norm(String(content ?? ""));
  if (!t) return "scris";
  if (/^da,? (publicati gratuit|activeaza gratuit|publica|preluati)/.test(t) || t === "da") return "acord";
  if (/^am o intrebare/.test(t)) return "intrebare";
  if (/^(nu doresc|nu|retrag|stop)\b/.test(t)) return "refuz";
  return "scris";
}

/**
 * Cohortă: fiecare proprietar trimis o singură dată (primul trimis), răspunsul
 * e primul mesaj primit DUPĂ trimitere. Răspunsurile fără trimitere în cohortă
 * sau dinaintea trimiterii nu umflă rata.
 */
export function computeOutreachRate(
  sentRows: OutreachSentRow[] | null | undefined,
  replyRows: OutreachReplyRow[] | null | undefined,
): OutreachRateStats {
  const sentByPhone = new Map<string, { kind: OutreachListingKind; sentAt: number; template: string }>();
  for (const row of sentRows ?? []) {
    const tail = ownerPhoneTail(row?.phone_normalized);
    const sentAt = Date.parse(String(row?.sent_at ?? ""));
    if (tail.length !== 9 || !Number.isFinite(sentAt)) continue;
    const prev = sentByPhone.get(tail);
    if (!prev || sentAt < prev.sentAt) {
      sentByPhone.set(tail, { kind: outreachKindForTemplate(row?.template_name, row?.template_params), sentAt, template: String(row?.template_name ?? "") });
    }
  }
  const firstReply = new Map<string, { kind: OutreachButtonKind; at: number }>();
  const consentReply = new Set<string>();
  for (const row of replyRows ?? []) {
    const tail = ownerPhoneTail(row?.phone_normalized);
    const sent = sentByPhone.get(tail);
    const at = Date.parse(String(row?.created_at ?? ""));
    if (!sent || !Number.isFinite(at) || at <= sent.sentAt) continue;
    const kind = classifyOwnerReply(row?.content);
    const prev = firstReply.get(tail);
    if (!prev || at < prev.at) firstReply.set(tail, { kind, at });
    // Acordul poate veni după primul răspuns (pasul 2); la 2 pași un „da”
    // singur e doar confirmarea disponibilității, nu acord de publicare.
    const t = norm(String(row?.content ?? ""));
    const isConsent = sent.template === "outreach_disponibilitate_v1"
      && (/^da,? (publicati|publica)/.test(t) || /^(ok|se poate|publicati|de acord|sunt de acord)$/.test(t));
    if (isConsent) consentReply.add(tail);
  }
  const total = emptyBucket();
  const byKind: Record<OutreachListingKind, OutreachRateBucket> = {
    vanzare: emptyBucket(), inchiriere: emptyBucket(), altul: emptyBucket(),
  };
  const byButton: Record<OutreachButtonKind, number> = { acord: 0, intrebare: 0, refuz: 0, scris: 0 };
  for (const [tail, sent] of sentByPhone) {
    total.sent++; byKind[sent.kind].sent++;
    const reply = firstReply.get(tail);
    if (!reply) continue;
    total.replies++; byKind[sent.kind].replies++;
    byButton[reply.kind]++;
    if (reply.kind === "acord" && sent.template !== "outreach_disponibilitate_v1" || consentReply.has(tail)) { total.consents++; byKind[sent.kind].consents++; }
    if (reply.kind === "refuz") { total.declines++; byKind[sent.kind].declines++; }
    if (reply.kind === "intrebare") { total.questions++; byKind[sent.kind].questions++; }
  }
  const rate = (n: number) => (total.sent ? n / total.sent : null);
  return {
    ...total, byKind, byButton,
    replyRate: rate(total.replies), consentRate: rate(total.consents), declineRate: rate(total.declines),
  };
}

export interface CapProposal {
  /** Capul propus lui Adrian (20 sau 30) sau null: capul rămâne cum e. */
  proposedCap: 20 | 30 | null;
  reason: string;
}

/**
 * Praguri pentru PROPUNEREA ridicării capului (decizie Adrian, 18 dec 2026):
 * eșantion suficient, răspuns bun, acorduri reale, refuzuri puține. Raportările
 * de spam nu sunt măsurate aici, deci propunerea cere explicit decizia lui.
 */
export function capProposal(stats: OutreachRateStats): CapProposal {
  const { sent, replyRate, consentRate, declineRate } = stats;
  if (sent >= 200 && (replyRate ?? 0) >= 0.2 && (consentRate ?? 0) >= 0.05 && (declineRate ?? 1) <= 0.1) {
    return { proposedCap: 30, reason: "eșantion mare, răspuns și acorduri bune, refuzuri puține" };
  }
  if (sent >= 70 && (replyRate ?? 0) >= 0.15 && (consentRate ?? 0) >= 0.03 && (declineRate ?? 1) <= 0.15) {
    return { proposedCap: 20, reason: "eșantion suficient, răspuns bun, refuzuri puține" };
  }
  if (sent < 70) return { proposedCap: null, reason: `eșantion încă mic (${sent}/70 trimise în 14 zile)` };
  return { proposedCap: null, reason: "rata de răspuns, acordurile sau refuzurile nu ating pragurile" };
}

const pct = (r: number | null) => (r === null ? "—" : `${(r * 100).toFixed(1).replace(".", ",")}%`);
const bucketLine = (label: string, b: OutreachRateBucket) =>
  `- ${label}: ${b.sent} trimise, ${b.replies} răspunsuri (${pct(b.sent ? b.replies / b.sent : null)}), ` +
  `${b.consents} acorduri, ${b.declines} refuzuri`;

/** Secțiunea de rată din raportul zilnic (cohorta ultimelor 14 zile). */
export function outreachRateReportText(stats: OutreachRateStats, currentCap: number): string {
  const proposal = capProposal(stats);
  const lines = [
    `- Rată de răspuns (14 zile): ${stats.replies}/${stats.sent} = ${pct(stats.replyRate)}; ` +
      `acorduri ${stats.consents} (${pct(stats.consentRate)}), refuzuri ${stats.declines} (${pct(stats.declineRate)})`,
    bucketLine("Vânzare", stats.byKind.vanzare),
    bucketLine("Închiriere", stats.byKind.inchiriere),
  ];
  if (stats.byKind.altul.sent) lines.push(bucketLine("Alt prim contact", stats.byKind.altul));
  lines.push(
    `- Butoane (primul răspuns): DA ${stats.byButton.acord}, Am o întrebare ${stats.byButton.intrebare}, ` +
      `Nu doresc ${stats.byButton.refuz}, răspuns scris ${stats.byButton.scris}`,
    proposal.proposedCap && proposal.proposedCap > currentCap
      ? `- Cap: propunere de ridicare la ${proposal.proposedCap}/zi (${proposal.reason}); ` +
        `capul rămâne ${currentCap}/zi până la decizia lui Adrian (raportările de spam nu sunt măsurate aici)`
      : `- Cap: rămâne ${currentCap}/zi (${proposal.reason}); ridicarea la 20 cere ≥70 trimise/14 zile, ` +
        `răspuns ≥15%, acorduri ≥3%, refuzuri ≤15%; la 30 cere ≥200 trimise, răspuns ≥20%, acorduri ≥5%, refuzuri ≤10%`,
  );
  return lines.join("\n");
}

// ── Lecții propuse din rata reală (pending, aprobarea lui Adrian) ───────────
// Textele de continuare și răspunsurile la obiecții se adaptează doar prin
// aceste lecții canonice; primul mesaj nu se schimbă. Măsurare la 14 zile:
// rata dinainte (current_value) față de rata de după aplicare.
export const OWNER_RATE_LESSONS = {
  decline_rate_high: {
    label: "Refuzuri multe la prim contact",
    lesson: "La refuz, confirmă retragerea într-o singură frază, fără ofertă și fără întrebare comercială; nu relua contactarea automată.",
  },
  question_share_high: {
    label: "Mulți proprietari apasă „Am o întrebare”",
    lesson: "Răspunde întâi exact la întrebarea proprietarului, apoi revino la un singur pas mic: publicăm varianta din previzualizare sau corectăm întâi detaliile.",
  },
  consent_low_reply_ok: {
    label: "Răspund, dar puțini acceptă preluarea",
    lesson: "În continuare, reamintește controlul proprietarului: prețul și detaliile aprobate de el, 0 lei la listare, retragere oricând, iar noi filtrăm cererile; încheie cu alegerea dintre publicare și corectură.",
  },
} as const;
export type OwnerRateLessonCode = keyof typeof OWNER_RATE_LESSONS;

/** Semnalele din rată care merită o lecție propusă; eșantion minim, fără zgomot. */
export function ownerRateLessonSignals(stats: OutreachRateStats): OwnerRateLessonCode[] {
  const out: OwnerRateLessonCode[] = [];
  if (stats.sent >= 30 && (stats.declineRate ?? 0) >= 0.2) out.push("decline_rate_high");
  if (stats.replies >= 10 && stats.questions / stats.replies >= 0.4) out.push("question_share_high");
  if (stats.sent >= 50 && (stats.replyRate ?? 0) >= 0.15 && (stats.consentRate ?? 1) < 0.03) {
    out.push("consent_low_reply_ok");
  }
  return out;
}

/**
 * Citește cohorta din bază (prim contact trimis în fereastră + răspunsurile
 * primite după trimitere, prin conversația aceluiași număr). Folosit de
 * raportul zilnic și de auditul din Centrul Auto-îmbunătățire — aceeași
 * măsurare, o singură definiție.
 */
export async function gatherOwnerOutreachRate(
  db: any, sinceIso: string, untilIso: string,
): Promise<OutreachRateStats> {
  const { data: sent, error } = await db.from("wa_outbound_queue")
    .select("phone_normalized, template_name, template_params, sent_at")
    .in("source", ["owner_outreach_auto", "scraper", "auto_import", "auto_score", "publish_consent_request"])
    .in("status", ["sent", "replied"])
    .gte("sent_at", sinceIso).lt("sent_at", untilIso).limit(2000);
  if (error) throw error;
  const tails = new Set((sent ?? []).map((r: any) => ownerPhoneTail(r.phone_normalized)).filter((t: string) => t.length === 9));
  if (!tails.size) return computeOutreachRate([], []);
  const { data: conversations } = await db.from("wa_conversations")
    .select("id, phone_normalized").gte("last_inbound_at", sinceIso).limit(2000);
  const phoneByConversation = new Map<string, string>();
  for (const c of conversations ?? []) {
    if (tails.has(ownerPhoneTail(c.phone_normalized))) phoneByConversation.set(c.id, c.phone_normalized);
  }
  if (!phoneByConversation.size) return computeOutreachRate(sent ?? [], []);
  const { data: messages } = await db.from("wa_messages")
    .select("conversation_id, content, created_at")
    .eq("direction", "inbound").in("conversation_id", [...phoneByConversation.keys()])
    .gte("created_at", sinceIso).order("created_at", { ascending: true }).limit(5000);
  const replies = (messages ?? []).map((m: any) => ({
    phone_normalized: phoneByConversation.get(m.conversation_id),
    content: m.content, created_at: m.created_at,
  }));
  return computeOutreachRate(sent ?? [], replies);
}
