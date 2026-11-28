import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteWhatsappConversation } from "./DeleteWhatsappConversation";

const { rpc, toast } = vi.hoisted(() => ({ rpc: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/supabaseClient", () => ({ supabase: { rpc } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

describe("WhatsApp deletion confirmation", () => {
  beforeEach(() => { rpc.mockReset(); toast.mockReset(); });
  const target = { id: "fdda9010-450a-4440-8999-000000000001", label: "Test" };

  it("does not delete when opening or cancelling the confirmation", () => {
    const onDeleted = vi.fn();
    render(<DeleteWhatsappConversation conversation={target} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Șterge conversația selectată" }));
    fireEvent.click(screen.getByRole("button", { name: "Renunță" }));
    expect(rpc).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("deletes exactly the confirmed target and updates the list only after persistence", async () => {
    rpc.mockResolvedValue({ data: { ok: true }, error: null });
    const onDeleted = vi.fn();
    render(<DeleteWhatsappConversation conversation={target} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Șterge conversația selectată" }));
    fireEvent.click(screen.getByRole("button", { name: "Da, șterge definitiv" }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(target.id));
    expect(rpc).toHaveBeenCalledExactlyOnceWith("admin_delete_wa_conversation", {
      p_conversation_id: target.id, p_confirm: true,
    });
  });

  it("keeps the conversation on a server refusal", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Acces refuzat" } });
    const onDeleted = vi.fn();
    render(<DeleteWhatsappConversation conversation={target} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Șterge conversația selectată" }));
    fireEvent.click(screen.getByRole("button", { name: "Da, șterge definitiv" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
    expect(onDeleted).not.toHaveBeenCalled();
  });
});