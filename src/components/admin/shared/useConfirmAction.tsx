import { useCallback, useState, type ReactNode } from "react";
import { ConfirmActionDialog } from "./ConfirmActionDialog";

export interface ConfirmActionRequest {
  title: string;
  /** Consecința concretă, în română: ce devine public / ce se trimite / ce se șterge. */
  description: ReactNode;
  /** Butonul de confirmare, numit după acțiune (nu „OK” / „Confirmă” generic). */
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
}

/**
 * Confirmare Admin pe dialogul partajat, fără dialogul nativ al browserului:
 * `ask({...})` deschide dialogul cu consecința scrisă, iar acțiunea
 * rulează doar la confirmare. Randă `{confirm.dialog}` o dată în pagină.
 */
export function useConfirmAction() {
  const [pending, setPending] = useState<ConfirmActionRequest | null>(null);

  const ask = useCallback((request: ConfirmActionRequest) => {
    setPending(request);
  }, []);

  const dialog = pending ? (
    <ConfirmActionDialog
      open
      onOpenChange={(open) => { if (!open) setPending(null); }}
      title={pending.title}
      description={pending.description}
      confirmLabel={pending.confirmLabel}
      cancelLabel={pending.cancelLabel}
      destructive={pending.destructive}
      onConfirm={() => {
        const action = pending.onConfirm;
        setPending(null);
        action();
      }}
    />
  ) : null;

  return { ask, dialog };
}

export default useConfirmAction;
