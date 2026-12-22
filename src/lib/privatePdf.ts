import { supabase } from "@/lib/supabaseClient";

/**
 * Opens a private PDF (signed contract, lead report) in a new tab.
 * The file is downloaded inside the administrator's own signed-in request,
 * so no link that could be forwarded or reused is ever created.
 */
export async function openPrivatePdf(
  functionName: string,
  body: Record<string, unknown>,
  fallbackMessage = "Documentul nu este disponibil.",
): Promise<void> {
  const { data, error } = await supabase.functions.invoke(functionName, { body });
  if (error) {
    let message = fallbackMessage;
    try {
      const details = await (error as { context?: Response }).context?.json();
      if (details?.code === "admin_mfa_required") message = "Confirmă din nou codul de administrator și încearcă iar.";
      else if (typeof details?.error === "string" && /[ăâîșț ]/i.test(details.error)) message = details.error;
    } catch { /* keep fallback */ }
    throw new Error(message);
  }
  if (!(data instanceof Blob) || data.size === 0) throw new Error(fallbackMessage);
  const url = URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
  const opened = window.open(url, "_blank");
  if (!opened) {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
}
