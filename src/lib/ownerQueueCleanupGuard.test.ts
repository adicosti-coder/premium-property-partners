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

  it("o singură coadă, trei vederi, în toate paginile", () => {
    expect(page).toContain('<OwnerQueueViews active="contact" />');
    expect(read("src/components/admin/ProspectTriageQueue.tsx")).toContain('<OwnerQueueViews active="verify" />');
    expect(read("src/components/admin/ScrapedListingsTriage.tsx")).toContain('<OwnerQueueViews active="triage" />');
  });
});
