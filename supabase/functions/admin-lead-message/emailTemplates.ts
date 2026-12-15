export const ADMIN_LEAD_EMAIL_TEMPLATES = {
  followup: {
    label: "Reluare contact",
    message: "Vă mulțumim pentru interesul arătat. Dacă doriți, putem continua discuția pe WhatsApp.",
  },
  evaluation: {
    label: "Evaluare proprietate",
    message: "Vă putem ajuta cu o evaluare a proprietății. Răspundeți acestui e-mail sau scrieți-ne pe WhatsApp pentru detalii.",
  },
  viewing: {
    label: "Vizionare",
    message: "Putem stabili împreună o vizionare la proprietate. Răspundeți acestui e-mail sau scrieți-ne pe WhatsApp pentru disponibilitate.",
  },
} as const;

export type AdminLeadEmailTemplate = keyof typeof ADMIN_LEAD_EMAIL_TEMPLATES;

/** Missing template ids from older clients fall back to a fixed, non-committal message. */
export function resolveAdminLeadEmailMessage(value: unknown): string | null {
  if (value === undefined || value === null || value === "") {
    return ADMIN_LEAD_EMAIL_TEMPLATES.followup.message;
  }
  if (typeof value !== "string" || !Object.prototype.hasOwnProperty.call(ADMIN_LEAD_EMAIL_TEMPLATES, value)) {
    return null;
  }
  return ADMIN_LEAD_EMAIL_TEMPLATES[value as AdminLeadEmailTemplate].message;
}
