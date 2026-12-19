import { describe, expect, it } from "vitest";
import {
  TURNSTILE_PREVIEW_HOST as FRONTEND_HOST,
  isTurnstilePreviewHost as frontendIsPreview,
} from "./turnstilePreview";
import {
  TURNSTILE_PREVIEW_HOST as EDGE_HOST,
  claimsTurnstilePreviewHost,
  turnstilePreviewBypassAllowed,
} from "../../supabase/functions/_shared/turnstilePreview.ts";

// Guard (Adrian, 19 Dec 2026): the preview Turnstile bypass must stay scoped
// to the exact id-preview host plus a verified admin session. Production
// hosts and forged origins without admin never bypass.
describe("turnstile preview bypass guard", () => {
  it("keeps the frontend and edge mirrors on the same exact host", () => {
    expect(FRONTEND_HOST).toBe(EDGE_HOST);
    expect(FRONTEND_HOST).toBe(
      "id-preview--b9975a45-416b-429b-b6fa-9e3d771a5693.lovable.app",
    );
    expect(frontendIsPreview(FRONTEND_HOST)).toBe(true);
    expect(frontendIsPreview("realtrust.ro")).toBe(false);
    expect(frontendIsPreview("www.realtrust.ro")).toBe(false);
    expect(frontendIsPreview("realtrust-aparthotel.lovable.app")).toBe(false);
    expect(frontendIsPreview(`evil-${FRONTEND_HOST}`)).toBe(false);
    expect(frontendIsPreview(null)).toBe(false);
  });

  it("allows the bypass only for preview host + verified admin", () => {
    const preview = `https://${FRONTEND_HOST}`;
    expect(
      turnstilePreviewBypassAllowed({ origin: preview, referer: null, adminVerified: true }),
    ).toBe(true);
    expect(
      turnstilePreviewBypassAllowed({
        origin: null,
        referer: `${preview}/rezervare`,
        adminVerified: true,
      }),
    ).toBe(true);
    // Forged preview origin without an admin session: no bypass.
    expect(
      turnstilePreviewBypassAllowed({ origin: preview, referer: null, adminVerified: false }),
    ).toBe(false);
    // Admin on production still passes Turnstile: no bypass.
    expect(
      turnstilePreviewBypassAllowed({
        origin: "https://realtrust.ro",
        referer: "https://realtrust.ro/rezervare",
        adminVerified: true,
      }),
    ).toBe(false);
    expect(
      turnstilePreviewBypassAllowed({ origin: null, referer: null, adminVerified: true }),
    ).toBe(false);
    expect(claimsTurnstilePreviewHost("not a url", null)).toBe(false);
  });
});
