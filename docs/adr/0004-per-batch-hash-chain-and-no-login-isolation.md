# Isolate no-login public state and hash chains per batch

Tech League 2026 requires the live URL to stay accessible without login throughout Preliminary evaluation, Instagram QR Poster voting (January 11–19, 2027), and the Final Live Demo (January 17, 2027). Every mutation—including **SKU Price Update** persistence and the tamper-evident SHA-256 **Audit Chain**—is therefore strictly isolated per `batch_id` so concurrent visitors can never overwrite one another or corrupt a shared log chain.

Each batch's hash chain starts at `prev_hash = 'GENESIS'` and is appended atomically inside a Postgres transaction guarded by `SELECT id FROM settlement_batches WHERE id = $1 FOR UPDATE`. To protect Gemini API quota without adding Redis or a CAPTCHA that blocks 1-click judge testing, the app defaults all nodes to Gemini 2.5 Flash and enforces a 15-audits-per-hour-per-hashed-IP rate limit in Neon PostgreSQL (`rate_limits` table).

## Considered Options

- **Global SHA-256 hash chain across all visitors**: Rejected due to row-lock contention and cross-batch breakage under concurrent public access.
- **Hybrid Flash + Pro model routing by default**: Rejected because Gemini 2.5 Pro carries tighter free-tier RPM limits and slower latency during live demos; Pro remains optional via env toggle only.
- **Upstash Redis + Cloudflare Turnstile CAPTCHA**: Rejected to avoid extra vendors and preserve frictionless 1-click access for judges.
