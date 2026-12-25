# Use 2-phase stateless SSE and sequential HITL gates

Vercel serverless handlers cannot hold open an SSE connection while waiting indefinitely for human review. Instead, `POST /api/v1/audits/upload` persists parsed transactions and returns `{ batch_id, thread_id }`, `GET /api/v1/audits/[threadId]/stream` executes LangGraph through auditing, drafting, and verification before streaming events and closing cleanly at Gate 1's `interrupt()`, and `POST /api/v1/hitl/[approvalId]/resolve` resumes synchronously via `Command({ resume })` in under 3 seconds with an `Idempotency-Key` header.

Inside LangGraph, three named sequential nodes (`hitl_gate_1_dispute` → `hitl_gate_2_tax` → `hitl_gate_3_pricing`) are retained for clarity in diagrams and live demos, while all three drafts are written to `hitl_approvals` immediately after verification (`Gate 1 = ACTIVE_PENDING`, `Gate 2 & 3 = QUEUED_PENDING`) so the UI previews the full action plan right away. A `REJECTED` decision skips artifact execution and advances cleanly to the next gate instead of blocking the workflow, while an `EDITED` decision is accepted as a human override with `human_override_diff` recorded in `audit_logs`.

## Considered Options

- **External background queue (Inngest / QStash) + polling**: Rejected to avoid extra third-party services and preserve genuine real-time SSE streaming in the Live Agent Console.
- **Free-order dispatcher loop allowing Gate 3 approval before Gate 1**: Rejected because it obscures the LangGraph diagram and complicates the 1-take demo narrative during Final Q&A.
