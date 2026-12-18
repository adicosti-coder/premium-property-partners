import { yieldCapNote, type YieldCapNoteVariant, type YieldLanguage } from "@/lib/yieldDisplay";
import { cn } from "@/lib/utils";

/**
 * Explanatory note for the 9.4% yield cap (Adrian's wording, 18 Dec 2026).
 * Standard variant under the calculators and on /investitii; short variant
 * on cards next to the capped ROI figure.
 */
export default function YieldCapNote({
  variant = "standard",
  language = "ro",
  className,
}: {
  variant?: YieldCapNoteVariant;
  language?: YieldLanguage;
  className?: string;
}) {
  return (
    <p
      data-testid={`yield-cap-note-${variant}`}
      className={cn(
        variant === "standard"
          ? "text-xs leading-relaxed text-muted-foreground"
          : "text-[11px] leading-snug text-muted-foreground",
        className,
      )}
    >
      {yieldCapNote(variant, language)}
    </p>
  );
}
