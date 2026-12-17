import { describe, expect, it } from "vitest";
import { resolveArticleNotice } from "./content.ts";

describe("community article notice content", () => {
  it("sends only the notice matching the saved status", () => {
    expect(resolveArticleNotice("approved", { status: "approved" }, null)).toEqual({});
    expect(resolveArticleNotice("approved", { status: "pending" }, null)).toBeNull();
    expect(resolveArticleNotice("rejected", { status: "approved" }, null)).toBeNull();
  });

  it("takes rejection feedback from the saved review", () => {
    expect(resolveArticleNotice("rejected", { status: "rejected", admin_feedback: " Prea scurt " }, null)).toEqual({ feedback: "Prea scurt" });
  });

  it("names a winner only for the contest that saved this article as winner", () => {
    expect(resolveArticleNotice("winner", { status: "winner" }, null)).toBeNull();
    expect(resolveArticleNotice("winner", { status: "winner" }, { name: "Iarna 2026", prize_description: "2 nopți" }))
      .toEqual({ contestName: "Iarna 2026", prizeName: "2 nopți" });
  });
});
