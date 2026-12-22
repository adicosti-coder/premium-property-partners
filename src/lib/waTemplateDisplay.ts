// Afișarea mesajelor șablon în firul de conversație (Admin → Discuții):
// textul real primit de proprietar, cu variabilele completate din coada de
// trimitere, nu placeholder-ul tehnic „[template:nume]” salvat în wa_messages.
// Corpurile vin din aceleași constante din care se creează șabloanele la
// Meta, ca afișarea să nu se despartă de textul aprobat.
import {
  WA_OWNER_TAKEOVER_BODY_RENT,
  WA_OWNER_TAKEOVER_BODY_SALE,
  WA_OWNER_TAKEOVER_TEMPLATE_RENT,
  WA_OWNER_TAKEOVER_TEMPLATE_SALE,
  WA_OWNER_TWO_STEP_BODY,
  WA_OWNER_TWO_STEP_TEMPLATE,
} from "../../supabase/functions/_shared/waOwnerOutreachTemplate";
import {
  WA_PUBLISH_CONSENT_BODY,
  WA_PUBLISH_CONSENT_TEMPLATE,
  WA_PUBLISH_CONSENT_V3_BODY,
  WA_PUBLISH_CONSENT_PREVIOUS_TEMPLATE,
} from "../../supabase/functions/_shared/waPublishConsentTemplate";

export const WA_TEMPLATE_BODIES: Record<string, string> = {
  [WA_OWNER_TWO_STEP_TEMPLATE]: WA_OWNER_TWO_STEP_BODY,
  [WA_OWNER_TAKEOVER_TEMPLATE_SALE]: WA_OWNER_TAKEOVER_BODY_SALE,
  [WA_OWNER_TAKEOVER_TEMPLATE_RENT]: WA_OWNER_TAKEOVER_BODY_RENT,
  [WA_PUBLISH_CONSENT_TEMPLATE]: WA_PUBLISH_CONSENT_BODY,
  [WA_PUBLISH_CONSENT_PREVIOUS_TEMPLATE]: WA_PUBLISH_CONSENT_V3_BODY,
};

/** Completează {{1}}, {{2}}… cu parametrii trimiși; lipsa rămâne marcată. */
export function renderWaTemplateBody(body: string, params?: readonly unknown[] | null): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_m, n: string) => {
    const v = params?.[Number(n) - 1];
    const s = v == null ? "" : String(v).trim();
    return s || `[variabila ${n} nesalvată]`;
  });
}

const PLACEHOLDER = /^\[template:([^\]]+)\]\s*(.*)$/s;

/**
 * Textul de afișat pentru un mesaj din fir. Mesajele obișnuite rămân ca
 * atare; placeholder-ul de șablon devine corpul șablonului cu variabilele
 * completate (sau marcate clar când parametrii nu sunt găsiți).
 */
export function waMessageDisplayText(
  content: string | null,
  templateName: string | null,
  params?: readonly unknown[] | null,
): string {
  const raw = (content ?? "").trim();
  const m = raw.match(PLACEHOLDER);
  const name = templateName || m?.[1] || null;
  if (!m && !(name && !raw)) return raw || "—";
  if (!name) return raw || "—";
  const body = WA_TEMPLATE_BODIES[name];
  if (!body) {
    // Șablon necunoscut în cod: măcar parametrii salvați, nu placeholder-ul.
    const tail = (m?.[2] ?? "").trim();
    const joined = (params ?? []).map((p) => String(p ?? "").trim()).filter(Boolean).join(" | ");
    return tail || joined || `Mesaj șablon (${name}) — textul nu e în cod`;
  }
  return renderWaTemplateBody(body, params);
}

export type WaQueueTemplateRow = {
  template_name: string | null;
  template_params: unknown;
  sent_at: string | null;
  created_at: string | null;
};

/**
 * Parametrii pentru un mesaj șablon: rândul din coadă cu același șablon,
 * cel mai apropiat în timp de mesaj (trimis înainte sau imediat după
 * înregistrarea în fir). Fără potrivire rezonabilă: null.
 */
export function templateParamsForMessage(
  rows: readonly WaQueueTemplateRow[],
  templateName: string | null,
  messageCreatedAt: string,
): string[] | null {
  if (!templateName) return null;
  const t = new Date(messageCreatedAt).getTime();
  let best: { params: string[]; diff: number } | null = null;
  for (const r of rows) {
    if (r.template_name !== templateName) continue;
    const when = r.sent_at || r.created_at;
    if (!when) continue;
    const diff = Math.abs(new Date(when).getTime() - t);
    if (diff > 10 * 60_000) continue;
    const params = Array.isArray(r.template_params)
      ? r.template_params.map((p) => String(p ?? ""))
      : [];
    if (!best || diff < best.diff) best = { params, diff };
  }
  return best?.params ?? null;
}
