import { CHAT_LOAD_EVENTS, scheduleChatLoad } from "@/lib/chatLoadPolicy";
import { lazy, Suspense, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

const AIChatbot = lazy(() => import("@/components/AIChatbot"));

/**
 * Single global floating assistant (Andrei), hidden in admin.
 *
 * The chat bundle loads at browser idle time after the visitor's first
 * deliberate interaction (tap or key), never during that interaction and
 * never on scroll or pointer movement, so it cannot compete with the
 * response to a tap and inflate INP. A chat opened through
 * `open-ai-chatbot` loads immediately and opens as soon as it mounts.
 */
const GlobalChatAssistant = () => {
  const { pathname } = useLocation();
  const [ready, setReady] = useState(false);
  const [openOnMount, setOpenOnMount] = useState(false);

  useEffect(() => {
    if (ready) return;
    let cancelLoad: (() => void) | undefined;
    const activate = () => { cancelLoad ??= scheduleChatLoad(() => setReady(true)); };
    const openRequested = () => { setOpenOnMount(true); setReady(true); };
    CHAT_LOAD_EVENTS.forEach((e) => window.addEventListener(e, activate, { once: true, passive: true }));
    window.addEventListener("open-ai-chatbot", openRequested);
    return () => {
      CHAT_LOAD_EVENTS.forEach((e) => window.removeEventListener(e, activate));
      window.removeEventListener("open-ai-chatbot", openRequested);
      cancelLoad?.();
    };
  }, [ready]);

  if (/^\/admin(\/|$)/.test(pathname) || pathname === "/proprietari-timisoara" || !ready) return null;
  return (
    <Suspense fallback={null}>
      <AIChatbot initialOpen={openOnMount} />
    </Suspense>
  );
};

export default GlobalChatAssistant;
