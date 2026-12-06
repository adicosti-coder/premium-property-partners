import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useArticleViewTracking } from "./useArticleViewTracking";
const invoke = vi.fn().mockResolvedValue({ error: null });
vi.mock("@/lib/supabaseClient", () => ({ supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } } }));
afterEach(() => { cleanup(); vi.useRealTimers(); sessionStorage.clear(); invoke.mockClear(); });

describe("protected article view recording", () => {
  it("sends only the article identity and does not recount on remount", async () => {
    vi.useFakeTimers();
    const id = "ec246c85-a0e0-4d63-925d-7d3c35b03c5a";
    const first = renderHook(() => useArticleViewTracking(id));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(invoke).toHaveBeenCalledExactlyOnceWith("record-article-view", { body: { article_id: id } });
    first.unmount();
    renderHook(() => useArticleViewTracking(id));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});