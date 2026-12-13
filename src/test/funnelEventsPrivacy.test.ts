import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import catalog from "../../.lovable/events.json";

const SOURCES = ["src/pages/ProprietariTimisoara.tsx", "src/components/UnifiedCalculator.tsx"];
type Entry = { privacy: { contains_pii: boolean }; properties_schema: { additionalProperties: boolean; properties?: Record<string, { type?: string; enum?: string[] }> } };
const events = (catalog as unknown as { events: Record<string, Entry> }).events;

describe("funnel measurement events", () => {
  it("registers every project.* event the owner funnel emits", () => {
    const emitted = new Set(SOURCES.flatMap((file) => readFileSync(file, "utf8").match(/"project\.[a-z_]+"/g) ?? []).map((name) => name.slice(1, -1)));
    expect(emitted.size).toBe(8);
    for (const name of emitted) expect(events[name], name).toBeDefined();
  });

  it("allows only fixed labels as properties, so no name, phone or typed text can be sent", () => {
    for (const [name, entry] of Object.entries(events)) {
      expect(entry.privacy.contains_pii, name).toBe(false);
      expect(entry.properties_schema.additionalProperties, name).toBe(false);
      for (const [key, schema] of Object.entries(entry.properties_schema.properties ?? {})) {
        expect(schema.type, `${name}.${key}`).toBe("string");
        expect(Array.isArray(schema.enum) && schema.enum.length > 0, `${name}.${key}`).toBe(true);
      }
    }
  });

  it("reports a saved request only after the server confirmed it", () => {
    const page = readFileSync(SOURCES[0], "utf8");
    expect(page.indexOf("!response.ok || !response.leadId")).toBeGreaterThan(-1);
    expect(page.indexOf('measure("project.owner_ads_lead_saved")')).toBeGreaterThan(page.indexOf("!response.ok || !response.leadId"));
  });
});
