import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  navigate: vi.fn(),
  conversion: vi.fn(),
}));

vi.mock("@/lib/supabaseClient", () => ({
  supabase: { functions: { invoke: mocks.invoke } },
}));
vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ language: "ro" }),
}));
vi.mock("@/lib/conversionTracking", () => ({
  trackConversion: mocks.conversion,
}));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mocks.navigate };
});
vi.mock("@marsidev/react-turnstile", () => ({ Turnstile: () => null }));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

import GuestGuideLeadMagnet from "./GuestGuideLeadMagnet";

const renderWidget = () => render(
  <MemoryRouter>
    <GuestGuideLeadMagnet />
  </MemoryRouter>,
);

const openForm = () => {
  renderWidget();
  fireEvent.click(screen.getByRole("button", { name: "Ghid Turistic Gratuit" }));
  return screen.getByLabelText("Email pentru ghid");
};

describe("GuestGuideLeadMagnet", () => {
  beforeEach(() => {
    sessionStorage.clear();
    mocks.invoke.mockImplementation((name: string) => {
      if (name === "get-turnstile-site-key") return Promise.resolve({ data: {}, error: null });
      return Promise.resolve({ data: { success: true }, error: null });
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("does not subscribe an invalid email address", () => {
    const input = openForm();
    fireEvent.change(input, { target: { value: "adresa-invalida" } });
    fireEvent.submit(input.closest("form")!);

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(mocks.invoke).not.toHaveBeenCalledWith("subscribe-newsletter", expect.anything());
    expect(mocks.conversion).not.toHaveBeenCalled();
  });

  it("sends the guide only after subscription and opens the translated article on demand", async () => {
    const input = openForm();
    fireEvent.change(input, { target: { value: "  oaspete@example.com  " } });
    fireEvent.submit(input.closest("form")!);

    const openButton = await screen.findByRole("button", { name: "Deschide ghidul acum" });
    expect(mocks.invoke).toHaveBeenNthCalledWith(2, "subscribe-newsletter", expect.objectContaining({
      body: expect.objectContaining({ email: "oaspete@example.com", formType: "guest_guide_lead_magnet" }),
    }));
    expect(mocks.invoke).toHaveBeenNthCalledWith(3, "send-guest-guide-email", {
      body: { email: "oaspete@example.com", language: "ro" },
    });
    expect(mocks.conversion).toHaveBeenCalledTimes(1);

    fireEvent.click(openButton);
    expect(mocks.navigate).toHaveBeenCalledWith("/blog/ghid-turistic-timisoara-atractii-activitati");
  });

  it("does not report a conversion when subscription fails", async () => {
    mocks.invoke.mockImplementation((name: string) => {
      if (name === "subscribe-newsletter") return Promise.resolve({ data: null, error: new Error("offline") });
      return Promise.resolve({ data: {}, error: null });
    });
    const input = openForm();
    fireEvent.change(input, { target: { value: "oaspete@example.com" } });
    fireEvent.submit(input.closest("form")!);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(mocks.conversion).not.toHaveBeenCalled();
    expect(mocks.invoke).not.toHaveBeenCalledWith("send-guest-guide-email", expect.anything());
    expect(sessionStorage.getItem("guestGuideAccessed")).toBeNull();
  });
});
