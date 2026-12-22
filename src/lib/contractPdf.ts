import { openPrivatePdf } from "@/lib/privatePdf";

/**
 * Opens a signed-contract PDF (private bucket) in a new tab.
 * Generates the PDF on the fly if it is missing.
 */
export async function openContractPdf(contractId: string, regenerate = false): Promise<void> {
  await openPrivatePdf("contract-pdf-url", { contract_id: contractId, regenerate }, "PDF indisponibil.");
}
