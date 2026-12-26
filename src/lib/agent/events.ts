export type AgentSseEventType =
  | "node_start"
  | "node_complete"
  | "tool_call"
  | "verifier_check"
  | "hitl_interrupt"
  | "error"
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
