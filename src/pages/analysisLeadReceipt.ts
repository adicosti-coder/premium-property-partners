// Only a capability issued for this new lead may open its private timeline.
// Unbound duplicate receipts go to the existing generic confirmation page.
export function analysisLeadReceiptPath(receipt: string): string {
  return /^[a-f0-9]{32,64}$/i.test(receipt)
    ? `/status-lead/${receipt}`
    : "/multumim";
}