export function recordProviderResult<T extends { source: string }>(
  provider: "biteship" | "gemini_vision" | "gemini_draft",
  result: T,
  live: boolean
) {
  const provenance = {
    provider,
    source: result.source,
    correlation_id: globalThis.crypto.randomUUID(),
    observed_at: new Date().toISOString(),
    outcome: live ? "live" : "fallback",
  };
  // Only bounded internal labels go to the server log, never inputs or raw errors.
  console.info("[provider]", provenance);
  return { ...result, provenance };
}
