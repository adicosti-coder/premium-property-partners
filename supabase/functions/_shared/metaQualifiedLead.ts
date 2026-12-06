// Admin-confirmed lead quality stages forwarded to Meta so campaigns learn who becomes a client.
export const QUALIFIED_STAGES = {
  contacted: "Lead_Contacted",
  offer_sent: "Lead_Offer_Sent",
  contract: "Lead_Contract",
} as const;
export type QualifiedStage = keyof typeof QUALIFIED_STAGES;

export const isQualifiedStage = (v: unknown): v is QualifiedStage =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(QUALIFIED_STAGES, v);

/** One stable id per lead and stage, so a repeated click never counts twice in Meta. */
export const qualifiedEventId = (leadId: string, stage: QualifiedStage) => `ql:${leadId}:${stage}`;

/** Meta click id cookie format rebuilt from the stored fbclid and the lead's creation time. */
export const fbcFromFbclid = (fbclid: unknown, createdAt: string): string | undefined => {
  if (typeof fbclid !== "string" || !/^[\w-]{10,500}$/.test(fbclid)) return undefined;
  const ms = Date.parse(createdAt);
  return Number.isFinite(ms) ? `fb.1.${ms}.${fbclid}` : undefined;
};

export const normalizeRoPhone = (raw: string) => {
  const d = raw.replace(/\D/g, "");
  if (d.length === 10 && d.startsWith("0")) return `40${d.slice(1)}`;
  return d;
};
