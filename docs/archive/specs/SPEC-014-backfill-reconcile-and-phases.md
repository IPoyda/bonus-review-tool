# SPEC-014: Backfill, reconciliation, phase presets

- **Status:** Withdrawn by [ADR-0007](../../adr/0007-direct-mysql-cutover.md): the dual-write migration was cut. Archived as a design record: nothing described here exists in the code.
- **Milestone:** M6
- **Covers:** ADR-0002 (backfill, go/no-go gate, phases 0–5), R3
- **Depends on:** SPEC-004, SPEC-012, SPEC-013

## 1. Context & Objective

Moving between migration phases needs two tools:
- a way to populate a new mirror from the primary (**backfill**);
- objective evidence that the two databases hold the same data (**reconciliation**).

This increment adds both as CLIs. It also adds env presets for each phase, so any phase can be started with Compose and exercised in CI. Reconciliation reports differences **by ID only**, because the data is salary data.

## 2. Contracts / Interface

**CLIs** (`src/cli/*.ts`, run through `npm run …`, exit codes are part of the contract):

```
db:backfill   --from <postgres|mysql> --to <postgres|mysql> [--tables t1,t2] [--batch-size 500] [--dry-run]
db:reconcile  [--tables t1,t2] [--format text|json]
```

| CLI | Exit 0 | Exit 1 | Exit 2 |
|---|---|---|---|
| `db:backfill` | All rows copied (idempotent insert-or-update by `id`, resumable by keyset on `id`) | A batch failed (stops; reports the last committed `id`) | Invalid arguments or flags |
| `db:reconcile` | The databases match | Differences found | Invalid arguments, or a database is unreachable |

```ts
// src/db/replication/reconcile.ts
interface TableReport {
  table: string; countA: number; countB: number;
  missingInB: Uuid[]; missingInA: Uuid[]; mismatched: Uuid[];   // capped at 100 IDs per list, plus totals
}
interface ReconcileReport { a: Dialect; b: Dialect; tables: TableReport[]; clean: boolean; durationMs: number }

// Shared with shadow reads (SPEC-013)
function normalizeRow(table: string, row: Record<string, unknown>): Record<string, string | null>;
function rowChecksum(normalized: Record<string, string | null>): string;      // sha256 of canonical JSON
```

**Tables covered.** `users`, `teams`, `employees`, `cycles`, `team_budgets`, `allocations`, `allocation_history`, `export_log`. The `outbox` and `schema_migrations` tables are excluded.

**Order.** Backfill copies tables in FK order: reference data first, then allocations, then history.

**Phase presets.** `env/phase-0.env` … `env/phase-5.env` contain only the flag variables (`DB_PRIMARY`, `DB_MIRROR`, `DB_READ_FROM`, `DB_SHADOW_READS`, `WRITES_PAUSED`), with the values from the ADR-0002 table. In `docker-compose.yml`, the `app` service interpolates those variables in `environment:`, with defaults (e.g. `DB_PRIMARY: ${DB_PRIMARY:-mysql}`). The defaults are phase 5 until this spec is implemented, and phase 4 from then on:

```
docker compose up                                   # phase 4 once M6 lands: MySQL primary + reads, PostgreSQL mirror
docker compose --env-file env/phase-1.env up        # any other phase: the preset overrides the defaults
```

**Runbook hook.** `docs/runbooks/db-migration.md` (M9) refers to these commands for every phase transition. Reconciliation must be clean before entering phases 3 and 4.

## 3. Success Criteria

- [ ] **AC-014.1** After seeding only PostgreSQL, `db:backfill --from postgres --to mysql` followed by `db:reconcile` exits 0. Running the backfill again changes nothing.
- [ ] **AC-014.2** After one MySQL row is deleted and another has its amount changed, `db:reconcile` exits 1. The JSON report lists exactly those IDs under `missingInB` and `mismatched`, and no amounts or names.
- [ ] **AC-014.3** Backfill interrupted after the first batch, then rerun, completes with a clean reconciliation. This proves it is resumable.
- [ ] **AC-014.0** When this spec is implemented, the `docker-compose.yml` defaults switch from phase 5 to phase 4, and `env/phase-4.env`, `README.md` and `docs/plan.md` say so.
- [ ] **AC-014.4** For every phase preset, `docker compose --env-file env/phase-N.env up --wait` becomes healthy, and a smoke test (log in, save, read the review sheet) passes. In CI this runs as a matrix (SPEC-017).

## 4. Next Immediate Step

Write `normalizeRow` and `rowChecksum` with unit tests covering money, timestamp and UUID normalisation for both dialects' driver outputs.
