import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/lib/supabaseClient", () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
import { MetaTestEventPanel } from "@/components/admin/MetaTestEventPanel";

describe("Meta test mode", () => {
  it("needs a test code and always sends test-only requests", async () => {
    mocks.invoke.mockResolvedValue({ data: { ok: true, meta: { events_received: 1 } }, error: null });
    render(<MetaTestEventPanel />);
    const send = screen.getByRole("button", { name: /Trimite eveniment de test/ });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Cod de test/), { target: { value: "TEST1" } });
    fireEvent.change(screen.getByLabelText("Eveniment"), { target: { value: "contract" } });
    fireEvent.click(send);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("events_received: 1"));
    expect(mocks.invoke).toHaveBeenCalledWith("meta-qualified-lead", { body: { stage: "contract", dry_run: true, test_event_code: "TEST1" } });
  });
});
