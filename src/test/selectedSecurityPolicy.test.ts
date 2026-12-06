import { describe, expect, it } from "vitest";
import { approvedSitemapSelection, APPROVED_SITEMAPS } from "../../supabase/functions/_shared/sitemapSubmissionPolicy";
import { analysisLeadReceiptPath } from "../pages/analysisLeadReceipt";

describe("approved sitemap submission", () => {
  it("keeps all four existing server-selected sitemaps", () => {
    expect(approvedSitemapSelection(undefined)).toEqual([...APPROVED_SITEMAPS]);
    expect(approvedSitemapSelection(["https://realtrust.ro/sitemap.xml"])).toEqual(["https://realtrust.ro/sitemap.xml"]);
  });
  it("rejects arbitrary hosts and unapproved paths", () => {
    for (const url of ["https://attacker.example/sitemap.xml", "https://realtrust.ro/arbitrary.xml", "https://realtrust.ro/sitemap.xml?next=evil"]) {
      expect(() => approvedSitemapSelection([url])).toThrow("invalid_sitemap_selection");
    }
  });
});

describe("private lead timeline receipts", () => {
  it("routes unbound duplicate receipts to generic confirmation", () => {
    expect(analysisLeadReceiptPath("12345678-1234-1234-1234-123456789abc")).toBe("/multumim");
  });
  it("preserves the timeline for a new lead capability", () => {
    const token = "a".repeat(64);
    expect(analysisLeadReceiptPath(token)).toBe(`/status-lead/${token}`);
  });
});