import { useRef, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";

type Target = { id: string; label: string };

export function DeleteWhatsappConversation({ conversation, disabled, onDeleted }: {
  conversation: Target | null;
  disabled?: boolean;
  onDeleted: (id: string) => void;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const { toast } = useToast();

  const remove = async () => {
    if (!target || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("admin_delete_wa_conversation", {
        p_conversation_id: target.id, p_confirm: true,
      });
      if (error) throw error;
      if (!data || typeof data !== "object" || Array.isArray(data) || data.ok !== true) {
        throw new Error("La ștergerea conversației nu s-a primit confirmarea. Reîncercați.");
      }
      onDeleted(target.id);
      setTarget(null);
      toast({ title: "Conversație ștearsă", description: "Conversația și mesajele ei au fost eliminate din Admin." });
    } catch (error) {
      const message = error && typeof error === "object" && "message" in error
        ? String(error.message) : "Reîncercați. Conversația a rămas în listă.";
      toast({ title: "Nu am putut șterge conversația", description: message, variant: "destructive" });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return <>
    <Button variant="outline" size="sm" className="min-h-12 text-destructive border-destructive/40 w-fit max-w-full"
      disabled={!conversation || disabled || busy}
      onClick={() => conversation && setTarget({ ...conversation })} aria-label="Șterge conversația selectată">
      <Trash2 className="h-4 w-4 mr-2 shrink-0" />Șterge conversația
    </Button>
    <AlertDialog open={!!target} onOpenChange={open => { if (!open && !busy) setTarget(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Ștergeți definitiv această conversație?</AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            Conversația cu {target?.label} și toate mesajele ei vor fi eliminate din Admin.
            Mesajele programate legate de ea vor fi anulate. Acțiunea nu poate fi anulată și nu șterge mesajele de pe telefonul clientului.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} className="min-h-12">Renunță</AlertDialogCancel>
          <Button variant="destructive" disabled={busy} onClick={() => void remove()} className="min-h-12">
            {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Trash2 className="h-4 w-4 mr-2" />}
            {busy ? "Se șterge…" : "Da, șterge definitiv"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}