import { describe, expect, it } from "vitest";
import {
  ALERT_DAILY_CAP, buildChatErrorAlertEmail, classifyGatewayStatus, classifyThrown, decideChatErrorAlert,
  PROVIDER_ERROR_DETAIL_MAX, sanitizeProviderErrorDetail,
} from "../../supabase/functions/_shared/chatErrorAlertPolicy";

const now = new Date("2026-12-13T21:30:00Z");
const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000);
const base = { now, errorsInWindow: 1, lastAlertAt: {}, alertsLast24h: 0 };

describe("alerta de erori a asistentului Andrei", () => {
  it("402 declanșează imediat, de la prima eroare", () => {
    expect(classifyGatewayStatus(402)).toBe("credits_exhausted");
    expect(decideChatErrorAlert({ ...base, errorType: "credits_exhausted" }))
      .toEqual({ send: true, alertType: "credits_exhausted", reason: "credits_402" });
  });

  it("3 erori în 30 de minute declanșează; 2 nu", () => {
    expect(decideChatErrorAlert({ ...base, errorType: "gateway_5xx", errorsInWindow: 2 }).send).toBe(false);
    expect(decideChatErrorAlert({ ...base, errorType: "gateway_5xx", errorsInWindow: 3 }))
      .toEqual({ send: true, alertType: "error_burst", reason: "burst" });
    expect(decideChatErrorAlert({ ...base, errorType: "timeout", errorsInWindow: 3 }).send).toBe(true);
  });

  it("a doua alertă de același tip în aceeași oră nu se trimite", () => {
    const d = decideChatErrorAlert({ ...base, errorType: "credits_exhausted", lastAlertAt: { credits_exhausted: minsAgo(59) } });
    expect(d).toEqual({ send: false, alertType: "credits_exhausted", reason: "cooldown" });
    expect(decideChatErrorAlert({ ...base, errorType: "gateway_5xx", errorsInWindow: 9, lastAlertAt: { error_burst: minsAgo(10) } }).send).toBe(false);
  });

  it("după o oră alerta de același tip se poate trimite din nou, iar un alt tip nu e blocat", () => {
    expect(decideChatErrorAlert({ ...base, errorType: "credits_exhausted", lastAlertAt: { credits_exhausted: minsAgo(61) } }).send).toBe(true);
    expect(decideChatErrorAlert({ ...base, errorType: "credits_exhausted", lastAlertAt: { error_burst: minsAgo(5) } }).send).toBe(true);
  });

  it("plafonul zilnic oprește orice alertă nouă", () => {
    expect(decideChatErrorAlert({ ...base, errorType: "credits_exhausted", alertsLast24h: ALERT_DAILY_CAP }))
      .toEqual({ send: false, alertType: "credits_exhausted", reason: "daily_cap" });
  });

  it("clasifică statusurile și excepțiile", () => {
    expect(classifyGatewayStatus(503)).toBe("gateway_5xx");
    expect(classifyGatewayStatus(429)).toBe("rate_limited");
    expect(classifyThrown(new DOMException("The signal has been aborted", "TimeoutError"))).toBe("timeout");
    expect(classifyThrown(new TypeError("error sending request"))).toBe("network");
  });

  it("e-mailul pentru 402 spune cauza și acțiunea cerute", () => {
    const { subject, html } = buildChatErrorAlertEmail({
      alertType: "credits_exhausted", errorType: "credits_exhausted", httpStatus: 402,
      model: "google/gemini-3-flash-preview", errorsInWindow: 1, now,
    });
    expect(subject).toContain("402");
    expect(html).toContain("Creditele Lovable sunt probabil epuizate");
    expect(html).toContain("Reîncărcați creditele; până atunci Andrei răspunde doar cu răspunsurile predefinite și fallback WhatsApp");
  });

  it("pe Gemini direct, 400/401/403 e configurare, nu credite; 429 rămâne cotă", () => {
    expect(classifyGatewayStatus(400, "gemini")).toBe("provider_config");
    expect(classifyGatewayStatus(401, "gemini")).toBe("provider_config");
    expect(classifyGatewayStatus(403, "gemini")).toBe("provider_config");
    expect(classifyGatewayStatus(429, "gemini")).toBe("rate_limited");
    expect(classifyGatewayStatus(402, "gemini")).toBe("credits_exhausted");
    expect(classifyGatewayStatus(503, "gemini")).toBe("gateway_5xx");
    expect(decideChatErrorAlert({ ...base, errorType: "provider_config" }))
      .toEqual({ send: true, alertType: "provider_config", reason: "provider_config" });
  });

  it("402 pe Gemini alertează imediat, ca eroare de facturare", () => {
    const errorType = classifyGatewayStatus(402, "gemini");
    expect(decideChatErrorAlert({ ...base, errorType }))
      .toEqual({ send: true, alertType: "credits_exhausted", reason: "credits_402" });
    const { subject, html } = buildChatErrorAlertEmail({
      alertType: "credits_exhausted", errorType, httpStatus: 402,
      model: "gemini-3-flash-preview", provider: "gemini", errorsInWindow: 1, now,
    });
    expect(subject).toContain("402");
    expect(html).toContain("Soldul preplătit al proiectului Gemini");
    expect(html).not.toContain("Creditele Lovable sunt probabil epuizate");
  });

  it("e-mailul pentru Gemini nu spune să reîncarci creditele Lovable", () => {
    const config = buildChatErrorAlertEmail({
      alertType: "provider_config", errorType: "provider_config", httpStatus: 403,
      model: "gemini-3-flash-preview", provider: "gemini", errorsInWindow: 1, now,
    });
    expect(config.subject).toContain("Gemini");
    expect(config.html).toContain("GEMINI_API_KEY");
    expect(config.html).toContain("Google Gemini (API direct)");
    expect(config.html).not.toContain("Reîncărcați creditele");

    const burst = buildChatErrorAlertEmail({
      alertType: "error_burst", errorType: "rate_limited", httpStatus: 429,
      model: "gemini-3-flash-preview", provider: "gemini", errorsInWindow: 3, now,
    });
    expect(burst.html).toContain("Google AI Studio");
    expect(burst.html).not.toContain("credite Lovable");
  });
  it("corpul erorii furnizorului e trunchiat, fără chei, și ajunge în e-mail", () => {
    const body = JSON.stringify({ error: { message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } });
    expect(sanitizeProviderErrorDetail(body)).toContain("API key not valid");
    expect(sanitizeProviderErrorDetail("  \n ")).toBeNull();
    expect(sanitizeProviderErrorDetail(null)).toBeNull();
    const withKey = sanitizeProviderErrorDetail("key AIzaSyD1234567890abcdefghij rejected");
    expect(withKey).not.toContain("AIzaSyD1234567890abcdefghij");
    expect(withKey).toContain("[cheie redactată]");
    const long = sanitizeProviderErrorDetail("x".repeat(2000));
    expect(long!.length).toBeLessThanOrEqual(PROVIDER_ERROR_DETAIL_MAX + 1);
    const { html } = buildChatErrorAlertEmail({
      alertType: "provider_config", errorType: "provider_config", httpStatus: 400,
      model: "gemini-3-flash-preview", provider: "gemini", errorsInWindow: 1, now,
      providerErrorDetail: sanitizeProviderErrorDetail(body),
    });
    expect(html).toContain("Detaliu furnizor");
    expect(html).toContain("API key not valid");
  });
});
