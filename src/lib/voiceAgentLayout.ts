/**
 * Ordinea paginii /admin/voice-agent (decizia Adrian, 17 decembrie 2026):
 * vocea vine după răspunsul proprietarului pe WhatsApp, nu ca prim contact.
 * Training Lab (cu lecțiile de aprobat) stă sus; căile de sunare la rece
 * sunt arhivate reversibil după un comutator; instrumentele de colectare
 * trăiesc la colectare, nu pe pagina de voce. Nimic nu e șters.
 */

export const COLD_CALLING_TOOLS = ["autopilot", "auto-dial", "batch-calling"] as const;

export const COLD_CALLING_STORAGE_KEY = "va_show_cold_calling_archived";

/** Implicit arhivate: comutatorul le aduce înapoi, setările rămân păstrate. */
export function coldCallingVisible(stored: string | null): boolean {
  return stored === "true";
}

/** Secțiunile paginii, în ordinea de afișare. */
export function voiceAgentSections(showColdCalling: boolean): string[] {
  return [
    "training-lab",
    "kpi-apeluri",
    "diagnostic",
    "callback-uri",
    "filtre-calitate",
    "operational-avansat",
    ...(showColdCalling ? ["sunare-la-rece-arhivata"] : []),
  ];
}

/** Instrumentele de colectare mutate de pe pagina de voce, cu destinația lor. */
export const COLLECTION_TOOL_LINKS = [
  { id: "prospect-triage", label: "Triere proprietari", href: "/admin/flux-proprietari" },
  { id: "keyword-radar", label: "Keyword Radar", href: "/admin/listing-import" },
  { id: "rejection-log", label: "Aggregator Rejection Log", href: "/scraper-leads" },
] as const;

/** Antrenamentul contopit într-o singură secțiune, sub Training Lab. */
export const TRAINING_TOOLS = ["training-lab", "simulator-apel", "sim-success-rate", "test-limba-romana"] as const;

/** O singură vedere a apelurilor: KPI sus, istoric în operațional. */
export const CALL_VIEWS = ["kpi-apeluri", "istoric-apeluri", "dashboard-apeluri-unificat"] as const;
