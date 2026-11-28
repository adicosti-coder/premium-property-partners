/** Reject list responses started before a confirmed deletion, including realtime refreshes. */
export class ConversationDeletionGuard {
  private revision = 0;
  private removed = new Set<string>();

  beginRead() { return ++this.revision; }
  isCurrent(revision: number) { return this.revision === revision; }
  hasDeleted(id: string) { return this.removed.has(id); }
  remove(id: string) { this.removed.add(id); this.revision++; }
  visible<T extends { id: string }>(rows: T[]): T[] {
    return rows.filter(row => !this.removed.has(row.id));
  }
}