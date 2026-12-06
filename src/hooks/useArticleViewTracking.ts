import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabaseClient";

export const useArticleViewTracking = (articleId: string | undefined) => {
  const trackedArticle = useRef<string | null>(null);

  useEffect(() => {
    if (!articleId || trackedArticle.current === articleId) return;
    const marker = `article-view-recorded:${articleId}`;
    try { if (sessionStorage.getItem(marker)) return; } catch { /* server still deduplicates */ }

    const trackView = async () => {
      try {
        const { error } = await supabase.functions.invoke("record-article-view", { body: { article_id: articleId } });
        if (!error) {
          trackedArticle.current = articleId;
          try { sessionStorage.setItem(marker, "1"); } catch { /* optional tab marker */ }
        }
      } catch (err) {
        // Optional counting must never interrupt reading or reveal visitor data.
      }
    };

    // Small delay to ensure the article has actually been viewed
    const timeout = setTimeout(trackView, 2000);
    
    return () => clearTimeout(timeout);
  }, [articleId]);
};
