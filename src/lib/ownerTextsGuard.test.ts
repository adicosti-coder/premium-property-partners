import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gardă contra reapariției textelor vechi contradictorii (Adrian, 18 dec 2026):
 * preluare întâi pe realtrust.ro, dovada 25+ ani, fără clienți existenți
 * inventați, fără garanții, fără ticul „Înțeleg perfect” impus.
 * Formulările interzise pot apărea doar în interdicții explicite.
 */
const SOURCES = [
  "src/lib/ownerOutreachTemplates.ts",
  "src/components/admin/ProspectManager.tsx",
  "src/pages/ScraperLeads.tsx",
  "src/utils/pdf/sections/visionPage.ts",
  "supabase/functions/_shared/rentalIntroMessage.ts",
  "supabase/functions/_shared/waOwnerRecontact.ts",
  "supabase/functions/_shared/waOwnerOutreachTemplate.ts",
  "supabase/functions/_shared/andreiConversationPolicy.ts",
  "supabase/functions/voice-agent-twiml/index.ts",
  "supabase/functions/send-simulation-reminder/index.ts",
  "supabase/functions/wa-create-owner-outreach-template/index.ts",
];
const FORBIDDEN = [
  /30-40% mai mare|40-60% mai mult|40% mai mult|2\.7x|câștigă dublu/,
  /clienți chiriași verificați|clienți calificați|investitori care caută exact|client potrivit în sistem|cumpărător potrivit/,
  /Garanție chirie|Garantăm chiria|plătim (toate )?utilitățile|asigurat integral/,
  /Contract minim 1 an|contractul e pe minim 1 an|referral: 5%|referral e 5%/,
  /Parteneriat exclusiv|Design & staging inclus|convertit peste 15|de peste 2 ani/,
  /câștigă în medie 1\.200|între 800€ și (1\.400|2\.000)€|900-1\.300€|1\.200-1\.800€/,
];
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

describe("owner-facing texts stay on the approved order", () => {
  it.each(SOURCES)("%s has no forbidden old claim", (file) => {
    const text = read(file);
    for (const re of FORBIDDEN) expect(text.match(re)?.[0] ?? null).toBeNull();
  });
  it("voice policy never imposes the Înțeleg perfect tic as a reply", () => {
    const text = read("supabase/functions/_shared/andreiConversationPolicy.ts");
    expect(text).not.toMatch(/„Înțeleg perfect[.!]/);
    expect(read("supabase/functions/voice-agent-twiml/index.ts")).not.toContain("Înțeleg perfect");
  });
  it("v1 template body cannot be recreated", () => {
    const text = read("supabase/functions/_shared/waOwnerOutreachTemplate.ts");
    expect(text).not.toContain("export const WA_OWNER_OUTREACH_BODY");
    expect(read("supabase/functions/wa-create-owner-outreach-template/index.ts")).toContain("template_retired");
  });
});
