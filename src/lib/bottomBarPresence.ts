import { useEffect, useSyncExternalStore } from "react";

/**
 * Tracks mobile bottom contact bars (MobileCTABar, StickyPropertyCTA) that
 * already contain a WhatsApp action. While any is mounted, the floating
 * SmartWhatsApp button stays hidden so both never show at the same time.
 */
const present = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const setBottomBarPresent = (id: string, on: boolean) => {
  const had = present.has(id);
  if (on && !had) present.add(id);
  else if (!on && had) present.delete(id);
  else return;
  emit();
};

export const isAnyBottomBarPresent = () => present.size > 0;

export const useRegisterBottomBar = (id: string, active = true) => {
  useEffect(() => {
    setBottomBarPresent(id, active);
    return () => setBottomBarPresent(id, false);
  }, [id, active]);
};

export const useAnyBottomBarPresent = () =>
  useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    isAnyBottomBarPresent,
    () => false,
  );
