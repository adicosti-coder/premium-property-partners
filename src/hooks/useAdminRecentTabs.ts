import { useCallback, useEffect, useState } from "react";
import { canonicalAdminTabValue, normalizeAdminTabList } from "@/components/admin/adminNavConfig";

const KEY = "admin:recent-tabs:v1";
const MAX = 5;

export function useAdminRecentTabs(activeTab: string) {
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? normalizeAdminTabList(JSON.parse(raw) as string[], ["astazi"]).slice(0, MAX) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const canonical = canonicalAdminTabValue(activeTab);
    if (!canonical || canonical === "astazi") return;
    setRecent((curr) => {
      const next = [canonical, ...curr.filter((v) => v !== canonical)].slice(0, MAX);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, [activeTab]);

  const clear = useCallback(() => {
    setRecent([]);
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }, []);

  return { recent, clear };
}
