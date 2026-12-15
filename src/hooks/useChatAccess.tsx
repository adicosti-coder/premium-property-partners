/**
 * Verificarea anti-robot pentru asistentul Andrei. `gate` se randează lângă câmpul de mesaj
 * (Turnstile apare doar dacă e nevoie de interacțiune), `ensureToken()` întoarce biletul de
 * sesiune sau null dacă verificarea nu a reușit, `prepare()` pornește verificarea din timp.
 *
 * O eroare Turnstile sau un eșec trecător la schimbul tokenului (rețea, limită de rată
 * pe `chat-session`, token expirat/reutilizat) nu închide definitiv verificarea:
 * se reîncearcă limitat, cu token proaspăt la fiecare încercare. Verificarea rămâne
 * obligatorie — fără bilet semnat de server, răspunsul AI nu pornește.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { supabase } from "@/lib/supabaseClient";
import { chatVerificationRetryDelayMs, clearChatToken, readChatToken, storeChatToken } from "@/lib/chatAccess";

let siteKeyPromise: Promise<string | null> | null = null;
const loadSiteKey = () => {
  siteKeyPromise ??= supabase.functions.invoke("get-turnstile-site-key")
    .then(({ data }) => (typeof data?.siteKey === "string" ? data.siteKey : null))
    .catch(() => null)
    .then((k) => { if (!k) siteKeyPromise = null; return k; });
  return siteKeyPromise;
};

const WAIT_MS = 30_000;

export function useChatAccess(language: "ro" | "en" | string = "ro") {
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const waiters = useRef<((t: string | null) => void)[]>([]);
  const widget = useRef<TurnstileInstance | null>(null);
  const mounted = useRef(true);
  const activeRef = useRef(false);
  const attempts = useRef(0);
  const exchanging = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    mounted.current = false;
    if (retryTimer.current) clearTimeout(retryTimer.current);
  }, []);

  const settle = useCallback((token: string | null) => {
    const list = waiters.current;
    waiters.current = [];
    attempts.current = 0;
    activeRef.current = false;
    if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
    list.forEach((resolve) => resolve(token));
    if (mounted.current) setActive(false);
  }, []);

  const scheduleRetryRef = useRef<(reason: string) => void>(() => {});
  const loadKey = useCallback(() => {
    void loadSiteKey().then((k) => {
      if (!mounted.current || !activeRef.current) return;
      if (k) setSiteKey(k);
      else scheduleRetryRef.current("site_key");
    });
  }, []);

  const scheduleRetry = useCallback((reason: string) => {
    attempts.current += 1;
    const delay = chatVerificationRetryDelayMs(attempts.current);
    console.warn("[Andrei] verificarea de securitate a eșuat", { reason, attempt: attempts.current });
    if (delay === null || !mounted.current) { settle(null); return; }
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      if (!mounted.current || !activeRef.current) return;
      if (widget.current) widget.current.reset();
      else loadKey();
    }, delay);
  }, [loadKey, settle]);
  scheduleRetryRef.current = scheduleRetry;

  const start = useCallback(() => {
    if (readChatToken() || activeRef.current) return;
    activeRef.current = true;
    attempts.current = 0;
    setActive(true);
    loadKey();
  }, [loadKey]);

  const ensureToken = useCallback((): Promise<string | null> => {
    const cached = readChatToken();
    if (cached) return Promise.resolve(cached);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        waiters.current = waiters.current.filter((w) => w !== done);
        resolve(null);
      }, WAIT_MS);
      const done = (t: string | null) => { clearTimeout(timer); resolve(t); };
      waiters.current.push(done);
      start();
    });
  }, [start]);

  /** După un răspuns 401: biletul a expirat, se cere unul nou la următorul mesaj. */
  const invalidate = useCallback(() => {
    clearChatToken();
    attempts.current = 0;
    widget.current?.reset();
  }, []);

  const onSuccess = useCallback(async (turnstileToken: string) => {
    if (exchanging.current) return;
    exchanging.current = true;
    try {
      const { data, error } = await supabase.functions.invoke("chat-session", { body: { turnstileToken } });
      const token = !error && typeof data?.token === "string" ? data.token : null;
      if (token) {
        storeChatToken(token, Number(data.expires_at) || Date.now() + 3600_000);
        settle(token);
      } else {
        scheduleRetry(typeof data?.error === "string" ? data.error : "chat_session");
      }
    } catch {
      scheduleRetry("chat_session_network");
    } finally {
      exchanging.current = false;
    }
  }, [scheduleRetry, settle]);

  const gate = active && siteKey ? (
    <div className="flex justify-center py-1" aria-live="polite">
      <Turnstile
        ref={widget}
        siteKey={siteKey}
        onSuccess={onSuccess}
        onError={() => scheduleRetry("turnstile_error")}
        onTimeout={() => scheduleRetry("turnstile_timeout")}
        onExpire={() => widget.current?.reset()}
        options={{ appearance: "interaction-only", size: "flexible", language: language === "en" ? "en" : "ro", action: "chat" }}
      />
    </div>
  ) : null;

  return { gate, ensureToken, prepare: start, invalidate };
}

type ChatAccess = Pick<ReturnType<typeof useChatAccess>, "ensureToken" | "invalidate">;

/** POST către asistent cu biletul de sesiune; la sesiune expirată cere un bilet nou și reîncearcă o dată. */
export async function postChatStream(access: ChatAccess, url: string, apiKey: string | null | undefined, body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const chatToken = await access.ensureToken();
    if (!chatToken) throw new Error("verification");
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey ?? ""}`, apikey: apiKey ?? "" },
      body: JSON.stringify({ ...body, chatToken }),
      signal,
    });
    if (res.status !== 401) return res;
    access.invalidate();
  }
  throw new Error("verification");
}
