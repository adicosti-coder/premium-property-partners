import { describe, expect, it } from "vitest";
import {
  CALL_VIEWS,
  COLLECTION_TOOL_LINKS,
  COLD_CALLING_TOOLS,
  TRAINING_TOOLS,
  coldCallingVisible,
  voiceAgentSections,
} from "./voiceAgentLayout";

describe("voiceAgentLayout", () => {
  it("Training Lab e prima secțiune, lângă lecții", () => {
    expect(voiceAgentSections(false)[0]).toBe("training-lab");
    expect(voiceAgentSections(true)[0]).toBe("training-lab");
  });

  it("sunarea la rece e arhivată implicit și revine doar cu comutatorul", () => {
    expect(coldCallingVisible(null)).toBe(false);
    expect(coldCallingVisible("false")).toBe(false);
    expect(coldCallingVisible("true")).toBe(true);
    expect(voiceAgentSections(false)).not.toContain("sunare-la-rece-arhivata");
    expect(voiceAgentSections(true)).toContain("sunare-la-rece-arhivata");
    expect([...COLD_CALLING_TOOLS]).toEqual(["autopilot", "auto-dial", "batch-calling"]);
  });

  it("instrumentele de colectare au destinație la colectare, nu pe pagina de voce", () => {
    expect(COLLECTION_TOOL_LINKS.map((t) => t.href)).toEqual([
      "/admin/flux-proprietari",
      "/admin/listing-import",
      "/scraper-leads",
    ]);
    const sections = voiceAgentSections(true);
    for (const tool of COLLECTION_TOOL_LINKS) expect(sections).not.toContain(tool.id);
  });

  it("antrenamentul și vederile apelurilor sunt contopite, fără duplicate", () => {
    expect(TRAINING_TOOLS[0]).toBe("training-lab");
    expect(new Set(TRAINING_TOOLS).size).toBe(TRAINING_TOOLS.length);
    expect(new Set(CALL_VIEWS).size).toBe(CALL_VIEWS.length);
    expect(CALL_VIEWS).not.toContain("twilio-calls-log");
    expect(CALL_VIEWS).not.toContain("results-dashboard");
  });
});
