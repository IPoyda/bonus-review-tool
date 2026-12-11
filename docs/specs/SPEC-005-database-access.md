# SPEC-005: Database access, transactions, repository contract tests

- **Status:** Implemented
- **Milestone:** M4
- **Covers:** R5, S2, ADR-0004, ADR-0006, ADR-0007
- **Depends on:** SPEC-004

## 1. Context & Objective

Repositories must behave identically on PostgreSQL and MySQL. They must never build SQL from strings (S2), and they must never do arithmetic on decimal values returned by a driver (C1).

This increment adds typed database handles (Kysely), a unit of work, the dialect helpers for the few constructs that differ, and a test harness. The harness runs **every repository contract suite against both databases** in containers, which satisfies "at least one test against MySQL" (R5) as a matter of course.

## 2. Contracts / Interface

```ts
// src/db/types.ts: hand-written Kysely schema, kept in sync with migrations (parity test, SPEC-004)
interface DB { users: UsersTable; teams: TeamsTable; employees: EmployeesTable; cycles: CyclesTable;
  team_budgets: TeamBudgetsTable; allocations: AllocationsTable; allocation_history: AllocationHistoryTable;
  export_log: ExportLogTable }

interface DatabaseHandle { readonly dialect: Dialect; readonly db: Kysely<DB>; readonly helpers: DialectHelpers; close(): Promise<void> }
// Driver settings (identical semantics on both sides):
//   mysql2: timezone 'Z', charset 'utf8mb4', decimalNumbers false, supportBigNumbers + bigNumberStrings true
//           (BIGINT/COUNT as strings, like pg's int8), multipleStatements false. Connection options such as
//           allowPublicKeyRetrieval come from the URL query (local stacks only; production uses TLS, SPEC-002 V9)
//   pg:     session TimeZone 'UTC'; NUMERIC stays a string (no custom type parser)
type Executor = Kysely<DB> | Transaction<DB>;

// The app runs on one database (ADR-0007): main.ts opens one handle for DB_DIALECT.

// The only way to open a write transaction. Always at
// READ COMMITTED on both databases (MySQL defaults to REPEATABLE READ: stale reads after a lock and
// gap-lock deadlocks).
interface UnitOfWork {
  run<T>(work: (trx: Transaction<DB>) => Promise<T>): Promise<T>;
}

// Table ownership is enforced by types (ADR-0001): each module sees only its own tables.
type BonusTables = Pick<DB, 'cycles' | 'team_budgets' | 'allocations' | 'allocation_history'>;   // likewise AuthTables, OrganizationTables, PayrollTables
type ModuleExecutor<Tables> = Kysely<Tables> | Transaction<Tables>;   // repositories accept only their module's executor
function scopeTo<Tables>(executor: Executor): ModuleExecutor<Tables>;   // narrowing at the composition root / in services

// src/db/errors.ts: dialect-neutral error classification (services map these to the API contract)
type DbErrorKind = 'unique_violation' | 'foreign_key_violation' | 'check_violation' | 'not_null_violation' | 'deadlock' | 'lock_timeout' | 'other';
function classifyDbError(error: unknown): DbErrorKind;
function violatedConstraint(error: unknown): string | undefined;   // the constraint name, never a value

// src/db/dialect.ts: every dialect difference lives here, nowhere else. Bound to a handle as `handle.helpers`.
interface DialectHelpers {
  containsInsensitive(column: string, term: string): Expression<SqlBool>;   // escapes % _ ! with ESCAPE '!'; backslash is literal
}
// No dialect upsert primitive on purpose. MySQL `ON DUPLICATE KEY UPDATE` fires on ANY unique key: an
// upsert by id that collides on another unique key silently updates a different row, where PostgreSQL
// `ON CONFLICT (id)` raises an error. Writers therefore SELECT (FOR UPDATE where needed), then INSERT or
// UPDATE explicitly by id. A unique violation on any other key is an error, never a silent overwrite.
// src/db/mappers.ts: the only place where driver values become domain values
function decimalToCents(value: string): Cents;    // exact string parsing; throws on more than 2 decimals or non-numeric
function centsToDecimal(cents: Cents): string;   // "12300.50"
function toUtcMs(date: Date | string): Date;     // truncates to milliseconds
```

**Repository conventions:**
- Each module's repository is an interface (`*.repository.ts`) plus one Kysely implementation, which takes an `Executor`.
- Write methods take a transaction from the unit of work. Read methods take an executor for the database (or the transaction, inside a unit of work).
- `sql` template literals are allowed only with bound parameters. `sql.raw` and `sql.lit` are banned by lint outside `src/db/`.

**Contract test harness** (`test/helpers/databases.ts`):

```ts
// Starts mysql:8.4 and postgres:16 once per test run (Testcontainers), migrates, and truncates between tests.
function describeOnBothDialects(name: string, suite: (ctx: () => DatabaseHandle) => void): void;
```

## 3. Success Criteria

- [x] **AC-005.1** `decimalToCents` and `centsToDecimal` round-trip `0`, `0.01`, `12300.5`, `9999999999.99`. They reject `"1e3"`, `"1.234"`, `""` and `"abc"`. Unit tests cover every case.
- [x] **AC-005.2** A sample repository contract suite, run with `describeOnBothDialects`, passes on MySQL and PostgreSQL. It covers:
  - insert-or-update by id;
  - a unique-key collision on a non-id key, which raises an error in **both** databases;
  - case-insensitive, accent-sensitive search with `%`, `_` and `'` in the term, which returns only literal matches;
  - a `DATETIME`/`timestamptz` round trip that returns the same UTC instant when the test process runs with `TZ=Europe/Berlin`.
- [x] **AC-005.3** In both dialects, `UnitOfWork.run` rolls back every write when the callback throws, and a row locked with `forUpdate()` blocks a second transaction until the first one commits. The second check is a timing test with two connections.
- [x] **AC-005.4** Lint fails on `sql.raw`, `sql.lit` or string-concatenated SQL in `src/modules/**`, and on importing `pg` or `mysql2` there (`test/unit/tooling/sql-safety.test.ts`).
- [x] **AC-005.5** An ID read from a request means the same record on both databases (added after the ID audit; see the port map). `parseUuid` accepts the 8-4-4-4-12 form in any letter case and returns it in lower case. Any other form (braces, no hyphens, a URN, whitespace) is unknown before a query runs: 404 for a resource, 401 at login, never 500, nothing written.

## 4. Next Immediate Step

Done. The harness is `test/integration/global-setup.ts` (one MySQL and one PostgreSQL container per run, pinned to the Compose images, real migrations) plus `test/helpers/databases.ts`. Integration tests run with `TZ=Europe/Berlin`.
