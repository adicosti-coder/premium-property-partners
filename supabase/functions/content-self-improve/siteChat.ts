// Auditul conversațiilor reale, extins pe chatul de pe site (decizie
// Adrian, 17 dec 2026): același flux ca WhatsApp — semnale deterministe,
// propuneri pending în content_improvements, aprobare de Adrian,
// măsurare la 14 zile. Notele vizitatorilor (chat_ratings) și erorile
// chatbotului (chatbot_error_events) intră în același audit.
import {
  auditSiteChatConversation,
  chatbotErrorSignal,
  countLowRatings,
  siteChatSignalCodes,
  SITE_CHAT_AUDIT_RULES,
  type SiteChatAuditCode,
} from "../_shared/siteChatAudit.ts";

export async function gatherSiteChatAudit(db: any, since: string) {
  const { data: conversations, error } = await db.from("chat_conversations").select("id")
    .gte("last_activity_at", since).order("last_activity_at", { ascending: false }).limit(30);
  if (error) throw error;
  const findings: { conversation_id: string; code: SiteChatAuditCode; message_id: string | null }[] = [];
  for (const c of conversations ?? []) {
    const { data: messages, error: msgErr } = await db.from("chat_messages")
      .select("id,role,content,created_at").eq("conversation_id", c.id)
      .gte("created_at", since).order("created_at", { ascending: false }).limit(120);
    if (msgErr) throw msgErr;
    for (const f of auditSiteChatConversation([...(messages ?? [])].reverse())) {
      findings.push({ conversation_id: c.id, code: f.code, message_id: f.message_id });
    }
  }
  const { data: ratings, error: ratingErr } = await db.from("chat_ratings")
    .select("rating,created_at").gte("created_at", since).limit(500);
  if (ratingErr) throw ratingErr;
  const { data: errors, error: errErr } = await db.from("chatbot_error_events")
    .select("error_type,occurred_at").gte("occurred_at", since).limit(500);
  if (errErr) throw errErr;

  const counts: Partial<Record<SiteChatAuditCode, number>> = {};
  for (const f of findings) counts[f.code] = (counts[f.code] ?? 0) + 1;
  counts.low_rating = countLowRatings(ratings ?? []);
  // Erorile vechi, deja reparate, nu generează propunere: semnalul e
  // activ doar dacă cea mai recentă eroare e din ultimele 24 de ore.
  const errorSignal = chatbotErrorSignal(errors ?? [], Date.now());
  counts.chatbot_error = errorSignal.active ? errorSignal.total : 0;
  return {
    conversations: conversations?.length ?? 0,
    findings,
    counts,
    ratings: ratings?.length ?? 0,
    errors: errorSignal.total,
    errors_latest: errorSignal.latest,
    errors_active: errorSignal.active,
  };
}

export async function analyzeSiteChat(db: any) {
  const now = new Date();
  const audit = await gatherSiteChatAudit(db, new Date(now.getTime() - 14 * 86400000).toISOString());
  const { data: previous, error } = await db.from("content_improvements")
    .select("status,proposed_value").eq("kind", "insight").order("created_at", { ascending: false }).limit(500);
  if (error) throw error;
  const seen = new Set((previous ?? []).filter((r: any) => r.proposed_value?.scope === "site_chat" && ["pending", "applied", "rejected"].includes(r.status)).map((r: any) => r.proposed_value.code));
  const rows = [];
  for (const code of siteChatSignalCodes(audit.counts)) {
    if (seen.has(code)) continue;
    const rule = SITE_CHAT_AUDIT_RULES[code];
    const hits = audit.findings.filter((f) => f.code === code);
    const ids = [...new Set(hits.map((f) => f.conversation_id))];
    const signals = audit.counts[code] ?? 0;
    const detail = code === "low_rating"
      ? `${signals} note mici (≤2) din ${audit.ratings} note ale vizitatorilor`
      : code === "chatbot_error"
        ? `${signals} erori ale chatbotului, cea mai recentă la ${audit.errors_latest ?? "dată necunoscută"}`
        : `${signals} semnale în ${ids.length} conversații din ${audit.conversations} inspectate`;
    rows.push({ kind: "insight", title: `Chat site · ${rule.label}`, confidence: null,
      rationale: "Semnal determinist din conversații reale de pe site; verifică discuțiile înainte de aprobarea regulii. Nu reprezintă un scor AI.",
      evidence: { text: `${detail} (ultimele 14 zile, maximum 30 discuții × 120 mesaje).`, conversation_ids: ids, message_ids: hits.map((h) => h.message_id).filter(Boolean) },
      current_value: { conversations_14d: audit.conversations, signals_before: signals },
      proposed_value: { scope: "site_chat", code, lesson: rule.lesson },
    });
  }
  if (rows.length) {
    const { error: insertErr } = await db.from("content_improvements").insert(rows);
    if (insertErr) throw insertErr;
  }
  const signals = Object.values(audit.counts).reduce((a, b) => a + (b ?? 0), 0);
  return { created: rows.length, inspected: audit.conversations, signals };
}
