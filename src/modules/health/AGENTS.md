# Module `health`

Liveness and readiness (SPEC-003).

- **Owns tables:** —
- **Public API (`index.ts`):** `createHealthModule(deps)` → `{ router }` mounting `/healthz` and `/readyz`; type `HealthCheck`.
- **Ports it consumes:** —
- **Specs:** SPEC-003

## Invariants

- `/healthz` checks no dependencies; `/readyz` is 503 if any critical check is down or times out.
- Responses carry no data beyond check names and the dialect.

Keep this file in step with `index.ts` and the owned tables (see `.claude/rules/module-boundaries.md`).
