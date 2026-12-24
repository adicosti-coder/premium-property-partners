import { describe, expect, it } from "vitest";
import { buttonVariants } from "@/components/ui/button";
import { badgeVariants } from "@/components/ui/badge";

// Adrian, 2026-12-24: outline buttons were practically invisible in Admin
// on the dark theme (border-border = 18% lightness on a 6% background,
// transparent fill), so screens were repaired one by one (PR #171).
// One shared rule instead: the outline variant itself carries a visible
// border and a card fill in both themes, everywhere it is used.
describe("outline variant visibility", () => {
  it("button outline has a visible border and fill, stronger on dark", () => {
    const classes = buttonVariants({ variant: "outline" });
    expect(classes).toContain("border-foreground/25");
    expect(classes).toContain("bg-card/60");
    expect(classes).toContain("dark:border-foreground/35");
    expect(classes).not.toContain("bg-transparent");
    expect(classes).not.toContain("border-border");
  });

  it("badge outline follows the same rule", () => {
    const classes = badgeVariants({ variant: "outline" });
    expect(classes).toContain("border-foreground/25");
    expect(classes).toContain("bg-card/60");
    expect(classes).toContain("dark:border-foreground/35");
  });
});
