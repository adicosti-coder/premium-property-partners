import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";
import { phoneCore } from "@/lib/adminTodayRoutes";
import { Loader2, MessageCircle } from "lucide-react";

type Msg = { id: string; direction: string; content: string | null; template_name: string | null; created_at: string };

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("ro-RO", { timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Istoricul WhatsApp al unei cereri, căutat după numărul de telefon (doar citire). */
export function LeadWhatsappHistory({ phone }: { phone: string | null | undefined }) {
  const core = phoneCore(phone);
  const { data, isLoading, error } = useQuery({
    queryKey: ["lead-wa-history", core],
    enabled: core.length >= 6,
    queryFn: async () => {
      const { data: convs, error: e1 } = await supabase
        .from("wa_conversations")
        .select("id, phone_normalized")
        .ilike("phone_normalized", `%${core}`);
      if (e1) throw e1;
      const ids = (convs ?? []).filter((c) => phoneCore(c.phone_normalized) === core).map((c) => c.id);
      if (!ids.length) return [] as Msg[];
      const { data: msgs, error: e2 } = await supabase
        .from("wa_messages")
        .select("id, direction, content, template_name, created_at")
        .in("conversation_id", ids)
        .order("created_at", { ascending: true })
        .limit(300);
      if (e2) throw e2;
      return (msgs ?? []) as Msg[];
    },
  });

  return (
    <div className="p-4 rounded-xl border space-y-3">
      <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
        <MessageCircle className="w-4 h-4" /> Istoric WhatsApp
      </h4>
      {core.length < 6 ? (
        <p className="text-sm text-muted-foreground">Cererea nu are un număr de telefon.</p>
      ) : isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : error ? (
        <p className="text-sm text-destructive">Istoricul nu a putut fi încărcat.</p>
      ) : !data?.length ? (
        <p className="text-sm text-muted-foreground">Nu există discuții WhatsApp cu acest număr.</p>
      ) : (
        <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
          {data.map((m) => {
            const out = m.direction !== "inbound";
            return (
              <div key={m.id} className={`flex ${out ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${out ? "bg-primary/10" : "bg-muted"}`}>
                  <p className="whitespace-pre-wrap break-words">{m.content || (m.template_name ? `Șablon: ${m.template_name}` : "—")}</p>
                  <p className="text-[11px] text-muted-foreground mt-1">{out ? "Noi" : "Client"} · {fmt(m.created_at)}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
