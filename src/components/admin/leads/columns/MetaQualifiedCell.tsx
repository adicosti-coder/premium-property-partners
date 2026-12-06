import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { LeadRow } from "../hooks/useLeads";

const STAGES = [
  { value: "contacted", label: "Sunat" },
  { value: "offer_sent", label: "Ofertă" },
  { value: "contract", label: "Contract" },
] as const;

/** Sends admin-confirmed lead quality to Meta; each stage counts once per lead. */
export const MetaQualifiedCell = ({ lead }: { lead: LeadRow }) => {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const key = ["meta-qualified", lead.id];
  const { data: sent = [] } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data } = await supabase.from("capi_delivery_log").select("event_id").like("event_id", `ql:${lead.id}:%`).eq("outcome", "sent");
      return (data ?? []).map((r) => r.event_id.split(":")[2]);
    },
    staleTime: 60_000,
  });
  const send = async (stage: string, label: string) => {
    setBusy(stage);
    const { data, error } = await supabase.functions.invoke("meta-qualified-lead", { body: { lead_id: lead.id, stage } });
    setBusy(null);
    if (error || !data?.ok) {
      toast.error(data?.reason === "no_identifier" ? "Leadul nu are telefon sau email pentru Meta." : data?.reason === "not_configured" ? "Conexiunea Meta nu este configurată." : "Meta nu a confirmat primirea.");
    } else toast.success(`Meta a primit: ${label}`);
    qc.invalidateQueries({ queryKey: key });
  };
  return (
    <div className="flex gap-1" aria-label="Trimite calitatea leadului către Meta">
      {STAGES.map((s) => {
        const done = sent.includes(s.value);
        return (
          <button key={s.value} type="button" disabled={done || busy !== null} onClick={() => send(s.value, s.label)}
            className={`min-h-9 rounded-md border px-2 text-xs ${done ? "border-success text-success" : "border-input hover:bg-muted"}`}
            title={done ? `${s.label} — trimis către Meta` : `Trimite „${s.label}” către Meta`}>
            {done ? "✓ " : ""}{s.label}
          </button>
        );
      })}
    </div>
  );
};
