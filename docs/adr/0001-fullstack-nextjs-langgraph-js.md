# Use full-stack Next.js 15 with LangGraph.js on Vercel and Neon PostgreSQL

To let one solo developer ship SettleGuard AI inside a 12-day sprint while guaranteeing zero-cost, no-login uptime through Awarding (January 30, 2027), we replaced the initial decoupled Python FastAPI backend with a single full-stack Next.js 15 TypeScript application deployed on Vercel (`runtime = "nodejs"`, `maxDuration = 60` with Fluid Compute). Agent orchestration runs on `@langchain/langgraph` with `@langchain/langgraph-checkpoint-postgres` sharing a `pg` connection pool against Neon PostgreSQL, database schema lives in `db/schema.sql` with Zod-typed repositories, and PDFs are generated on the fly with pure-JS `pdf-lib` from verified `hitl_approvals.final_payload` rows instead of storing files on ephemeral container disks.

## Considered Options

- **FastAPI (Python) on Cloud Run / Railway + ReportLab or WeasyPrint**: Dropped because maintaining two languages, Docker builds, CORS, and separate hosting trials adds solo-dev overhead, and WeasyPrint requires native C/GTK libraries that complicate container builds.
- **Drizzle ORM instead of raw `pg` Pool**: Dropped to minimize serverless cold-start weight and keep SQL queries completely transparent for judges during the Final Q&A (`code ownership`).
- **Cloudflare R2 / Vercel Blob for PDF and CSV artifacts**: Dropped because deterministic on-the-fly generation from Neon removes an external storage dependency and eliminates ephemeral-disk 404 failures.

## Consequences

- Single repository, single language (TypeScript end-to-end), and single Vercel deployment with no trial expiration before January 30, 2027.
- All uploads must stay under Vercel's 4.5 MB serverless request payload limit (enforced via client-side image compression and a 200-row / 2 MB file cap).
- All streaming and agent execution steps must fit cleanly inside `maxDuration = 60` (see ADR-0002).
