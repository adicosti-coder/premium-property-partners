import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Layers, MessageSquare } from "lucide-react";

/**
 * O singură coadă de proprietari, trei vederi (Adrian, 22 dec 2026,
 * punctul 8): De contactat, De verificat și Triere anunțuri sunt vederi
 * ale aceleiași liste, cu aceleași acțiuni (confirmă proprietarul,
 * marchează agenție, marchează expirat), nu cozi separate.
 * Restructurarea completă într-o singură pagină rămâne pas separat.
 */
export type OwnerQueueView = "contact" | "verify" | "triage";

const VIEWS: Array<{ key: OwnerQueueView; label: string; icon: typeof MessageSquare; path: string }> = [
  { key: "contact", label: "De contactat", icon: MessageSquare, path: "/admin/prospect-listings" },
  { key: "verify", label: "De verificat", icon: CheckCircle2, path: "/admin?tab=flux-proprietari&step=verify" },
  { key: "triage", label: "Triere anunțuri", icon: Layers, path: "/admin?tab=triere-anunturi" },
];

export default function OwnerQueueViews({ active }: { active: OwnerQueueView }) {
  const navigate = useNavigate();
  return (
    <nav aria-label="Vederile cozii de proprietari" className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-muted-foreground">Coadă proprietari:</span>
      {VIEWS.map((v) => (
        <Button
          key={v.key}
          size="sm"
          variant={active === v.key ? "default" : "outline"}
          aria-current={active === v.key ? "page" : undefined}
          onClick={() => { if (active !== v.key) navigate(v.path); }}
          className="min-h-[36px] gap-1.5"
        >
          <v.icon className="h-3.5 w-3.5" /> {v.label}
        </Button>
      ))}
    </nav>
  );
}
