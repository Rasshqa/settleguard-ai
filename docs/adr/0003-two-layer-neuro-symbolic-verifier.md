# Use a two-layer neuro-symbolic verifier with deterministic fallback

Naive regex extraction of every number in Indonesian prose falsely flags regulation identifiers (`Permen 3/2026`, `PMK 37/2025`, `50%`) as financial hallucinations. We therefore constrain `draft_action_plans_node` to emit Zod structured output separating `structured_numbers` from `narrative_text`, store and compute all money in integer Rupiah (`BIGINT` / integer basis-points), and verify in two layers with Rp0 tolerance: (1) every structured financial field must match `deterministic_summary` exactly, and (2) every `Rp...` currency literal in `narrative_text` must exist in the deterministic whitelist.

On failure, the verifier retries the LLM up to 2 times with the exact mismatch list. If mismatches still remain (or if Gemini encounters a transient 429/timeout after retry), the node never crashes; it switches to a pre-audited deterministic template and records `verifier_fallback: true` in `audit_logs`.

## Considered Options

- **Checking only structured JSON fields without scanning prose**: Rejected because judges could see a mismatched `Rp...` figure inside the displayed narrative draft.
- **Failing the workflow with HTTP 500 on repeated mismatch**: Rejected because a single live-demo failure carries a heavy penalty under Final scoring (30% Live Demo weight).
