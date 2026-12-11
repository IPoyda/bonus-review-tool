## What and why

<!-- One or two sentences. Link the spec: docs/specs/SPEC-NNN-*.md -->

Spec: SPEC-
Covers: <!-- BR*, D*, S*/C*/P*, E* -->

## Acceptance criteria → tests

| AC | Test (file › name) |
|---|---|
| AC-NNN.1 | |

## Checklist

- [ ] The spec is `Approved`, and its status is updated (`Implemented` once all ACs pass).
- [ ] The tests are named after the AC, BR or finding IDs. Every fixed finding has a regression test.
- [ ] Repository changes are tested on **both** MySQL and PostgreSQL.
- [ ] Migrations are paired (`postgres` + `mysql`), and no committed migration was edited.
- [ ] No salary, amount, budget or justification appears in logs, error bodies or metric labels.
- [ ] Authorization is enforced in services (BR4–BR6), not only on routes.
- [ ] Docs are updated: findings status, ADR (if a decision changed), README, module `AGENTS.md`.
- [ ] Significant AI-generated code is noted in `docs/ai/ai-usage.md`, together with how it was verified.

## How I verified

<!-- Commands run and their actual results (npm run check, test:integration, docker compose up …). -->
