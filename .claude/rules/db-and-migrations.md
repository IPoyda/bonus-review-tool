---
paths:
  - "migrations/**"
  - "src/db/**"
  - "src/modules/**/repositories/**"
  - "src/cli/**"
---

# Database, dialects and migrations

The application runs on **MySQL**, and the same code must keep running on **PostgreSQL** (ADR-0007): every integration suite runs on both. Every change here must keep the two equivalent.

## Migrations

- **Always paired.** `migrations/postgres/NNNN_name.sql` and `migrations/mysql/NNNN_name.sql` carry the same number and the same meaning. Use `/add-migration`.
- **Committed migrations are immutable.** The guard hook blocks edits to them. Write a new migration instead.
- **In MySQL:**
  - foreign keys are declared at **table level** (inline `REFERENCES` is silently ignored);
  - tables are `ENGINE=InnoDB`, `utf8mb4`, `utf8mb4_0900_as_ci` (accent-sensitive; `_ai_ci` breaks parity with PostgreSQL);
  - **one DDL statement per file**, in both dialects, because MySQL DDL commits implicitly;
  - UUID columns are `CHAR(36) CHARACTER SET ascii COLLATE ascii_bin`.
- **No database defaults** for any column; the application writes every value. No `AUTO_INCREMENT` or `SERIAL`. No foreign keys across modules, except the three `bonus` → `organization` keys of the ADR-0001 amendment (`ON DELETE RESTRICT`).
- **A foreign-key column needs an index that starts with it.** Otherwise MySQL silently creates one named after the constraint, which PostgreSQL does not (see the port map).
- **No DB upserts** (`ON DUPLICATE KEY UPDATE` fires on any unique key). SELECT, then INSERT or UPDATE by id. A collision on another unique key must surface as an error.
- **After a schema change,** update `src/db/types.ts` and make sure the schema parity test (AC-004.2) still passes.

## Queries and repositories

- **Dialect differences live only in `src/db/dialect.ts`.** That covers case-insensitive search and anything else listed in `docs/migration/port-map.md`. Repositories call these helpers; they do not branch on the dialect themselves.
- **Driver values become domain values only in `src/db/mappers.ts`:**
  - `DECIMAL` → `decimalToCents`;
  - timestamps → `toUtcMs`.
- Never use `+`, `*` or comparisons on raw driver values. That is how C1 happened.
- **Writes** take a transaction from `UnitOfWork.run`: always READ COMMITTED (both databases behave the same after a lock). Repositories receive a `ModuleExecutor<…Tables>` (`scopeTo`). Lint lets a module import only its own table types from `db/types` (`TABLE_OWNERS` in `eslint.config.js`), so its queries are typed against its own tables. `scopeTo` is a cast: never hand-write another module's table type to get around this.
- **Database errors** are classified with `classifyDbError` / `violatedConstraint` (`src/db/errors.ts`); map them to the API contract in services, never by parsing messages yourself. **Reads** take an `Executor` supplied by the service.
- Rules that read before they write (BR2) lock the `team_budgets` row with `forUpdate()` inside the transaction.

## Tests

Every repository gets a contract suite wrapped in `describeOnBothDialects`. A query that has only been tested on one database is untested.
