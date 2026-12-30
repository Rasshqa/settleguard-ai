# SettleGuard AI — Master Improvement Roadmap

> **Document type:** AI-agent implementation specification  
> **Target:** Existing SettleGuard AI repository  
> **Primary objective:** Improve security, financial correctness, evidence traceability, agentic execution, reliability, and product usability without turning SettleGuard into a general-purpose ERP system.
>
> **Execution principle:** Inspect first, verify issues, implement in controlled phases, test every meaningful change, and report evidence. This document is not permission to rewrite working systems or invent requirements.

---

## 0. Mission and Product Boundaries

SettleGuard AI is an AI-powered marketplace settlement auditing and compliance platform. Its core job is to help a seller inspect settlement data, detect and explain discrepancies, verify financial results, prepare evidence-backed actions, and obtain human authorization before consequential operations.

The intended product identity is:

**Trustworthy Agentic Execution**

The system should be able to:

1. Understand an audit objective and the uploaded data.
2. Plan an appropriate sequence of audit tasks.
3. Select and execute permitted tools.
4. Normalize and inspect marketplace data.
5. Calculate financial results deterministically.
6. Produce findings linked to source evidence.
7. Verify AI-generated explanations against authoritative calculations.
8. Explain proposed actions and their consequences.
9. Pause for explicit human approval where required.
10. Execute only approved actions.
11. Record a traceable audit history and recover safely from interruptions.

### Non-goals

Do not turn SettleGuard into a general-purpose ERP, accounting suite, inventory platform, or unrestricted autonomous financial operator.

Do not add features merely to make the dashboard look more sophisticated. Every feature must support marketplace auditing, compliance, settlement transparency, or a clearly justified workflow.

### Core safety principles

- Financial calculations must be deterministic and independently testable.
- AI output is untrusted until validated.
- Model-generated text must never be treated as authoritative financial evidence.
- Human approval must be enforced by backend execution logic, not just UI controls.
- Tool permissions must be explicit and enforced server-side.
- Every important finding must be traceable to evidence.
- Hash-linked audit logs provide tamper evidence, not absolute immutability.
- Public demo functionality must use synthetic, isolated data.
- Do not use real seller data in tests, fixtures, screenshots, or demonstrations without explicit authorization.

---

# 1. Mandatory Instructions for the Coding Agent

You are acting as a senior full-stack engineer, application security engineer, database engineer, and AI systems architect.

Your task is to improve the existing repository incrementally. The existing implementation is the source of truth; this roadmap is a target specification, not proof that every listed weakness currently exists.

## 1.1 Inspect before changing

Before modifying code:

1. Read the root `README.md`, `package.json`, environment example, Next.js configuration, deployment configuration, and test configuration.
2. Map the current application architecture and important data flows.
3. Inspect API routes, authentication/session handling, database access, migrations, LangGraph workflow, tool definitions, financial calculations, import pipeline, approval logic, audit logging, and tests.
4. Run the existing type checks, lint checks, tests, and production build where the environment permits.
5. Record the baseline results and existing failures.
6. Identify which requirements in this roadmap are already implemented, partially implemented, missing, or not applicable.

Do not infer that a feature is absent just because it is not obvious from its filename. Follow the call path.

## 1.2 Change-management rules

- Preserve working functionality and public interfaces unless a change is necessary and documented.
- Prefer small, reviewable changes over broad rewrites.
- Do not replace the existing LangGraph architecture without strong evidence that it cannot meet the requirements.
- Do not silently change financial formulas, tax assumptions, or marketplace policy interpretations.
- Do not introduce a new dependency if existing dependencies can safely meet the requirement.
- Do not remove tests to make the suite pass.
- Do not weaken validation, authorization, or approval requirements to simplify implementation.
- Do not hardcode credentials, API keys, tokens, or production identifiers.
- Do not log secrets, full sensitive payloads, or unnecessary personal data.
- Do not claim tests, security checks, or builds passed unless they were actually run.
- If a task is blocked by missing credentials, unavailable services, unclear business rules, or missing legal sources, document the blocker and do not fabricate a result.

## 1.3 Work tracking

Create or maintain `IMPROVEMENT_STATUS.md` with:

- Requirement ID
- Status: `NOT_STARTED`, `IN_PROGRESS`, `BLOCKED`, or `DONE`
- Relevant files
- Implementation notes
- Tests and evidence
- Remaining risks

Mark an item `DONE` only when its acceptance criteria are met and the required verification has been executed.

## 1.4 Security-sensitive work

Use defensive testing only in the local or explicitly authorized test environment. Use synthetic users, batches, transactions, and files. Do not probe third-party systems or production accounts without authorization.

---

# 2. Phase 0 — Repository Audit and Baseline

**Priority: Mandatory before implementation**

## 2.1 Architecture inventory

Inspect and document the actual structure, including at least:

- `src/app/`
- `src/app/api/`
- `src/lib/`
- `db/`
- `tests/`
- `scripts/`
- `docs/`
- `public/`
- `package.json`
- `next.config.ts`
- `vercel.json`
- `vitest.config.ts`
- `.env.example`

The paths above are starting points. Follow actual imports and call paths, and include other relevant files.

Create `docs/architecture-current.md` containing:

- Frontend and API boundaries
- Authentication and authorization flow
- Database tables and relationships
- File upload and normalization flow
- LangGraph nodes and state transitions
- Agent-accessible tools
- Financial calculation modules
- Verification and fallback flow
- Human approval and execution flow
- Audit-log flow
- External services and failure paths

## 2.2 Baseline validation

Run the commands supported by the repository. At minimum, inspect and attempt:

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

Do not assume all scripts exist. If a script is missing, record that fact and use the repository's actual equivalent. Do not alter scripts merely to conceal baseline failures.

## 2.3 Deliverables

- `docs/architecture-current.md`
- `IMPROVEMENT_STATUS.md`
- Baseline command results in `IMPROVEMENT_REPORT.md` or a baseline section in the status file

### Acceptance criteria

- The existing architecture and critical data flows are documented.
- Existing test/build failures are recorded before changes.
- Every roadmap item has an initial status.
- No application behavior is changed during this phase unless required to make the baseline tooling run safely.

---

# 3. Phase 1 — Security, Authorization, and Approval Integrity

**Priority: Critical**

Complete this phase before adding persistent seller history or expanding agent autonomy.

## 3.1 Authentication and resource authorization

Inspect all API routes and data-access paths that read or mutate batches, transactions, audit records, seller profiles, evidence, and approval requests.

### Implementation tasks

- [ ] Identify which routes are public, demo-only, authenticated, or privileged.
- [ ] Verify that protected data is associated with an authenticated user or tenant.
- [ ] Enforce authorization on the server for every protected resource request.
- [ ] Do not treat an unguessable batch ID, UUID, or URL as authorization.
- [ ] Prevent one user or tenant from reading or modifying another user's resources.
- [ ] Apply the same ownership checks to nested resources such as transactions, findings, evidence, and approvals.
- [ ] Ensure public demo routes expose only synthetic demo data.
- [ ] Prevent public demo routes from accessing private records or executing privileged mutations.
- [ ] Validate all route parameters and request bodies with schemas.
- [ ] Return consistent authorization errors without leaking whether unrelated private resources exist.
- [ ] Review caching behavior so user-specific responses cannot be served to another user.
- [ ] Check that server actions and alternate API paths enforce the same authorization rules.

### Acceptance criteria

- User A cannot read or mutate User B's protected batch, transaction, finding, evidence, or approval.
- Knowing a resource ID is insufficient to gain access.
- Public demo routes cannot expose or mutate private records.
- Authorization is enforced on the server, not inferred from frontend visibility.

## 3.2 Approval as a version-bound authorization

**Priority: Critical**

Create one consistent approval model for all consequential operations. Do not rely on a frontend button being hidden or disabled.

### Proposal data

A proposal should contain, as appropriate:

- `proposalId`
- `batchId` or relevant resource identifier
- `operationType`
- `proposalVersion`
- `proposalHash`
- `status`
- `createdAt`
- `createdBy` or agent/run identifier
- Proposed changes and affected record references
- Financial impact and currency
- Evidence references
- Calculation/rule references
- Potential consequences
- Expiration or staleness information, if needed

Use the repository's established naming conventions and database types. Do not add fields that are not needed by actual workflows.

### Required lifecycle

A suitable lifecycle is:

```text
DRAFT
  -> PENDING_APPROVAL
  -> APPROVED
  -> EXECUTING
  -> EXECUTED

PENDING_APPROVAL -> REJECTED
PENDING_APPROVAL -> CANCELLED
APPROVED -> EXPIRED
EXECUTING -> FAILED
```

Adapt states to the existing product, but explicitly define and validate every permitted transition.

### Implementation tasks

- [ ] Identify every operation that changes financial or consequential business state.
- [ ] Classify operations as read-only, draft-only, or mutating.
- [ ] Require approval for consequential operations according to the existing product rules.
- [ ] Bind approval to an immutable proposal version and content hash.
- [ ] Recompute or verify the proposal hash on the server before execution.
- [ ] Reject approval or execution if the proposal has changed since review.
- [ ] Require a new approval for a modified proposal.
- [ ] Bind approval to the authorized actor, proposal, operation, and relevant resource.
- [ ] Enforce valid state transitions on the backend.
- [ ] Prevent duplicate approval and execution.
- [ ] Make approval endpoints idempotent where appropriate.
- [ ] Record approval, rejection, modification, execution, and failure events.
- [ ] Ensure graph resumption cannot bypass approval checks.
- [ ] Do not permit a model response alone to count as user approval.

### Approval interface requirements

Before a user approves an operation, display:

- What the system proposes to do
- Which records are affected
- Original and proposed values
- Financial impact and currency
- Supporting evidence
- Relevant calculation or rule
- Potential consequences
- Any uncertainty or unresolved validation

Allow approve, reject, and request modification where the workflow supports it. A modification must create a new proposal version and invalidate approval for the previous version.

### Acceptance criteria

- No protected mutation can execute without the required server-validated approval.
- Approval is bound to the exact proposal version/hash.
- Modifying a proposal invalidates previous approval.
- Stale, duplicated, or unauthorized approvals are rejected.
- A resumed workflow cannot execute an unapproved or changed proposal.

## 3.3 Tool permissions and execution boundaries

- [ ] Inventory every tool available to the agent.
- [ ] Classify each tool as read-only, draft-producing, external-side-effecting, or database-mutating.
- [ ] Define an explicit allowlist for each workflow or user permission level.
- [ ] Validate tool arguments using strict schemas.
- [ ] Re-check user/resource authorization inside the execution boundary.
- [ ] Do not let the LLM supply arbitrary SQL, filesystem paths, privileged URLs, or unrestricted function names.
- [ ] Require approval for consequential mutations.
- [ ] Apply timeouts and bounded retries.
- [ ] Record tool name, sanitized arguments, outcome, and correlation ID.
- [ ] Ensure tool errors do not disclose secrets or sensitive payloads.

### Acceptance criteria

The agent can only call permitted tools, and every consequential tool revalidates authorization and approval at execution time.

---

# 4. Phase 2 — Financial Correctness, Database Consistency, and Audit Integrity

**Priority: Critical**

## 4.1 Deterministic financial engine

Identify every calculation used for marketplace fees, discounts, COD returns, shipping, taxes, settlement differences, SKU margins, and price recommendations.

### Implementation tasks

- [ ] Separate financial calculations from LLM prompts and narrative generation.
- [ ] Use deterministic, pure calculation functions where possible.
- [ ] Define the accepted input units and currency for every calculation.
- [ ] Use integer minor currency units or a suitable decimal arithmetic approach where precision matters.
- [ ] Define rounding rules explicitly.
- [ ] Validate missing, malformed, negative, zero, and out-of-range inputs.
- [ ] Prevent invalid numeric values from silently becoming zero.
- [ ] Avoid unsafe floating-point arithmetic for money.
- [ ] Keep calculation formulas versioned or otherwise traceable.
- [ ] Return structured calculation results with input references and rule identifiers.
- [ ] Ensure the same normalized input and rule version produce the same output.
- [ ] Preserve existing business formulas unless a verified defect or authoritative rule change justifies modification.

### Required edge-case tests

For every relevant financial formula, test:

- Zero values
- Negative values where invalid or meaningful
- Missing values
- Malformed values
- Decimal values
- Large values and overflow boundaries
- Rounding boundaries
- Threshold minus one
- Exact threshold
- Threshold plus one
- Duplicate input records
- Partial or incomplete input data

### Acceptance criteria

- Calculations are deterministic and independently testable.
- Currency and rounding behavior are explicit.
- Invalid or incomplete inputs produce explicit validation states.
- Every important result can be traced to inputs and a formula/rule version.

## 4.2 Regulatory and marketplace rule traceability

Do not make unsupported legal claims. Verify regulatory rules against authoritative, current sources before changing their implementation.

### Implementation tasks

- [ ] Inventory each regulatory or marketplace policy rule implemented in the code.
- [ ] Record source, publication/version date, effective date, applicability, and relevant exclusions where available.
- [ ] Separate verified legal text from the application's interpretation.
- [ ] Document assumptions and unresolved interpretations.
- [ ] Test threshold boundaries and exceptions.
- [ ] Version rule changes so historical audit results remain explainable.
- [ ] Include the applied rule/version in findings and evidence.
- [ ] Avoid presenting an estimate or uncertain interpretation as a definitive legal conclusion.

### Acceptance criteria

Every regulatory finding identifies the rule version and source used, or clearly states that authoritative verification is unavailable.

## 4.3 SKU margin calculations and recommendations

- [ ] Identify all cost and revenue components used by the current margin formula.
- [ ] Verify applicable marketplace fees, discounts, shipping, returns, and other costs are included only where relevant.
- [ ] Distinguish unknown costs from zero costs.
- [ ] Test zero revenue, zero cost, negative margin, and incomplete cost data.
- [ ] Show the calculation basis for every recommendation.
- [ ] Ensure recommendations are advisory until approved.
- [ ] Require the relevant human approval before any price-changing operation.

### Acceptance criteria

Margin outputs are reproducible, incomplete data is visible, and no price-changing action is executed without required approval.

## 4.4 Database atomicity and idempotency

### Implementation tasks

- [ ] Identify multi-step operations that update business data and audit records.
- [ ] Wrap related database changes in transactions.
- [ ] Ensure rollback leaves no partial state.
- [ ] Add unique constraints where they enforce real invariants.
- [ ] Use idempotency keys for retriable mutations.
- [ ] Persist operation status so retries can determine whether an operation already completed.
- [ ] Prevent duplicate batch processing where inappropriate.
- [ ] Review isolation and locking for concurrent updates.
- [ ] Use optimistic concurrency/version checks where appropriate.
- [ ] Ensure stale writes are rejected rather than silently overwriting newer state.
- [ ] Test failure between each meaningful step of multi-step operations.

### Acceptance criteria

- Related writes commit atomically or roll back.
- Retrying a completed mutation does not duplicate its effect.
- Concurrent requests cannot silently corrupt or overwrite protected state.
- Failure recovery leaves the database in a valid, explainable state.

## 4.5 Audit-chain integrity

The existing SHA-256 hash-linked audit log should be treated as tamper-evident, not automatically immutable.

### Implementation tasks

- [ ] Inspect the actual event serialization and hash calculation.
- [ ] Define a canonical serialization format.
- [ ] Verify each event includes the correct previous hash.
- [ ] Validate sequence continuity.
- [ ] Enforce sequence uniqueness in the database.
- [ ] Protect concurrent append operations using appropriate transactions and locking.
- [ ] Ensure business mutation and corresponding audit event are atomic when they represent one operation.
- [ ] Detect changed, deleted, missing, duplicated, and reordered events.
- [ ] Verify the chain from a trusted starting point through the relevant end point.
- [ ] Do not trust a stored final hash without recomputing the chain.
- [ ] Return a clear result distinguishing valid, invalid, and incomplete verification.
- [ ] Document the threat model and limitations.
- [ ] Consider signed checkpoints stored outside the primary database if the threat model requires stronger evidence against full-database rewriting.

### Acceptance criteria

- Altered or missing events are detected by verification.
- Concurrent appends preserve sequence and linkage.
- Verification does not merely compare a stored hash with itself.
- Documentation does not claim absolute immutability unless an independently justified mechanism provides it.

---

# 5. Phase 3 — Evidence-Based Findings and AI Verification

**Priority: High**

## 5.1 Evidence-backed audit findings

Every material financial finding should be inspectable and reproducible.

### Finding structure

Use the existing domain model where possible. A finding should contain or reference:

- Finding ID
- Batch ID
- Finding category
- Severity or priority, if meaningful
- Transaction/order/SKU references
- Original/source value
- Expected or calculated value
- Difference and currency
- Formula or rule identifier/version
- Evidence references
- Verification status
- Confidence/uncertainty information, if AI inference is involved
- Explanation
- Created timestamp

Do not invent an expected value where the source data or rule does not support one.

### Implementation tasks

- [ ] Link each financial discrepancy to source transaction or record IDs.
- [ ] Preserve references to the original uploaded data or normalized evidence.
- [ ] Show original value, expected value, difference, and calculation basis where applicable.
- [ ] Link regulatory or marketplace rules to authoritative source metadata.
- [ ] Distinguish `VERIFIED`, `SUSPECTED`, and `INCONCLUSIVE` findings, or use equivalent precise states.
- [ ] Separate deterministic findings from AI-generated hypotheses.
- [ ] Make evidence inspectable in the UI.
- [ ] Ensure the final report uses the same verified values as the underlying calculation results.
- [ ] Avoid exposing unrelated users' records through evidence links.

### Acceptance criteria

A reviewer can trace each material finding to the source record and calculation/rule that supports it. Unverified findings are not presented as confirmed discrepancies.

## 5.2 Stronger AI output verification

### Implementation tasks

- [ ] Validate model responses against strict schemas.
- [ ] Compare all financial amounts, totals, percentages, quantities, and dates against authoritative data.
- [ ] Validate references to transaction IDs and evidence IDs.
- [ ] Detect unsupported claims and claims that contradict the calculation result.
- [ ] Ensure narrative explanations do not alter or overstate verified findings.
- [ ] Require evidence references for material claims.
- [ ] Keep deterministic calculation results authoritative.
- [ ] Implement bounded retries for recoverable model-output failures.
- [ ] Avoid retrying permanent schema or authorization failures unnecessarily.
- [ ] Use a deterministic fallback after the configured retry limit.
- [ ] Mark fallback output clearly.
- [ ] Never label an unverified AI statement as a verified financial result.

### Adversarial verifier tests

Create synthetic test cases containing deliberately incorrect model output:

- Incorrect amount
- Incorrect currency
- Wrong transaction reference
- Unsupported policy claim
- Contradictory narrative
- Missing evidence reference
- Wrong percentage or total
- Correct number attached to the wrong transaction
- A fabricated finding not present in source data

The verifier must reject or downgrade these cases appropriately.

### Acceptance criteria

- Incorrect or unsupported model claims cannot become confirmed findings.
- The verifier checks semantic references as well as numerical values.
- Retry limits are enforced.
- Fallback results are clearly identified and remain grounded in deterministic data.

## 5.3 External API estimates and fallbacks

For services such as shipping APIs or AI providers:

- [ ] Distinguish external estimates from confirmed values.
- [ ] Preserve provider name, response timestamp, and relevant reference IDs.
- [ ] Set timeouts and bounded retry policies.
- [ ] Handle rate limits and unavailable providers.
- [ ] Preserve provenance when using a local fallback.
- [ ] Do not silently substitute estimates for confirmed settlement facts.
- [ ] Avoid duplicate side effects during retries.

### Acceptance criteria

The UI and report clearly distinguish provider-confirmed data, estimates, and local fallback results.

---

# 6. Phase 4 — Agentic Planning, LangGraph, and Workflow Continuity

**Priority: High**

## 6.1 Bounded agent autonomy

The agent should dynamically plan audit work without gaining unrestricted authority.

### Required behavior

- Understand the user's audit objective.
- Inspect available data and determine whether it is sufficient.
- Choose from explicitly permitted tools.
- Plan a sequence of tasks appropriate to the uploaded data and objective.
- Re-plan when a tool returns a meaningful result or a recoverable failure occurs.
- Ask for clarification when required inputs are missing or ambiguous.
- Stop and request human intervention when a policy, permission, or approval boundary is reached.

### Restrictions

The agent must not:

- Invent financial data or evidence.
- Change deterministic financial formulas.
- bypass authorization or approval.
- Execute tools outside its allowlist.
- Treat an AI-generated explanation as proof.
- Retry a consequential mutation without checking its persisted operation state.
- Continue after a fatal validation or security failure.

## 6.2 LangGraph workflow design

Inspect the existing seven-node workflow and improve it rather than replacing it by default.

### Tasks

- [ ] Document each existing node's responsibility.
- [ ] Define validated input/output schemas for node boundaries.
- [ ] Define the graph state and which nodes may update each field.
- [ ] Separate planning, normalization, deterministic audit, evidence collection, AI explanation, verification, approval, execution, and audit recording responsibilities where appropriate.
- [ ] Add explicit success, failure, retry, and human-intervention paths.
- [ ] Prevent invalid graph-state transitions.
- [ ] Ensure checkpoint restoration validates current authorization and approval state.
- [ ] Ensure resumption does not duplicate mutations.
- [ ] Keep read-only analysis separate from side-effecting execution.
- [ ] Add trace/correlation IDs across graph nodes and tool calls.
- [ ] Avoid unnecessary LLM calls where deterministic code is sufficient.

The exact node count and graph topology should be based on the current implementation and measured needs. Do not force a fixed number of nodes simply to match this document.

### Acceptance criteria

- Every graph stage has a clear responsibility.
- Graph state is validated.
- Failures and pauses are explicit.
- Checkpoint resumption is safe and idempotent.
- Approval and authorization cannot be bypassed by graph routing.

## 6.3 Real execution-stage visibility

Show actual backend progress, not simulated frontend animation.

Possible stages include:

```text
Planning
Data Inspection
Normalization
Auditing
Evidence Collection
Verification
Drafting Proposal
Awaiting Approval
Executing Approved Action
Completed
Failed / Needs Attention
```

Use only stages that correspond to real operations in the current workflow.

### Tasks

- [ ] Emit stage events from the backend workflow.
- [ ] Include run ID, stage, status, timestamp, and safe summary.
- [ ] Display real stage changes in the UI.
- [ ] Distinguish queued, running, completed, failed, and waiting states.
- [ ] Show meaningful errors and recovery guidance.
- [ ] Avoid exposing prompts, secrets, raw sensitive payloads, or internal stack traces.
- [ ] Ensure the UI does not claim completion before backend completion is confirmed.

### Acceptance criteria

Every displayed activity maps to a real backend event or persisted state. No fake progress steps are presented as actual execution.

## 6.4 Follow-up instructions and workflow resumption

- [ ] Determine which context must persist for an audit run.
- [ ] Persist workflow state using the existing checkpoint mechanism where suitable.
- [ ] Associate resumable state with the correct user/tenant and batch.
- [ ] Validate ownership and current state before resuming.
- [ ] Support follow-up instructions that add a question or request further analysis without restarting completed safe stages unnecessarily.
- [ ] Re-run stages when their inputs or relevant proposal versions have changed.
- [ ] Do not reuse stale approval after a proposal changes.
- [ ] Prevent duplicate financial side effects during resume.
- [ ] Provide a clear path to cancel or abandon a run.

### Acceptance criteria

An authorized user can continue an unfinished audit safely. Resumption does not duplicate work that has side effects or reuse stale approvals.

---

# 7. Phase 5 — Product Experience and Operational Continuity

**Priority: Medium after security foundations**

## 7.1 Financial impact dashboard

Keep the dashboard focused on marketplace auditing.

Consider showing:

- Total transactions analyzed
- Number of verified discrepancies
- Number of suspected discrepancies
- Number of inconclusive findings
- Total verified financial difference, with currency
- Potential financial exposure, clearly labeled as potential
- Breakdown by discrepancy category
- SKU margin findings
- Unresolved findings
- Audit status and date

### Tasks

- [ ] Define each metric precisely.
- [ ] Ensure totals are calculated from authoritative records, not generated by an LLM.
- [ ] Avoid mixing verified and potential amounts into one unlabeled total.
- [ ] Handle multiple currencies explicitly; do not sum unlike currencies without a documented conversion basis.
- [ ] Make every summary metric drill down to its supporting findings.
- [ ] Show the time range and batch scope.
- [ ] Avoid duplicate counting across batches or repeated imports.

### Acceptance criteria

Dashboard metrics reconcile with underlying verified findings and clearly distinguish confirmed amounts from estimates or potential exposure.

## 7.2 Audit history and seller profiles

Implement only after authentication and tenant isolation are secure.

### Tasks

- [ ] Define the minimum seller profile fields needed by the product.
- [ ] Associate audit batches with the correct seller and authorized user/tenant.
- [ ] Provide historical audit access with server-side ownership checks.
- [ ] Support comparison across settlement periods where data is comparable.
- [ ] Preserve the rule/calculation version used by historical audits.
- [ ] Define retention and deletion behavior.
- [ ] Store only useful workflow context, not unrestricted conversation history by default.
- [ ] Ensure historical context cannot leak between sellers or tenants.

### Acceptance criteria

Authorized users can review their own audit history and compare compatible periods without cross-tenant data exposure or misleading comparisons.

## 7.3 User experience and accessibility

- [ ] Explain agent stages in understandable language.
- [ ] Present findings with clear evidence and calculation details.
- [ ] Make approval consequences clear before the user acts.
- [ ] Provide clear success, failure, waiting, and retry states.
- [ ] Keep the interface responsive during large file processing.
- [ ] Review mobile layouts.
- [ ] Review keyboard navigation, labels, focus behavior, and contrast.
- [ ] Avoid overwhelming users with raw technical logs.
- [ ] Provide expandable technical details for evaluators and advanced users.

### Acceptance criteria

Users can understand what was found, why it was found, what the system proposes, and what approval means without needing to inspect raw logs.

---

# 8. Phase 6 — Import Security, Testing, CI, and Demonstration Readiness

**Priority: High; run continuously throughout earlier phases**

## 8.1 CSV/XLSX import hardening

### Tasks

- [ ] Validate file size before parsing.
- [ ] Validate allowed file types using more than the filename extension.
- [ ] Handle malformed CSV and invalid encoding safely.
- [ ] Limit rows, columns, worksheet count, and processing time.
- [ ] Inspect XLSX archive handling and resource-exhaustion risks.
- [ ] Reject or safely handle malformed workbook structures.
- [ ] Validate required columns and normalized values.
- [ ] Handle duplicate and missing records explicitly.
- [ ] Validate date, amount, currency, quantity, and identifier formats.
- [ ] Treat formulas and spreadsheet content as untrusted input.
- [ ] Never execute formulas from uploaded workbooks.
- [ ] Prevent CSV formula injection in exported files by safely handling cells that spreadsheet applications may interpret as formulas.
- [ ] Validate AI-suggested schema mappings before applying them.
- [ ] Scope cached mappings to a stable, validated schema fingerprint.
- [ ] Do not let an AI-generated mapping silently reinterpret financial columns.
- [ ] Ensure imports are atomic or have explicit recoverable staging states.

### Acceptance criteria

Malformed or oversized files fail safely. Imported values are validated before financial use. AI-assisted mappings require validation and remain auditable.

## 8.2 Automated tests

Preserve existing tests and add tests for the behavior actually implemented.

### Required test areas

- [ ] Authentication and authorization
- [ ] Cross-user and cross-tenant isolation
- [ ] Public demo isolation
- [ ] Approval lifecycle and proposal version binding
- [ ] Stale and duplicate approval rejection
- [ ] Tool permission enforcement
- [ ] Financial formula correctness
- [ ] Regulatory threshold boundaries
- [ ] SKU margin edge cases
- [ ] Audit-chain verification
- [ ] Concurrent audit-chain append
- [ ] Database rollback and atomicity
- [ ] Idempotent mutation and retry
- [ ] CSV validation
- [ ] XLSX validation
- [ ] Schema-drift mapping
- [ ] AI schema validation
- [ ] Deliberately incorrect AI output
- [ ] Deterministic fallback
- [ ] LangGraph state transitions
- [ ] Checkpoint recovery
- [ ] End-to-end audit workflow
- [ ] Dashboard reconciliation

Use synthetic fixtures. Keep tests deterministic and avoid depending on live external providers unless the test is explicitly marked as an integration test and uses an authorized test environment.

## 8.3 External service failure tests

Test controlled failure scenarios for:

- Gemini or the configured AI provider
- Biteship or the configured shipping provider
- Database connection interruption
- Rate limiting
- Timeout
- Malformed provider response
- Partial workflow failure

Verify that the system fails safely, records provenance, and does not duplicate mutations.

## 8.4 CI and code quality

- [ ] Verify and maintain working scripts for type checking, linting, tests, and production build.
- [ ] Ensure CI runs the relevant checks on changes.
- [ ] Do not use deprecated or incompatible lint commands.
- [ ] Review dependency vulnerabilities and dependency necessity.
- [ ] Keep migrations reproducible.
- [ ] Ensure build and test commands are documented.

Use the actual scripts in `package.json`; update them only when necessary and verify the replacement.

## 8.5 Demonstration workflow

Prepare a reliable synthetic-data demonstration showing:

1. Uploading a synthetic marketplace settlement file.
2. The agent understanding the audit objective.
3. A real task plan or task sequence.
4. Actual backend data inspection and normalization.
5. Deterministic discrepancy calculations.
6. Findings linked to transaction-level evidence.
7. AI explanation and independent verification.
8. A clear proposal with financial impact and evidence.
9. Human approval, rejection, or modification.
10. Backend validation of the approved proposal version.
11. Execution of the approved action, if applicable to the demo.
12. Audit-log recording and verification.
13. A final report that reconciles with the verified findings.

Do not fake tool calls, stage transitions, verification results, or approval outcomes. If an external provider is unavailable, clearly show a labeled fallback rather than pretending the provider succeeded.

---

# 9. Cross-Phase Technical Requirements

## 9.1 Error handling

Use consistent error categories, for example:

- Validation error
- Authentication error
- Authorization error
- Conflict/stale-state error
- External provider error
- Database error
- Agent execution error
- Verification failure
- Approval required

Do not expose stack traces or internal implementation details to ordinary users. Preserve useful diagnostic information in appropriately protected logs.

## 9.2 Observability

For each audit run, use a correlation/run ID across:

- API request
- Graph execution
- Node events
- Tool calls
- Verification
- Approval
- Mutation
- Audit event

Log structured, sanitized metadata. Avoid storing sensitive content unless required and authorized.

## 9.3 Environment and secrets

- Validate required environment variables at startup or at the relevant service boundary.
- Keep secrets server-side.
- Never expose provider credentials to browser bundles.
- Document required variables in `.env.example` without real values.
- Fail clearly when required configuration is missing.
- Use least-privilege credentials for external services.

## 9.4 Data provenance

For each important result, preserve enough information to identify:

- Source batch/file
- Source record or transaction
- Normalization mapping/version
- Calculation/rule version
- External provider and timestamp, if used
- AI model/provider metadata where relevant
- Verification outcome
- Approval and execution references

Do not store unnecessary sensitive data merely for traceability.

---

# 10. Recommended Execution Order and Dependencies

Execute in the following order. Reassess the sequence if repository inspection reveals a real dependency, and document the reason for changing it.

| Phase | Work | Gate to proceed |
|---|---|---|
| 0 | Repository audit and baseline | Architecture and baseline documented |
| 1 | Authorization, approval, tool boundaries | Critical access and approval tests pass |
| 2 | Financial engine, DB consistency, audit chain | Financial and integrity tests pass |
| 3 | Evidence and AI verification | Unsupported claims are rejected in tests |
| 4 | Agent planning, graph, resume, visibility | Workflow and recovery tests pass |
| 5 | Dashboard, profiles, UX | Security and data reconciliation remain valid |
| 6 | Import hardening, full QA, CI, demo | Full validation completed and report produced |

### Dependency rules

- Do not implement persistent seller history before authorization and tenant isolation are secure.
- Do not expand agent autonomy before tool permissions and approval enforcement are secure.
- Do not let AI verification replace deterministic financial calculation.
- Do not implement dashboard totals before metric definitions and data reconciliation are established.
- Do not implement checkpoint resumption without idempotency and current-state validation.
- Do not execute a proposal based only on a prior approval if its version or hash has changed.

---

# 11. Definition of Done

The improvement project may be marked complete only when all applicable requirements below are implemented and verified.

## Security

- [ ] Protected resources are authorized server-side.
- [ ] Cross-user/tenant access is denied.
- [ ] Public demo data is isolated.
- [ ] Approval gates cannot be bypassed.
- [ ] Tool permissions are enforced at execution time.
- [ ] Secrets and sensitive data are not exposed.

## Financial and data integrity

- [ ] Financial calculations are deterministic and tested.
- [ ] Currency and rounding rules are explicit.
- [ ] Regulatory rules are traceable or uncertainty is disclosed.
- [ ] Mutations are atomic and idempotent where required.
- [ ] Audit-chain verification detects relevant tampering and gaps.
- [ ] Hash-chain limitations are documented.

## Evidence and AI

- [ ] Material findings link to source evidence.
- [ ] Verified, suspected, and inconclusive states are distinguishable.
- [ ] AI claims are validated against authoritative results.
- [ ] Deliberately incorrect model outputs are tested.
- [ ] Retry and fallback behavior is bounded and visible.

## Agentic workflow

- [ ] Agent planning is bounded by permissions.
- [ ] Graph state and transitions are validated.
- [ ] UI stages reflect real backend operations.
- [ ] Follow-up and checkpoint recovery are safe.
- [ ] Human approval remains mandatory for consequential operations.

## Product and quality

- [ ] Dashboard metrics reconcile with source findings.
- [ ] Persistent history respects ownership and retention rules.
- [ ] Import validation is robust.
- [ ] Type checks, lint, tests, and production build have been executed.
- [ ] End-to-end synthetic demo works.
- [ ] Final implementation report is complete.

If a requirement is not applicable, explain why. If it cannot be completed, mark it `BLOCKED` and describe the dependency. Do not silently omit it.

---

# 12. Required Final Deliverables

At the end of the work, create or update the following files.

## `IMPROVEMENT_STATUS.md`

A concise live checklist with requirement IDs, status, files, tests, and blockers.

## `docs/architecture-current.md`

The inspected architecture and important data flows. Update it if the implementation changes materially.

## `docs/architecture-target.md`

The resulting architecture after implementation, including:

- Trust boundaries
- Authorization boundaries
- Agent/graph responsibilities
- Tool permission model
- Financial calculation boundaries
- Approval lifecycle
- Database and audit flow
- Failure and recovery behavior

## `IMPROVEMENT_REPORT.md`

The final report must contain:

### A. Executive summary
What changed, why, and the overall status.

### B. Verified findings
For each actual issue:
- Issue ID and severity
- File path and function/component
- Evidence of the original issue
- Impact
- Fix implemented
- Regression test

Do not list speculative concerns as confirmed vulnerabilities.

### C. Files changed
List created, modified, and deleted files with reasons.

### D. Test evidence
Record exact commands, whether they were executed, and their results. Separate unit, integration, end-to-end, lint, typecheck, and build results.

### E. Security review
Summarize authorization, isolation, approval, tool permissions, import validation, and secret handling.

### F. Financial and audit review
Summarize deterministic calculations, rule traceability, database consistency, and audit-chain verification.

### G. Agentic workflow review
Summarize planning, graph state, tool execution, verification, approval, and recovery.

### H. Remaining risks and blockers
List unresolved issues, assumptions, unavailable services, and required human decisions.

### I. Final status
Choose exactly one:

- `COMPLETE` — All applicable required improvements are implemented and verified.
- `PARTIALLY COMPLETE` — Meaningful work is complete, but important requirements remain.
- `BLOCKED` — Safe implementation cannot proceed without missing information, access, or dependencies.

Never report `COMPLETE` if critical security, approval, financial-integrity, or verification requirements remain unresolved.

---

# 13. Final Instruction to the AI Agent

Work phase by phase. At the start of each phase, inspect the relevant implementation and state the concrete files and call paths involved. Before changing code, identify the expected behavior and the tests that will prove it. After changing code, run those tests and inspect regressions.

Do not optimize for the number of checklist items checked, the number of files changed, or the amount of new code.

Optimize for:

1. Correctness
2. Security
3. Financial trustworthiness
4. Evidence traceability
5. Safe and observable agentic execution
6. Human control over consequential actions
7. Reliability and recoverability
8. Maintainability
9. Clear user experience

**The goal is not to make SettleGuard AI look more autonomous. The goal is to make it genuinely useful, auditable, safe, and reliable while demonstrating real agentic execution.**
