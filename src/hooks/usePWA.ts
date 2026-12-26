import { useState, useEffect, useCallback } from "react";
import { isBrowser } from "@/utils/browserStorage";
import {
  isPreviewServiceWorkerDisabledHost,
  resetPreviewServiceWorkers,
} from "@/utils/serviceWorkerEnvironment";
import {
  buildReloadUrl,
  extractMainAsset,
  shouldReloadForBuild,
  stripBuildReloadParam,
} from "@/lib/buildUpdate";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface PWAStatus {
  isInstalled: boolean;
  isInstallable: boolean;
  isOnline: boolean;
  isStandalone: boolean;
}

export function usePWA() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [status, setStatus] = useState<PWAStatus>(() => {
    const browser = isBrowser();
    return {
      isInstalled: false,
      isInstallable: false,
      isOnline: browser && typeof navigator !== "undefined" ? navigator.onLine : true,
      isStandalone:
        browser && typeof window !== "undefined"
          ? window.matchMedia("(display-mode: standalone)").matches
          : false,
    };
  });

  useEffect(() => {
    if (!isBrowser()) return;

    // Check if already installed
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches ||
                         (window.navigator as any).standalone === true;
    
    setStatus(prev => ({ ...prev, isStandalone, isInstalled: isStandalone }));

    // Listen for install prompt
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setStatus(prev => ({ ...prev, isInstallable: true }));
    };

    // Listen for app installed
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setStatus(prev => ({ 
        ...prev, 
        isInstalled: true, 
        isInstallable: false 
      }));
    };

    // Listen for online/offline
    const handleOnline = () => setStatus(prev => ({ ...prev, isOnline: true }));
    const handleOffline = () => setStatus(prev => ({ ...prev, isOnline: false }));

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return false;

    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      
      setDeferredPrompt(null);
      setStatus(prev => ({ ...prev, isInstallable: false }));
      
      return outcome === "accepted";
    } catch {
      return false;
    }
  }, [deferredPrompt]);

  return {
    ...status,
    promptInstall,
    canPrompt: !!deferredPrompt,
  };
}

/**
 * Admin tabs stay open across publishes: the service worker file only
 * changes when its version is bumped by hand, so registration.update()
 * finds the same worker, no controllerchange fires, and the SPA keeps
 * running the previous bundle indefinitely (25.12.2026: the version
 * marker from PR #194/#195 never appeared on the phone although it was
 * published). Compare the served document's main asset with the one
 * this tab runs; reload once per new build. Admin only, so a guest
 * mid-booking is never reloaded.
 */
function watchForNewBuildInAdmin() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  // A build reload lands with a cache-busting parameter; remove it
  // from the address bar so Admin links stay clean.
  const cleaned = stripBuildReloadParam(window.location.href);
  if (cleaned) window.history.replaceState(null, "", cleaned);
  // Do not gate on the pathname at registration time: registerServiceWorker
  // runs once at first load, so a tab opened on the homepage and navigated
  // into /admin inside the SPA never got the watcher at all. Gate inside
  // each check instead — reloads still happen in Admin only.
  let checking = false;
  const check = async () => {
    if (checking || document.visibilityState !== "visible") return;
    if (!window.location.pathname.startsWith("/admin")) return;
    const current = document
      .querySelector<HTMLScriptElement>('script[src*="/assets/"]')
      ?.getAttribute("src");
    if (!current) return;
    checking = true;
    try {
      const response = await fetch(`/index.html?build-check=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) return;
      const served = extractMainAsset(await response.text());
      const key = "admin-build-reloaded-for";
      // Storage can throw (blocked cookies/private mode): a throwing
      // guard must not silently cancel every reload check forever.
      let already: string | null = null;
      try {
        already = window.sessionStorage.getItem(key);
      } catch {
        already = null;
      }
      if (served && shouldReloadForBuild(current, served, already)) {
        try {
          window.sessionStorage.setItem(key, `${served}@${Date.now()}`);
        } catch {
          // Reload anyway; the cache-busting URL lands on the new
          // document, so no loop guard is needed after success.
        }
        // Plain reload() can be answered with the same cached
        // document (26.12.2026: old Admin table on the phone at
        // 11:44 although the domain served the new build). Go
        // through a cache-busting URL instead.
        window.location.replace(buildReloadUrl(window.location.href, served));
      }
    } catch {
      // Offline or transient: the next check retries.
    } finally {
      checking = false;
    }
  };
  void check();
  window.setInterval(check, 20_000);
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", check);
}

// Register service worker. Idempotent: Admin starts it at load and
// the deferred interaction loader may call it again after SPA
// navigation — a second watcher/listener pair must not stack.
let serviceWorkerRegistrationStarted = false;
export async function registerServiceWorker() {
  if (!isBrowser() || typeof navigator === "undefined") return null;
  if (serviceWorkerRegistrationStarted) return null;
  serviceWorkerRegistrationStarted = true;

  watchForNewBuildInAdmin();

  if ("serviceWorker" in navigator) {
    if (isPreviewServiceWorkerDisabledHost()) {
      try {
        await resetPreviewServiceWorkers();
      } catch {
        // ignore preview cleanup errors
      }
      return null;
    }

    // Auto-reload when a new SW takes control. The listener must be
    // attached BEFORE register()/update(): a worker that installs and
    // activates during update() fires controllerchange immediately, and
    // a listener attached afterwards misses it forever — the tab then
    // keeps running the previous bundle with no further trigger
    // (25.12.2026: phone still on the pre-watcher bundle, layout from
    // PR #197 invisible although PR #198 was published).
    let hasRefreshed = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hasRefreshed) return;
      hasRefreshed = true;
      if (typeof window !== "undefined") window.location.reload();
    });

    try {
      const registration = await navigator.serviceWorker.register("/pwa-sw.js", {
        scope: "/",
        // Never let the HTTP cache answer an update check with the previous
        // worker script: the custom domain lagged one deployment behind on
        // 25.12.2026, and a cached script would hide even a served update.
        updateViaCache: "none",
      });

      // Check for updates — attached before update() for the same race.
      registration.addEventListener("updatefound", () => {
        const newWorker = registration.installing;
        if (newWorker) {
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              // New content available -> activate immediately
              newWorker.postMessage({ type: "SKIP_WAITING" });
            }
          });
        }
      });

      // Ensure we pick up updates ASAP (especially important on custom domains + aggressive caching)
      try {
        await registration.update();
      } catch {
        // ignore update errors
      }

      // Re-check for updates when the tab becomes active, and — in
      // Admin only, where tabs stay open across publishes — also on
      // visibility return and periodically. Focus alone never fires
      // while Adrian is looking at the tab, so a publish during that
      // window was invisible until the next app switch.
      if (typeof window !== "undefined") {
        const checkForUpdate = () => {
          registration.update().catch(() => null);
        };
        window.addEventListener("focus", checkForUpdate);
        // Same registration-time trap as the build watcher: check the
        // pathname when the timer fires, not when the tab first loaded,
        // so SPA navigation into /admin is covered too.
        document.addEventListener("visibilitychange", () => {
          if (
            document.visibilityState === "visible" &&
            window.location.pathname.startsWith("/admin")
          ) {
            checkForUpdate();
          }
        });
        window.setInterval(() => {
          if (window.location.pathname.startsWith("/admin")) checkForUpdate();
        }, 20_000);
      }
      
      return registration;
    } catch (error) {
      console.error("[PWA] Service worker registration failed:", error);
      return null;
    }
  }
  return null;
}
