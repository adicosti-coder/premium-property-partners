import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { dismissProspect, restoreProspect } from "@/lib/prospectDecision";
import { cn } from "@/lib/utils";

interface Props {
  id: string;
  title?: string | null;
  reason?: "expired" | "manual";
  contextLabel?: string;
  variant?: "icon" | "button";
  size?: "sm" | "default" | "icon";
  className?: string;
  label?: string;
  disabled?: boolean;
  undoDelayMs?: number;
  /** Optimistic hide. */
  onDismissed?: () => void;
  /** Restore UI if commit failed or undo clicked. */
  onUndo?: () => void;
  /** React-Query keys to invalidate after destructive commit. */
  invalidateKeys?: Array<readonly unknown[] | string>;
}

/**
 * "Renunță (expirat)" — calea unică de decizie: RPC-ul auditat din Triere
 * `admin_dismiss_prospect` (inactiv + expired, trimiterile programate anulate,
 * starea anterioară păstrată pentru undo exact prin `admin_restore_prospect`).
 * Păstrează fereastra de 5 secunde cu Undo înainte de commit.
 */
export function DismissExpiredButton({
  id,
  title,
  reason = "expired",
  contextLabel,
  variant = "button",
  size = "sm",
  className,
  label,
  disabled,
  undoDelayMs = 5000,
  onDismissed,
  onUndo,
  invalidateKeys,
}: Props) {
  const [pending, setPending] = useState(false);
  const queryClient = useQueryClient();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelledRef = useRef(false);

  const commit = async () => {
    if (cancelledRef.current) return;
    setPending(true);
    try {
      const r = await dismissProspect(id, reason);
      const cancelled = Number(r.cancelled_wa ?? 0) + Number(r.cancelled_owner_outreach ?? 0)
        + Number(r.cancelled_calls ?? 0);
      const invalidate = () => invalidateKeys?.forEach((key) => {
        queryClient.invalidateQueries({ queryKey: Array.isArray(key) ? [...key] : [key] });
      });
      toast.success(`🗑️ Renunțat (${reason === "expired" ? "expirat" : "manual"}).`, {
        description: (cancelled
          ? `Am anulat ${cancelled} ${cancelled === 1 ? "trimitere programată" : "trimiteri programate"}.`
          : "Nu avea trimiteri programate.") + (contextLabel ? ` (${contextLabel})` : ""),
        duration: 8000,
        action: {
          label: "Anulează",
          onClick: () => {
            void (async () => {
              try {
                await restoreProspect(id);
                toast.success("Anunț readus în listă");
                onUndo?.();
                invalidate();
              } catch (err: any) {
                toast.error(err?.message || "Anunțul nu a putut fi readus");
              }
            })();
          },
        },
      });
      invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Eroare la renunțare.");
      onUndo?.();
    } finally {
      setPending(false);
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (pending || timerRef.current) return;

    cancelledRef.current = false;
    onDismissed?.();

    const toastId = toast(`🗑️ Renunț la „${(title || "anunț").slice(0, 60)}”`, {
      description: `Marcat ${reason === "expired" ? "expirat" : "manual"} în 5 secunde. Apasă Undo pentru a anula.`,
      duration: undoDelayMs,
      action: {
        label: "Undo",
        onClick: () => {
          cancelledRef.current = true;
          if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
          }
          toast.dismiss(toastId);
          toast.success("Anulat. Anunțul rămâne în listă.");
          onUndo?.();
        },
      },
    });

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void commit();
    }, undoDelayMs);
  };

  if (variant === "icon") {
    return (
      <Button
        type="button"
        size="icon"
        variant="ghost"
        disabled={disabled || pending}
        onClick={handleClick}
        className={cn(
          "h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive",
          className,
        )}
        title="Renunță (expirat)"
        aria-label="Renunță (expirat)"
      >
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
      </Button>
    );
  }

  return (
    <Button
      type="button"
      size={size}
      variant="ghost"
      disabled={disabled || pending}
      onClick={handleClick}
      className={cn(
        "gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive",
        className,
      )}
      title="Renunță la anunț (expirat / nu mai e valabil) · 5s Undo"
    >
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
      <span>{label ?? "Renunță (expirat)"}</span>
    </Button>
  );
}

export default DismissExpiredButton;
