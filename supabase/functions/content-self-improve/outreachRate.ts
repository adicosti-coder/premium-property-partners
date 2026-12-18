// Adaptarea textelor de continuare și a răspunsurilor la obiecții în funcție
// de rata reală de răspuns (decizie Adrian, 18 dec 2026): semnalele din
// cohorta ultimelor 14 zile devin lecții propuse PENDING, spre aprobarea lui
// Adrian, măsurate la 14 zile după aplicare (rata dinainte vs rata de după).
// Primul mesaj e forma finală aprobată de Adrian și nu se schimbă aici.
import {
  gatherOwnerOutreachRate, OWNER_RATE_LESSONS, ownerRateLessonSignals,
  type OutreachRateStats,
} from "../_shared/ownerOutreachRate.ts";

const rateSnapshot = (s: OutreachRateStats) => ({
  sent_14d: s.sent, replies_14d: s.replies, consents_14d: s.consents,
  declines_14d: s.declines, questions_14d: s.questions,
  reply_rate: s.replyRate, consent_rate: s.consentRate, decline_rate: s.declineRate,
});

export async function analyzeOutreachRate(db: any) {
  const now = Date.now();
  const since = new Date(now - 14 * 86400000).toISOString();
  const stats = await gatherOwnerOutreachRate(db, since, new Date(now).toISOString());
  const signals = ownerRateLessonSignals(stats);
  if (!signals.length) return { created: 0, sent_14d: stats.sent, signals: [] as string[] };
  const { data: previous, error } = await db.from("content_improvements")
    .select("status,proposed_value").eq("kind", "insight")
    .order("created_at", { ascending: false }).limit(500);
  if (error) throw error;
  const seen = new Set((previous ?? [])
    .filter((r: any) => r.proposed_value?.scope === "owner_rate" &&
      ["pending", "applied", "rejected"].includes(r.status))
    .map((r: any) => r.proposed_value.code));
  const rows = signals.filter((code) => !seen.has(code)).map((code) => ({
    kind: "insight",
    title: `Rată de răspuns · ${OWNER_RATE_LESSONS[code].label}`,
    confidence: null,
    rationale: "Semnal determinist din rata reală de răspuns (cohorta ultimelor 14 zile). " +
      "Lecția adaptează continuarea și răspunsurile la obiecții; primul mesaj rămâne forma aprobată. " +
      "Se aplică doar cu aprobarea lui Adrian și se măsoară la 14 zile.",
    evidence: {
      text: `${stats.sent} trimise, ${stats.replies} răspunsuri, ${stats.consents} acorduri, ` +
        `${stats.declines} refuzuri, ${stats.questions} întrebări (14 zile).`,
    },
    current_value: rateSnapshot(stats),
    proposed_value: { scope: "owner_rate", code, lesson: OWNER_RATE_LESSONS[code].lesson },
  }));
  if (rows.length) {
    const { error: insertErr } = await db.from("content_improvements").insert(rows);
    if (insertErr) throw insertErr;
  }
  return { created: rows.length, sent_14d: stats.sent, signals };
}

/** Măsurarea la 14 zile după aplicare: rata de după față de rata dinainte. */
export async function measureOutreachRateLesson(db: any, decidedAt: string) {
  const from = new Date(decidedAt);
  const stats = await gatherOwnerOutreachRate(
    db, from.toISOString(), new Date(from.getTime() + 14 * 86400000).toISOString());
  return { ...rateSnapshot(stats), comparison: "Eșantioane limitate; nu dovedește cauzalitate" };
}
