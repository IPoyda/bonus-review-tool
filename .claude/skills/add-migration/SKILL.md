---
name: add-migration
description: Create a paired schema migration for PostgreSQL and MySQL with the same number and meaning, update the Kysely DB types, and verify schema parity. Use for any schema change; committed migrations must never be edited.
argument-hint: "<snake_case_name>"
---

Create the paired migration **$ARGUMENTS**, following `.claude/rules/db-and-migrations.md` and `docs/migration/port-map.md`.

1. **Find the next number.** Take the highest `NNNN` across `migrations/postgres/` and `migrations/mysql/` and add 1. Both folders must agree. If they do not, stop and report it.
2. **Write** `migrations/postgres/NNNN_$ARGUMENTS.sql` and `migrations/mysql/NNNN_$ARGUMENTS.sql`, expressing the same change.
   - Forward-only. There are no down migrations: roll back with a new migration.
   - In MySQL:
     - table-level `FOREIGN KEY`;
     - `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci`;
     - exactly one DDL statement per file (MySQL DDL commits implicitly). Split bigger changes into several numbered pairs;
     - UUIDs as `CHAR(36) CHARACTER SET ascii COLLATE ascii_bin`;
     - `DATETIME(3)` for timestamps.
   - In PostgreSQL: `uuid`, `timestamptz(3)`.
   - Both: matching `CHECK` constraints and index names; no column defaults; no cross-module FKs beyond the three in the ADR-0001 amendment. Give every FK column an index that starts with it, or MySQL silently adds one, named after the constraint, that PostgreSQL lacks.
   - **Zero-downtime safety (expand/contract).** Add nullable columns first, and let the application write the values (no DB defaults). Backfill later. Make columns `NOT NULL` or drop them in a later migration. Never rename in place.
3. **Update** `src/db/types.ts` to match. If the change adds a dialect difference, add a row to `docs/migration/port-map.md`.
4. **Verify** with `npm run test:integration -- schema-parity`, then `npm run db:migrate -- --all` against the Compose databases. Report the actual output.
5. **Hand off.** Ask the `migration-reviewer` subagent to review the pair before you commit.
