import { useCallback, useEffect, useState } from "react";
import { canonicalAdminTabValue, normalizeAdminTabList } from "@/components/admin/adminNavConfig";

const KEY = "admin:pinned-tabs:v1";
/** Favorite implicite: doar intrări vizibile canonice din meniu. */
const DEFAULT_PINNED = ["astazi", "hub-leads", "flux-proprietari"];

export function useAdminPinned() {
  const [pinned, setPinned] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? normalizeAdminTabList(JSON.parse(raw) as string[]) : DEFAULT_PINNED;
    } catch {
      return DEFAULT_PINNED;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(pinned));
    } catch {
      /* ignore */
    }
  }, [pinned]);

  const toggle = useCallback((value: string) => {
    const canonical = canonicalAdminTabValue(value);
    if (!canonical) return;
    setPinned((curr) =>
      curr.includes(canonical) ? curr.filter((v) => v !== canonical) : [...curr, canonical]
    );
  }, []);

  return { pinned, toggle };
}
