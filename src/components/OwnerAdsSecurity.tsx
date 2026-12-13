import { useEffect, useState } from "react";
import { Turnstile } from "@marsidev/react-turnstile";
import { supabase } from "@/lib/supabaseClient";

export default function OwnerAdsSecurity({ onToken, onState, english }: { onToken: (token: string | null) => void; onState?: (state: "ready" | "failed" | "expired") => void; english: boolean }) {
  const [key, setKey] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.functions.invoke("get-turnstile-site-key").then(({ data, error }) => {
      if (!active) return;
      if (error || !data?.siteKey) { setFailed(true); onState?.("failed"); }
      else setKey(data.siteKey);
    }).catch(() => { if (active) { setFailed(true); onState?.("failed"); } });
    return () => { active = false; };
  }, []);
  if (failed) return <p role="alert" className="text-xs text-destructive">{english ? "Security verification is unavailable. Please reload the page." : "Verificarea de securitate nu este disponibilă. Reîncarcă pagina."}</p>;
  return key ? <Turnstile siteKey={key} onSuccess={token => { onToken(token); onState?.("ready"); }} onError={() => { onToken(null); setFailed(true); onState?.("failed"); }} onExpire={() => { onToken(null); onState?.("expired"); }} options={{ size: "flexible", appearance: "interaction-only", theme: "light" }} /> : <p className="text-xs text-muted-foreground">{english ? "Loading security verification…" : "Se încarcă verificarea de securitate…"}</p>;
}