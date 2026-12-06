import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, FlaskConical } from "lucide-react";

const EVENTS = [
  { value: "OwnerAds_ZoneSelected", label: "A ales zona", kind: "site" },
  { value: "OwnerAds_FormOpened", label: "A deschis formularul", kind: "site" },
  { value: "contacted", label: "Sunat", kind: "crm" },
  { value: "offer_sent", label: "Ofertă", kind: "crm" },
  { value: "contract", label: "Contract", kind: "crm" },
] as const;

const REASON: Record<string, string> = {
  test_event_code_required: "Introdu codul de test din Meta Events Manager → Test Events.",
  not_configured: "Conexiunea Meta nu este configurată.",
};

/** Sends one event to Meta's Test Events only (Test Event Code required) and shows Meta's reply. */
export const MetaTestEventPanel = () => {
  const [code, setCode] = useState("");
  const [event, setEvent] = useState<(typeof EVENTS)[number]["value"]>("OwnerAds_ZoneSelected");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async () => {
    setBusy(true); setResult(null);
    const item = EVENTS.find((e) => e.value === event)!;
    const call = item.kind === "site"
      ? supabase.functions.invoke("meta-conversions", { body: { event_name: item.value, is_custom: true, event_id: `test-${crypto.randomUUID()}`, event_source_url: "https://realtrust.ro/proprietari-timisoara", source: "admin_test", dry_run: true, test_event_code: code.trim() || undefined } })
      : supabase.functions.invoke("meta-qualified-lead", { body: { stage: item.value, dry_run: true, test_event_code: code.trim() || undefined } });
    const { data, error } = await call;
    setBusy(false);
    if (error) { setResult({ ok: false, text: "Cererea de test nu a putut fi trimisă." }); return; }
    if (data?.reason) { setResult({ ok: false, text: REASON[data.reason] ?? data.reason }); return; }
    const received = data?.meta?.events_received;
    setResult({ ok: Boolean(data?.ok), text: data?.ok ? `Meta a acceptat evenimentul de test „${item.label}” (events_received: ${received ?? "?"}). Nu este numărat ca o conversie reală.` : `Meta a respins testul (HTTP ${data?.status ?? "?"}): ${typeof data?.details === "string" ? data.details.slice(0, 300) : JSON.stringify(data?.meta ?? {}).slice(0, 300)}` });
  };

  return (
    <div className="space-y-3 rounded-md border p-4">
      <p className="flex items-center gap-2 text-sm font-medium"><FlaskConical className="h-4 w-4" aria-hidden="true" />Mod test evenimente Meta</p>
      <p className="text-xs text-muted-foreground">Evenimentul apare doar în Meta Events Manager → Test Events și nu se numără drept conversie. Testele Sunat/Ofertă/Contract folosesc o persoană fictivă, nu o cerere reală.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="meta-test-code">Cod de test (Test Event Code)</Label><Input id="meta-test-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="TEST12345" className="min-h-12" /></div>
        <div className="space-y-1"><Label htmlFor="meta-test-event">Eveniment</Label>
          <select id="meta-test-event" value={event} onChange={(e) => setEvent(e.target.value as typeof event)} className="min-h-12 w-full rounded-md border border-input bg-background px-3 text-sm">
            {EVENTS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
          </select></div>
      </div>
      <Button onClick={run} disabled={busy || !code.trim()} className="min-h-12">{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Trimite eveniment de test</Button>
      {result && <p role="status" className={`text-sm ${result.ok ? "text-success" : "text-destructive"}`}>{result.text}</p>}
    </div>
  );
};
