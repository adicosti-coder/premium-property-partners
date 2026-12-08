import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useEffect } from "react";
import ProprietariTimisoara from "./ProprietariTimisoara";

const mocks = vi.hoisted(() => ({ submitLead: vi.fn(), conversion: vi.fn(), invoke: vi.fn() }));
vi.mock("@/lib/supabaseClient", () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock("@/components/ThemeToggle", () => ({ default: () => null }));
vi.mock("@/lib/leadSubmission", () => ({ submitLead: mocks.submitLead }));
vi.mock("@/lib/conversionTracking", () => ({ formatPhoneInput: (v: string) => `+40${v.slice(1)}`, trackCriticalConversion: mocks.conversion, trackConversion: vi.fn() }));
vi.mock("@/lib/campaignAttribution", () => ({ withCampaignTracking: (v: unknown) => v }));
vi.mock("@/i18n/LanguageContext", () => ({ useLanguage: () => ({ language: "ro" }) }));
vi.mock("@/components/SEOHead", () => ({ default: () => null }));
vi.mock("@/components/OwnerAdsSecurity", () => ({ default: ({ onToken }: { onToken: (v: string) => void }) => {
  useEffect(() => onToken("test-verification"), [onToken]); return null;
} }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ children, value, onValueChange }: any) => <select value={value} onChange={e => onValueChange(e.target.value)} aria-label={value === "2" ? "Camere test" : "Zonă test"}>{children}</select>,
  SelectTrigger: () => null, SelectValue: () => null, SelectContent: ({ children }: any) => children,
  SelectItem: ({ value, children }: any) => <option value={value}>{children}</option>,
}));

async function completeForm() {
  render(<MemoryRouter><ProprietariTimisoara /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Zonă test"), { target: { value: "cetate" } });
  fireEvent.click(screen.getByRole("button", { name: /Vreau oferta de administrare/ }));
  fireEvent.change(screen.getByLabelText("Nume"), { target: { value: "Test cerere" } });
  fireEvent.change(screen.getByLabelText("Telefon"), { target: { value: "0722 123 456" } });
  fireEvent.click(screen.getByRole("checkbox"));
  await waitFor(() => expect(screen.getByRole("button", { name: /Solicită oferta/ })).toBeEnabled());
}
describe("Cererea de administrare din reclame", () => {
  beforeEach(() => {
    vi.clearAllMocks(); HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
    mocks.invoke.mockResolvedValue({ data: { delivery: { visitor: { status: "sent" } } }, error: null });
  });
  it("nu acordă detaliile și nu înregistrează conversie dacă salvarea eșuează", async () => {
    mocks.submitLead.mockResolvedValue({ ok: false });
    await completeForm();
    fireEvent.click(screen.getByRole("button", { name: /Solicită oferta/ }));
    await screen.findByText(/Cererea nu a fost confirmată/);
    expect(mocks.conversion).not.toHaveBeenCalled();
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/Chiria actuală/)).not.toBeInTheDocument();
  });
  it("deblochează lunile după salvare, cu o singură conversie și suprafața reală", async () => {
    mocks.submitLead.mockResolvedValue({ ok: true, leadId: "test-saved-lead", reportToken: "visitor-capability" });
    await completeForm();
    const button = screen.getByRole("button", { name: /Solicită oferta/ });
    fireEvent.click(button); fireEvent.click(button);
    await screen.findByText("Cererea a fost înregistrată");
    expect(mocks.submitLead).toHaveBeenCalledTimes(1);
    expect(mocks.submitLead.mock.calls[0][0]).toMatchObject({ source: "calculator_unificat_proprietari_timisoara", property_area: 55, simulation_data: { rooms: 2, zone_key: "cetate", gdpr_consent: true }, captcha_token: "test-verification" });
    expect(mocks.conversion).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(1));
    expect(mocks.invoke).toHaveBeenCalledWith("handle-lead-whatsapp", { body: expect.objectContaining({ lead_id: "test-saved-lead", report_token: "visitor-capability", zona: "Timișoara · Centru / Cetate", numar_camere: 2, suprafata_mp: 55 }) });
    expect(screen.getByLabelText(/Chiria actuală/)).toBeInTheDocument();
  });
  it("nu retrimite formularul dacă notificarea WhatsApp eșuează după salvare", async () => {
    mocks.submitLead.mockResolvedValue({ ok: true, leadId: "test-saved-lead", reportToken: "visitor-capability" });
    mocks.invoke.mockRejectedValue(new Error("WhatsApp unavailable"));
    await completeForm();
    fireEvent.click(screen.getByRole("button", { name: /Solicită oferta/ }));
    await screen.findByText(/trimiterea confirmării WhatsApp nu este încă verificată/);
    expect(mocks.submitLead).toHaveBeenCalledTimes(1);
    expect(mocks.conversion).toHaveBeenCalledTimes(1);
  });
});