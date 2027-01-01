export type AgentSseEventType =
  | "node_start"
  | "node_complete"
  | "tool_call"
  | "verifier_check"
  | "hitl_interrupt"
  | "error"
  | "waiting"
  | "done";

export interface AgentSseEvent {
  type: AgentSseEventType;
  node?: string;
  title?: string;
  message: string;
  timestamp: string;
  badges?: Array<{
    label: string;
    tone: "lime" | "neutral" | "danger" | "emerald" | "amber" | "sky" | "red" | "zinc";
  }>;
  payload?: Record<string, unknown>;
}

// The state endpoint serves reviewed content. Progress only needs scalar metadata.
const progressKeys = new Set([
  "status", "batch_id", "gate", "approval_id", "lock_busy", "total_orders", "finding_count",
  "schema_cache_hit", "schema_source", "eroded_sku_count", "draft_source", "draft_failed",
  "passed", "verifier_fallback", "retry_count", "error_count", "diff_idr",
]);

export function progressFrame(runId: string, event: AgentSseEvent) {
  const payload = Object.fromEntries(Object.entries(event.payload ?? {}).filter(([key, value]) =>
    progressKeys.has(key) && ["number", "string", "boolean"].includes(typeof value)
  ));
  const status = event.type === "error" ? "FAILED"
    : event.type === "waiting" ? "WAITING_LOCK"
    : event.type === "hitl_interrupt" ? "WAITING_HITL"
    : payload.status === "COMPLETED" || payload.status === "WAITING_HITL" ? payload.status
    : event.type === "verifier_check" && payload.passed === false ? "RETRYING"
    : "PROCESSING";
  return {
    ...event, payload, run_id: runId, stage: event.node ?? "audit", status,
  };
}
