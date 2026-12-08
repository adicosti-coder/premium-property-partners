import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { conversationOfferRecipient } from "../../supabase/functions/_shared/waPhone";

describe("offer messages are bound to the stored conversation", () => {
  it("refuses a different requested recipient", () => {
    expect(conversationOfferRecipient("+40700000001", "+40700000002")).toBeNull();
  });
  it("preserves the stored recipient across equivalent phone formats", () => {
    expect(conversationOfferRecipient("0700 000 001", "0040700000001")).toBe("+40700000001");
  });
  it("fails closed for missing or non-mobile stored recipients", () => {
    expect(conversationOfferRecipient(null, "+40700000001")).toBeNull();
    expect(conversationOfferRecipient("0256000001", "0256000001")).toBeNull();
  });
});

describe("price fetch redirect validation", () => {
  let fetchWithSizeCap: typeof import("../../supabase/functions/_shared/urlGuard").fetchWithSizeCap;
  beforeAll(async () => {
    vi.stubGlobal("Deno", { env: { get: () => undefined } });
    ({ fetchWithSizeCap } = await import("../../supabase/functions/_shared/urlGuard"));
  });
  afterAll(() => vi.unstubAllGlobals());

  it("never requests a redirected private or unapproved destination", async () => {
    for (const target of ["http://127.0.0.1/private", "http://169.254.169.254/latest/meta-data", "https://attacker.example/price"]) {
      const remote = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { location: target } }));
      vi.stubGlobal("fetch", remote);
      expect(await fetchWithSizeCap("https://www.olx.ro/anunt", {}, 1024, {})).toMatchObject({ ok: false, status: 403 });
      expect(remote).toHaveBeenCalledTimes(1);
      expect(remote).toHaveBeenCalledWith("https://www.olx.ro/anunt", expect.objectContaining({ redirect: "manual" }));
    }
  });

  it("follows relative redirects only after validating the next hop", async () => {
    const remote = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "/anunt-nou" } }))
      .mockResolvedValueOnce(new Response("pret: 90000"));
    vi.stubGlobal("fetch", remote);
    const result = await fetchWithSizeCap("https://www.olx.ro/anunt", {}, 1024, {});
    expect(result.ok).toBe(true);
    expect(new TextDecoder().decode(result.bytes)).toBe("pret: 90000");
    expect(remote).toHaveBeenLastCalledWith("https://www.olx.ro/anunt-nou", expect.objectContaining({ redirect: "manual" }));
  });

  it("stops redirect loops after the bounded number of hops", async () => {
    const remote = vi.fn().mockImplementation(async () => new Response(null, { status: 302, headers: { location: "/loop" } }));
    vi.stubGlobal("fetch", remote);
    expect(await fetchWithSizeCap("https://www.olx.ro/anunt", {}, 1024, {})).toMatchObject({ ok: false, status: 502 });
    expect(remote).toHaveBeenCalledTimes(6);
  });
});