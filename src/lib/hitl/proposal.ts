import { createHash } from "node:crypto";
import { canonicalJson } from "@/lib/audit/hash-chain";

export function digest(value: unknown) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export function reviewFields(row: Record<string, unknown>) {
  const { id, batch_id, thread_id, gate_type, proposed_payload, proposal_version } = row;
  return {
    proposal_version: Number(proposal_version),
    proposal_hash: digest({ id, batch_id, thread_id, gate_type, proposed_payload, proposal_version }),
  };
}
