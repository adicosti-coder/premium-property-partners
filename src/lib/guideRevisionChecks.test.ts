import { describe, it, expect } from "vitest";
import { checkGuideRevision } from "../../supabase/functions/guide-auto-refresh/checks";

const prev = "# Ghid\n\n![Piața](a.webp)\n\n## Program\nText ".repeat(5);
describe("checkGuideRevision", () => {
  it("acceptă o revizie care păstrează structura", () => {
    expect(checkGuideRevision(prev, prev.replace("Text", "Text nou")).ok).toBe(true);
  });
  it("respinge eliminarea imaginilor", () => {
    expect(checkGuideRevision(prev, prev.split("![Piața](a.webp)").join("poza lipsă ok")).ok).toBe(false);
  });
  it("respinge textul scurtat mult", () => {
    expect(checkGuideRevision(prev, prev.slice(0, 50)).ok).toBe(false);
  });
});
