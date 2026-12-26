# 0005 — Interactive 3D Scroll Storytelling, Strict Palette, Guided Workspace & Legal/Error Routes

## Status
Accepted (2026-12-26)

## Context
User review showed three core issues with the previous interface:
1. Heavy engineering and regulatory jargon (`Neuro-Symbolic Verifier`, `Schema Drift`, `HITL Gate`, `Audit Chain`, tech-stack mentions) made the app confusing for ordinary online sellers.
2. Multi-hue status colors (`emerald`, `amber`, `sky`, `indigo`, `rose`) clashed with the Electric Lime (`#E2FA84`) brand accent.
3. The dual-pane workspace forced raw technical logs onto 40% of the screen, while the landing page lacked interactive 3D depth, scroll-linked storytelling, legal protection pages, and actionable error recovery pages.

## Decision
1. **Interactive 3D & Scroll Choreography on `/`**: Dynamically import a lightweight custom Three.js centerpiece (**3D Settlement Prism & Ledger Stack**) on `/` alongside scroll-linked parallax, a sticky pinned 3-step section, and a scroll-driven horizontal leakage track (`overflow-x: clip` preserves `position: sticky`). Devices on small viewports or with `prefers-reduced-motion: reduce` receive a clean static/snap-scroll fallback and an explicit pause toggle. This supersedes the earlier constraint against WebGL on `/`.
2. **Guided Single-Focus Workspace (`/workspace/[threadId]`)**: Replace the dual-pane engineering cockpit with a single-column guided flow organized around the seller's next decision: a focal recovery amount, a compact 3D status emblem, a persistent Zeigarnik progress checklist (`X dari 3 langkah selesai`), inline monochrome + lime verification stamps (`Terverifikasi · Selisih Rp0`, avoiding banner blindness), optimistic mutations with rollback on failure, and skeleton loading states. Raw technical logs live in a secondary tab (`Proses Sistem`).
3. **Strict Brand Palette**: Restrict all UI surfaces and charts strictly to Warm Cream (`#F7F5EE` / `#EFECE2`), Pure White (`#FFFFFF`), Deep Charcoal (`#1A1A1A` / `#232323`), Stone Grey (`#595852` / `#DDD8CA`), Electric Lime (`#E2FA84`), and one Danger Red (`#B91C1C` on light / `#F87171` on dark) reserved exclusively for real errors, tamper alerts, and rejections (always paired with icon and text).
4. **Plain-Indonesian Copy & Zero Stack Leakage**: Map every internal domain term in `GLOSSARY.md` to a plain everyday Indonesian UI label and remove user-facing competition tags, login-status boilerplate, and infrastructure/library names while keeping backend isolation and rate limiting active silently.
5. **Legal & Actionable Error Pages**: Ship dedicated `/terms`, `/privacy` (aligned with UU PDP No. 27 Tahun 2022), and `/disclaimer` routes linked from the footer and upload consent line, plus custom `not-found.tsx`, `workspace/[threadId]/not-found.tsx`, `error.tsx`, `workspace/[threadId]/error.tsx`, and `global-error.tsx` explaining what happened, numbered steps to fix it, and one-click recovery buttons.

## Consequences
- Landing page JavaScript grows by a lazily fetched 3D chunk, mitigated via `next/dynamic({ ssr: false })`, low triangle count (< 3,000 tris), and non-WebGL fallback.
- Backend API contracts, integer-Rupiah/basis-points calculations, per-batch hash chains, and idempotency keys remain completely unchanged.
- All 70+ tests remain intact; only `AGENT_CORE_META` hex expectations in `tests/workspace-helpers.test.ts` update to match the strict palette.
