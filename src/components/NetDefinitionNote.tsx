import { netDefinitionText } from "@/lib/managementPolicy";
import { cn } from "@/lib/utils";

/**
 * Definiția unică a lui „net" (Adrian, 18 decembrie 2026), afișată lângă
 * rezultatul fiecărui calculator, în română și engleză aliniat.
 */
export default function NetDefinitionNote({
  language = "ro",
  className,
}: {
  language?: "ro" | "en";
  className?: string;
}) {
  return (
    <p
      data-testid="net-definition-note"
      className={cn("text-xs leading-relaxed text-muted-foreground", className)}
    >
      {netDefinitionText[language]}
    </p>
  );
}
