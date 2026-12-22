import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Punctele 7–10 (Adrian, 22 dec 2026): fără resturi Twilio în pagina de
// proprietari, o singură coadă cu trei vederi, export CSV doar cu
// confirmare, fereastra de trimitere 09:00–19:00 luni–sâmbătă.
const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const page = read("src/pages/ProspectListings.tsx");

describe("curățarea paginii de proprietari", () => {
  it("fără Pending Credentials, reluare apeluri sau campanie vocală", () => {
    expect(page).not.toContain("Twilio");
    expect(page).not.toContain("Reia apelurile");
    expect(page).not.toContain("În așteptare credențiale");
    expect(page).not.toContain("voice-agent-bulk-campaign");
    expect(page).not.toContain("resume_pending");
  });

  it("vocea e condiționată de răspunsul interesat", () => {
    expect(page).toContain("canVoiceCallAfterInterestedReply");
    expect(page).toContain("Voce după răspuns interesat");
  });

  it("exportul CSV cere confirmare cu consecința scrisă", () => {
    expect(page).toContain("Exportezi lista cu telefoane?");
    expect(page).toContain("număr de telefon în clar");
  });

  it("fereastra de trimitere e 09:00–19:00, nu 09:00–20:00", () => {
    expect(page).toContain("09:00–19:00");
    expect(page).not.toContain("09:00–20:00");
  });

  it("serverul nu mai marchează pending_credentials", () => {
    const autoDial = read("supabase/functions/voice-agent-auto-dial/index.ts");
    expect(autoDial).not.toContain('lifecycle_status: "pending_credentials"');
    expect(autoDial).toContain('skipped: "twilio_not_configured"');
    expect(read("supabase/functions/voice-agent-bulk-campaign/index.ts")).not.toContain("pending_credentials");
    expect(read("src/components/admin/VoiceAgentCommandCenter.tsx")).not.toContain("pending_credentials");
    const migration = read("supabase/migrations/20261222230000_curatare-pending-credentials.sql");
    expect(migration).toContain("lifecycle_status = 'pending_credentials'");
    expect(migration).toContain("lifecycle_status = 'new'");
  });

  it("fereastra follow-up e 09:00–19:00 peste tot, fără 19:30", () => {
    for (const path of [
      "supabase/functions/_shared/estimateFollowup.ts",
      "supabase/functions/wa-owner-recontact/index.ts",
      "supabase/functions/wa-outbound-queue-worker/index.ts",
      "supabase/functions/lead-auto-classify-agency/index.ts",
      "supabase/functions/automation-orchestrator/index.ts",
      "supabase/functions/AGENTS.md",
      "src/components/admin/EstimateLinkOpensPanel.tsx",
    ]) {
      expect(read(path), path).not.toContain("09:00–19:30");
      expect(read(path), path).toContain("09:00–19:00");
    }
    // Fereastra reală de trimitere: CLOSE_MIN = 19:00 în outreachWindow.
    expect(read("supabase/functions/_shared/ownerOutreachPolicy.ts")).toContain("const CLOSE_MIN = 19 * 60");
  });

  it("o singură coadă, trei vederi, în toate paginile", () => {
    expect(page).toContain('<OwnerQueueViews active="contact" />');
    expect(read("src/components/admin/ProspectTriageQueue.tsx")).toContain('<OwnerQueueViews active="verify" />');
    expect(read("src/components/admin/ScrapedListingsTriage.tsx")).toContain('<OwnerQueueViews active="triage" />');
  });
});
