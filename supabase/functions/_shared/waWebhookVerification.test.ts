import { describe, expect, it } from "vitest";
import { verifyWhatsAppSubscription } from "./waWebhookVerification";

const requestUrl = (token: string) => {
  const url = new URL("https://example.test/webhook");
  url.searchParams.set("hub.mode", "subscribe");
  url.searchParams.set("hub.verify_token", token);
  url.searchParams.set("hub.challenge", "test-challenge");
  return url;
};

describe("WhatsApp subscription verification", () => {
  it("accepts only the configured secret and returns Meta's challenge", async () => {
    const response = verifyWhatsAppSubscription(requestUrl("test-server-secret"), "test-server-secret");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("test-challenge");
  });
  it("rejects a caller token that differs from the secret", () => {
    expect(verifyWhatsAppSubscription(requestUrl("public-old-token"), "test-server-secret").status).toBe(403);
  });
  it("fails closed when no secret is configured", () => {
    expect(verifyWhatsAppSubscription(requestUrl("public-old-token"), undefined).status).toBe(503);
  });
  it("does not echo challenges for unsupported subscription modes", () => {
    const url = requestUrl("test-server-secret");
    url.searchParams.set("hub.mode", "other");
    expect(verifyWhatsAppSubscription(url, "test-server-secret").status).toBe(403);
  });
});