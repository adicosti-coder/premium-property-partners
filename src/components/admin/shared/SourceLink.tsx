import type { MouseEvent } from "react";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";

function domainOf(url?: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Sursa anunțului ca link clicabil către anunțul original (tab nou).
 * Eticheta spune explicit „Vezi anunțul original”, nu doar domeniul:
 * badge-ul mic cu numele portalului nu era recunoscut ca link de anunț
 * (Adrian, 2026-12-19: „Nu am link de anunț”, deși URL-ul era salvat).
 */
export function SourceLink({ url, platform, compact, onClick }: { url?: string | null; platform?: string | null; compact?: boolean; onClick?: (e: MouseEvent<HTMLAnchorElement>) => void }) {
  const domain = domainOf(url);
  const label = domain || platform || "sursă necunoscută";
  if (!domain || !url) {
    return (
      <Badge variant="outline" className="text-[10px] shrink-0 text-muted-foreground" title="Anunțul nu are link original salvat">
        {platform || "—"} · Fără link
      </Badge>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title="Deschide anunțul original"
      aria-label={`Deschide anunțul original pe ${label}`}
      onClick={onClick}
      className={compact
        ? "inline-flex min-h-7 items-center gap-1 whitespace-nowrap rounded-md border border-primary/50 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary shrink-0"
        : "inline-flex min-h-8 items-center gap-1.5 rounded-md border border-primary/50 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary shrink-0"}
    >
      {compact ? "Vezi anunțul original" : <>Vezi anunțul original · {label}</>}
      <ExternalLink className="h-3.5 w-3.5" />
    </a>
  );
}
