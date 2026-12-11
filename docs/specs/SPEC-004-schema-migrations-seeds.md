# SPEC-004: Schema, migrations and seeds (both dialects)

- **Status:** Implemented
- **Milestone:** M4
- **Covers:** R2, R3, P6, ADR-0004, ADR-0005, ADR-0007 (both dialects kept)
- **Depends on:** SPEC-001, SPEC-002

## 1. Context & Objective

The prototype's schema is PostgreSQL-only (P6), and it is set up by pasting SQL into Replit (P2).

This increment defines one logical schema, written as two sets of plain-SQL migrations (`migrations/postgres`, `migrations/mysql`) with matching numbers. It also adds a small migrator, run by the Compose `migrate` service, and dialect-neutral seed data for the 2025 and 2026 cycles. Table ownership follows [`architecture.md` §5](../architecture.md#5-data-model-logical).

## 2. Contracts / Interface

**Logical schema.** PostgreSQL types are listed first and MySQL types second, where they differ.

| Table | Columns (all `NOT NULL` unless marked `?`) | Keys and constraints |
|---|---|---|
| `users` | `id uuid / CHAR(36)`, `email VARCHAR(255)`, `display_name VARCHAR(255)`, `role VARCHAR(16)`, `session_version INT`, `created_at` | PK `id`; UNIQUE `email`; CHECK `role IN ('manager','people')` |
| `teams` | `id`, `name VARCHAR(255)`, `manager_user_id CHAR(36)/uuid`, `created_at` | PK; index `manager_user_id` (no FK: different module) |
| `employees` | `id`, `name`, `email`, `title?`, `team_id`, `base_salary DECIMAL(12,2)`, `rating? VARCHAR(32)`, `created_at` | PK; UNIQUE `email`; **table-level** FK `team_id → teams(id)`; CHECK `base_salary > 0` |
| `cycles` | `id VARCHAR(16)`, `status VARCHAR(16)`, `created_at` | PK; CHECK `status IN ('open','closed')` |
| `team_budgets` | `team_id`, `cycle_id`, `budget DECIMAL(12,2)` | PK (`team_id`, `cycle_id`); FK `cycle_id → cycles`; FK `team_id → teams` (AC-004.6); CHECK `budget >= 0` |
| `allocations` | `id`, `employee_id`, `team_id`, `cycle_id`, `amount DECIMAL(12,2)`, `justification VARCHAR(500)`, `status VARCHAR(16)`, `version INT`, `created_by`, `created_at`, `updated_by`, `updated_at`, `approved_by?`, `approved_at?` | PK; UNIQUE (`employee_id`, `cycle_id`); FK `cycle_id → cycles`; FK `employee_id → employees` and `team_id → teams` (AC-004.6); index (`team_id`, `cycle_id`, `status`); CHECK `amount >= 0` (BR3, defence in depth); CHECK `status IN ('pending','approved')` |
| `allocation_history` | `id`, `allocation_id`, `cycle_id`, `employee_id`, `action VARCHAR(16)`, `old_amount?`, `new_amount`, `old_status?`, `new_status`, `old_justification?`, `new_justification`, `actor_user_id`, `occurred_at` | PK; FK `allocation_id → allocations`; index (`allocation_id`, `occurred_at`); CHECK `action IN ('created','updated','approved')` |
| `export_log` | `id`, `cycle_id`, `actor_user_id`, `row_count INT`, `exported_at` | PK; index `exported_at` |
| `schema_migrations` | `version INT`, `name`, `checksum CHAR(64)`, `applied_at` | PK `version` |

**Column conventions:**
- Timestamps are `timestamptz(3)` in PostgreSQL and `DATETIME(3)` in MySQL, always UTC, written by the application with no DB defaults.
- MySQL tables use `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci`: accent-**sensitive** and case-insensitive. This matches the PostgreSQL behaviour we rely on: `ILIKE` is accent-sensitive, and emails are lower-cased by the app. Under `_ai_ci`, `jose@` and `josé@` would collide as UNIQUE values, and searching for `ines` would match `Inês` in MySQL only. UUID columns use `CHARACTER SET ascii COLLATE ascii_bin`.
- No database defaults at all: the application writes every column. That keeps both stores byte-identical.
- Cross-module references to `users` (`*_by`, `*_user_id`) and `export_log.cycle_id` have **no FK** (ADR-0001). `allocations.employee_id`, `allocations.team_id` and `team_budgets.team_id` reference organization's tables with `ON DELETE RESTRICT` ([ADR-0001 amendment](../adr/0001-modular-monolith.md#amendment-2026-12-11-foreign-keys-from-bonus-into-organization)).

**Migrator** (`src/db/migrator.ts`, CLI `dist/cli/migrate.js`):

```ts
interface Migrator {
  status(): Promise<{ applied: MigrationInfo[]; pending: MigrationInfo[] }>;
  up(): Promise<MigrationInfo[]>;   // applies pending files in order; holds a DB-level lock while running
}
interface MigrationInfo { version: number; name: string; checksum: string }
// CLI: migrate [--dialect postgres|mysql | --all] [--seed]
```

Applied migrations are immutable. If an applied file's checksum differs from the one recorded, `up()` fails before running anything.

**One DDL statement per migration file, in both dialects.** MySQL commits DDL implicitly, so a file with several statements cannot be rolled back as a unit. Each single statement is atomic (MySQL 8 atomic DDL), and the migration is recorded only after its statement succeeds. A failure therefore leaves no partial migration, and a re-run resumes at the failed file. In PostgreSQL each file additionally runs in a transaction.

**Files.** 16 numbered pairs. `0001_create_users.sql` … `0013_create_export_log_exported_at_index.sql` hold one `CREATE TABLE` or `CREATE INDEX` each. `0014`–`0016` each add one cross-module foreign key (`ALTER TABLE … ADD CONSTRAINT`). Constraints are named identically in both dialects (`pk_*`, `uq_*`, `fk_*`, `ck_*`). Implementation added defence-in-depth checks beyond the table above: `session_version >= 1`, `version >= 1`, `row_count >= 0`.

**Packaging.** SQL files live in `migrations/{postgres,mysql}/` and are copied into the runtime image (Dockerfile). Seeds are TypeScript in `src/db/seeds/`, compiled with the app (`rootDir` is `src`).

**Seeds** (`src/db/seeds/*.ts`, dialect-neutral, fixed UUIDv7 literals). They are idempotent by **insert-if-absent by id**, never by a DB upsert (see SPEC-005):
- The 4 users from the prototype: 3 managers and `priya.shah@example.com` (role `people`).
- The 3 teams and 10 employees from the prototype.
- Cycles `2025` (closed) and `2026` (open), each with a budget per team.
- The 4 allocations from the prototype for 2026, plus 2025 approved allocations for E5. The `<b>` justification is kept on purpose, as an XSS regression fixture.

## 3. Success Criteria

- [x] **AC-004.1** `migrate --all --seed` on empty MySQL 8.4 and PostgreSQL 16 containers succeeds, from the built Docker image. Running it a second time is a no-op. In MySQL, searching for `ines` does not match `Inês`, and the emails `jose@x` and `josé@x` can coexist, the same as in PostgreSQL.
- [x] **AC-004.2** The parity test compares `information_schema` of both databases (tables, columns, nullability, unique keys, FKs, check constraints) after normalising type names, and finds no differences.
- [x] **AC-004.3** In MySQL, inserting an `employees` row with an unknown `team_id` fails, which proves the FK is enforced. Inserting `amount = -1` into `allocations` fails in both databases.
- [x] **AC-004.4** Editing an applied migration file makes `migrate` exit non-zero with a checksum error, and the schema is left unchanged.
- [x] **AC-004.5** The seed data satisfies BR1 and BR2, checked by a test that evaluates the rules over the seeded rows.
- [x] **AC-004.6** On both databases, the following are rejected as foreign-key violations that name `fk_allocations_employee`, `fk_allocations_team` or `fk_team_budgets_team`, and write nothing:
  - an allocation with an unknown `employee_id` or `team_id`;
  - a budget with an unknown `team_id`;
  - deleting an employee or team that one of them refers to (`ON DELETE RESTRICT`).

  The parity test lists every foreign key with its delete rule, so no key to `users` exists. A control test shows the one dialect difference the keys bring: while a bonus write is open, MySQL blocks an update of the employee row and PostgreSQL does not (port map).

## 4. Next Immediate Step

Done. The parity, semantics, migrator and cross-module reference suites live in `test/integration/db/`. AC-004.6 was added with the ADR-0001 amendment (2026-12-11). AC-004.1 "from the built Docker image" was verified with `docker compose up` and a second `docker compose run --rm migrate` (no-op).
