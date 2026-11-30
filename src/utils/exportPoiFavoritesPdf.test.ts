import { beforeEach, describe, expect, it, vi } from "vitest";

const insert = vi.fn();
vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    from: () => ({ insert }),
    rpc: vi.fn(),
    functions: { invoke: vi.fn() },
  },
}));

import { createShareableLink, generateShareableLink, parseSharedPois } from "./exportPoiFavoritesPdf";

describe("city guide share links", () => {
  beforeEach(() => insert.mockReset());

  it("opens anonymous shared favorites directly in the city guide", async () => {
    const { link, shareCode } = await createShareableLink(["poi-1", "poi-2"]);
    const url = new URL(link);

    expect(url.pathname).toBe("/cazare");
    expect(url.hash).toBe("#ghid-oras");
    expect(shareCode).toBeNull();
    await expect(parseSharedPois(url.searchParams)).resolves.toEqual({
      poiIds: ["poi-1", "poi-2"],
      shareCode: null,
    });
  });

  it("uses the city guide for tracked share links too", async () => {
    insert.mockResolvedValue({ error: null });
    const { link, shareCode } = await createShareableLink(
      ["poi-1"],
      "00000000-0000-0000-0000-000000000123",
    );
    const url = new URL(link);

    expect(url.pathname).toBe("/cazare");
    expect(url.searchParams.get("share")).toBe(shareCode);
    expect(url.hash).toBe("#ghid-oras");
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ poi_ids: ["poi-1"] }));
  });

  it("keeps the legacy generator on the same working destination", () => {
    const url = new URL(generateShareableLink(["poi-legacy"]));
    expect(url.pathname).toBe("/cazare");
    expect(url.hash).toBe("#ghid-oras");
  });
});
