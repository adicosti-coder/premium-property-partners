// Șablonul Meta al pasului 1 (abordarea în 2 pași, Adrian 19 dec 2026).
// Primul contact pleacă doar cu șablonul APPROVED la Meta; până atunci
// rândurile rămân în coadă (amânate, nu anulate și nu trimise pe alt text).
import { WA_BUSINESS_ACCOUNT_ID, WA_API_VERSION, waToken } from "./waConfig.ts";
import {
  WA_OWNER_OUTREACH_LANGUAGE, WA_OWNER_TWO_STEP_COMPONENTS, WA_OWNER_TWO_STEP_TEMPLATE,
} from "./waOwnerOutreachTemplate.ts";
import { takeoverTestTemplateDef } from "./ownerTakeoverTestPolicy.ts";

/** Starea șablonului la Meta (APPROVED / PENDING / REJECTED …); îl trimite la aprobare dacă lipsește. */
export async function ensureOwnerTwoStepTemplate(
  templateName: string = WA_OWNER_TWO_STEP_TEMPLATE,
): Promise<string> {
  const testDef = takeoverTestTemplateDef(templateName);
  const components = testDef ? testDef.components : WA_OWNER_TWO_STEP_COMPONENTS;
  const token = waToken();
  if (!token) return "missing_wa_token";
  const base = `https://graph.facebook.com/${WA_API_VERSION}/${WA_BUSINESS_ACCOUNT_ID}/message_templates`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  try {
    const q = await fetch(`${base}?name=${templateName}&fields=name,status,language&limit=10`, { headers });
    const j = await q.json().catch(() => ({}));
    if (!q.ok) return `check_failed:${JSON.stringify(j).slice(0, 200)}`;
    const t = (j?.data ?? []).find((x: { name?: string; language?: string }) =>
      x.name === templateName && x.language === WA_OWNER_OUTREACH_LANGUAGE);
    if (t) return String(t.status || "UNKNOWN");
    const c = await fetch(base, {
      method: "POST", headers,
      body: JSON.stringify({
        name: templateName, language: WA_OWNER_OUTREACH_LANGUAGE,
        category: "MARKETING", components,
      }),
    });
    const cj = await c.json().catch(() => ({}));
    return c.ok ? String(cj?.status || "PENDING") : `create_failed:${JSON.stringify(cj).slice(0, 200)}`;
  } catch (e) {
    return `check_failed:${String((e as Error)?.message ?? e).slice(0, 120)}`;
  }
}
