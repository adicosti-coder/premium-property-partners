import { useEffect, useState } from "react";
import { Turnstile } from "@marsidev/react-turnstile";
import { supabase } from "@/lib/supabaseClient";

export default function OwnerAdsSecurity({ onToken, english }: { onToken: (token: string | null) => void; english: boolean }) {
  const [key, setKey] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.functions.invoke("get-turnstile-site-key").then(({ data, error }) => {
      if (!active) return;
      if (error || !data?.siteKey) setFailed(true);
      else setKey(data.siteKey);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  if (failed) return <p role="alert" className="text-xs text-destructive">{english ? "Security verification is unavailable. Please reload the page." : "Verificarea de securitate nu este disponibilă. Reîncarcă pagina."}</p>;
  return key ? <Turnstile siteKey={key} onSuccess={onToken} onError={() => { onToken(null); setFailed(true); }} onExpire={() => onToken(null)} options={{ size: "flexible", appearance: "interaction-only", theme: "light" }} /> : <p className="text-xs text-muted-foreground">{english ? "Loading security verification…" : "Se încarcă verificarea de securitate…"}</p>;
}