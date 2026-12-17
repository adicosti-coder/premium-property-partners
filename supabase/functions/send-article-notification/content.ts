// Variable text of community-article e-mails comes only from saved rows, never from the request.
export type ArticleNoticeType = "approved" | "rejected" | "winner";

export interface StoredSubmission { status?: string | null; admin_feedback?: string | null }
export interface StoredContest { name?: string | null; prize_description?: string | null }

export interface ArticleNotice { feedback?: string; contestName?: string; prizeName?: string }

/** Returns the saved details for the notice, or null when the saved state does not match the requested type. */
export function resolveArticleNotice(
  type: ArticleNoticeType,
  submission: StoredSubmission,
  contest: StoredContest | null,
): ArticleNotice | null {
  if (submission.status !== type) return null;
  if (type === "approved") return {};
  if (type === "rejected") {
    const feedback = (submission.admin_feedback ?? "").trim().slice(0, 2000);
    return feedback ? { feedback } : {};
  }
  if (!contest) return null;
  return {
    contestName: (contest.name ?? "").trim().slice(0, 200) || "Concurs RealTrust",
    prizeName: (contest.prize_description ?? "").trim().slice(0, 300) || "1 noapte de cazare gratuită",
  };
}
