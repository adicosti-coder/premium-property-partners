import { describe, expect, it } from "vitest";
import { ConversationDeletionGuard } from "./waConversationDeletion";

describe("confirmed WhatsApp deletion", () => {
  it("never reintroduces a deleted conversation from an older list request", () => {
    const guard = new ConversationDeletionGuard();
    const request = guard.beginRead();
    guard.remove("deleted-conversation");
    expect(guard.isCurrent(request)).toBe(false);
    expect(guard.visible([{ id: "deleted-conversation" }, { id: "other" }])).toEqual([{ id: "other" }]);
  });
  it("keeps other conversations and accepts the next fresh read", () => {
    const guard = new ConversationDeletionGuard();
    guard.remove("deleted-conversation");
    const request = guard.beginRead();
    expect(guard.isCurrent(request)).toBe(true);
    expect(guard.hasDeleted("other")).toBe(false);
    expect(guard.visible([{ id: "other" }])).toEqual([{ id: "other" }]);
  });
  it("rejects a previous concurrent refresh", () => {
    const guard = new ConversationDeletionGuard();
    const old = guard.beginRead();
    const latest = guard.beginRead();
    expect(guard.isCurrent(old)).toBe(false);
    expect(guard.isCurrent(latest)).toBe(true);
  });
});