# Implementation plan

**Status:** approved 2026-12-10; trimmed 2026-12-11.

This file holds the agreed scope, the milestones and their status, and how the plan changed. The approved plan also covered the architecture, the security fix order, the testing strategy, the AI workspace and the tech stack. Those sections were removed on 2026-12-11. Other documents own those topics, and the copies here had drifted from the code. The last full version is `git show ee2c3d6:docs/plan.md`.

| Removed section | Where it lives now |
|---|---|
| §1 Architecture | [`architecture.md`](architecture.md), [ADR-0001](adr/0001-modular-monolith.md) |
| §3 Security plan (fix order) | [`security/findings.md`](security/findings.md); the order and its reasons are in the [README](../README.md#issues-found-and-what-happened-to-them) |
| §4 Testing strategy | [`AGENTS.md`](../AGENTS.md#testing-rules), [`domain/business-rules.md`](domain/business-rules.md) |
| §5 AI-native repository | [`AGENTS.md`](../AGENTS.md), [`CLAUDE.md`](../CLAUDE.md) |
| §6 Tech choices | [ADR-0006](adr/0006-tech-stack.md) |

The remaining sections keep their numbers, so references such as "§7" stay valid. If the plan changes, edit this file and the affected ADR in the same commit.

## 0. Agreed scope

- **TypeScript**, strict mode.
- Levels 0–3 are delivered in full:
  - Level 0: core requirements.
  - Level 1: audit trail.
  - Level 2: health and logging, CI, last year's bonus.
  - Level 3: the documentation-only extensions (OIDC, Kubernetes/AWS, the playbook).
- Business decisions D1–D6 are resolved in [`requirements.md`](requirements.md#resolved-decisions).
- **PG→MySQL.** The app runs on MySQL. The code stays able to run on PostgreSQL, and the integration suite runs on both (§2, ADR-0007).
- **Domain boundaries** must let any module be extracted into a microservice later.
- **AI-native repo:** documentation, specs, rules, agents and skills are first-class deliverables.

## 2. PG→MySQL: how the plan changed

The approved plan was a staged dual-write migration ([ADR-0002](adr/0002-staged-pg-to-mysql-migration.md)): write to both databases through a transactional outbox, choose the read database with a flag, compare reads, reconcile, then flip the primary behind a write pause, in six phases with Compose presets.

[ADR-0007](adr/0007-direct-mysql-cutover.md) cut it before the replication (M6) was built. The assignment has no production data to migrate, and a half-built mode that wrote to one database and read from the other lost writes. What replaced it:
- **MySQL is the database.** `docker compose up` starts the app and a seeded MySQL, nothing else.
- **The code stays dual-dialect, in the test suite only.** Paired migrations, a schema parity test and every integration suite run on MySQL 8.4 and PostgreSQL 16 in one run. That is the evidence the port is clean; the dialect differences are in the [port map](migration/port-map.md).
- **Kept from the design because it pays off on its own:** application-generated UUIDv7 IDs and UTC millisecond timestamps (ADR-0005), and READ COMMITTED transactions on both databases.
- **Removed:** the outbox, the migration flags and their config rule (V11), the phase presets, `WRITES_PAUSED` maintenance mode, and the PostgreSQL service in Compose and CI ([ADR-0007 amendment](adr/0007-direct-mysql-cutover.md#amendment-2026-12-11)). SPEC-012, 013, 014 and 016 are [archived](archive/specs/).

How a migration with real data would run (change data capture, reconciliation, a read switch, then a writer flip) is in ADR-0007.

## 7. Milestones (each is a reviewable set of commits)

| # | Milestone | Done when |
|---|---|---|
| M0 | Repo bootstrap: `git init`, **first commit = the original prototype as-is (without `.env`)**, so reviewers can diff every change. Requirements, findings, plan and ADRs follow. | ✅ Done |
| M1 | AI workspace & docs skeleton: AGENTS.md/CLAUDE.md, `.claude/*`, ADRs, specs for BR1–BR6, auth, the audit trail and the migration | ✅ Done (specs SPEC-001..017 approved) |
| M2 | TS tooling: tsconfig strict, ESLint + boundaries, Prettier, Vitest, Dockerfile, compose skeleton | ✅ Done (SPEC-001 implemented) |
| M3 | Platform: config + flags, logger, errors, Express 5 app, middlewares, health | ✅ Done (SPEC-002, SPEC-003 implemented) |
| M4 | DB layer: pools, migrator, migrations for both dialects, seeds (2025 + 2026), parity test | ✅ Done (SPEC-004, SPEC-005 implemented) |
| M5 | Modules: auth (stub), organization, bonus (rules, lock, version, history), payroll | ✅ Done (SPEC-006..011 implemented; BR1–BR6 green on both dialects) |
| M6 | ~~Dual-write: outbox, replicator, read router, shadow reads, backfill/reconcile CLIs, phase presets~~ | ✂️ Cut (ADR-0007): the assignment has no data to migrate; the design stays documented |
| M7 | Frontend hardening + last year's bonus column | ✅ Done (SPEC-015 implemented; browser-checked) |
| M8 | Ops: structured logs, `/metrics`, CI pipeline with scans | ✅ CI done (SPEC-017): every job passes in `npm run ci:local`; the GitHub run follows the push. `/metrics` withdrawn (ADR-0007) |
| M9 | Docs: README, security findings (fixed/remaining), migration runbook, Kubernetes/AWS, OIDC design, prototype playbook (E7), AI usage | Clean clone → `docker compose up` → smoke test passes |

**Execution order** (after the assignment-fit assessment, ADR-0007): **M7 → M9a → push to a public repository → M8 (CI, without metrics) → M9b.**

- M9a is the README with every section the assignment requires: setup, tests, issues fixed and remaining, decisions, AI usage. ✅ Done; every link, test ID and figure in it was checked against the repository.
- M9b covers the remaining written extensions (Kubernetes/AWS, the playbook for the next prototypes).
- M6 is cut. M8's metrics part (SPEC-016) is withdrawn; E4 is met by structured logs and health checks.
- **What actually happened:** M7, M9a and M8 are done, in that order. M9b (E6, E7) is written. The repository is public on GitHub, and the CI workflow passed there on its first run.
- **After M9:** maintenance changes still get a spec first. Their milestone is `Post-M9` (SPEC-018).

## 8. Resolved defaults

1. **Location:** the repo lives in `bonus-review-tool/`. The original `bonus-tool-final-v4/` is kept untouched as a reference.
2. **Remote:** local git only during development. The public GitHub repository is created **at the very end**, once the owner approves it.
3. **Commit identity:** set per repository (`git config --local`), not inherited from the global config.
4. **Docker Compose:** the app and a seeded MySQL only (ADR-0007). PostgreSQL runs only in the integration suite. The app is published on `127.0.0.1` only (`APP_PORT` overrides the port).
5. **Specs:** plain-markdown atomic specs in `docs/specs/`, with no spec tooling to lock into.
6. **Identifiers:** UUIDv7 generated by the application ([ADR-0005](adr/0005-uuidv7-identifiers.md)).
7. **Data access:** Kysely for queries; plain SQL files for migrations, one folder per dialect ([ADR-0006](adr/0006-tech-stack.md)).
8. **Language:** all documentation, code and commit messages are in English.
