// Discovery is proposal-only for new keywords; preserve manual activation and scan circuit breakers.
export function preserveDiscoveryState(metadata: Record<string, unknown>, existing?: { is_active: boolean; metadata: Record<string, unknown> }) {
  return { is_active: existing?.is_active ?? false, metadata: { ...metadata, ...(existing?.metadata ?? {}), ...(existing ? {} : { activation_pending_review: true }) } };
}
