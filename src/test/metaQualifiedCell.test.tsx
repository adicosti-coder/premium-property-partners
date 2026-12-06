import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), sent: ["ql:L1:contacted"] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: mocks.invoke },
    from: () => ({ select: () => ({ like: () => ({ eq: async () => ({ data: mocks.sent.map(event_id => ({ event_id })) }) }) }) }),
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { MetaQualifiedCell } from "@/components/admin/leads/columns/MetaQualifiedCell";

describe("Meta qualified lead buttons", () => {
  it("marks already sent stages and sends a new stage once", async () => {
    mocks.invoke.mockResolvedValue({ data: { ok: true }, error: null });
    render(<QueryClientProvider client={new QueryClient()}><MetaQualifiedCell lead={{ id: "L1" } as never} /></QueryClientProvider>);
    await waitFor(() => expect(screen.getByRole("button", { name: /Sunat/ })).toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Ofertă" }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("meta-qualified-lead", { body: { lead_id: "L1", stage: "offer_sent" } }));
    expect(screen.getByRole("button", { name: "Contract" })).not.toBeDisabled();
  });
});
