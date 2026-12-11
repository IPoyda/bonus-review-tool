# Runbook: database migrations

Operator procedures for schema migrations. How a move between databases with real data would run is described in [ADR-0007](../adr/0007-direct-mysql-cutover.md#with-real-data-what-we-would-build).

## Applying migrations

Local stack:

```bash
docker compose run --rm migrate          # migrations + seeds on the Compose database; safe to repeat
```

Against databases reachable from your machine:

```bash
MYSQL_URL=... npm run db:migrate -- --dialect mysql            # add --seed for demo data
MYSQL_URL=... npm run db:migrate -- --dialect mysql --status   # list pending migrations
```

The migrator takes a database-level lock, so two runners never apply the same file twice. It refuses to run at all if an applied file was edited (checksum mismatch). Fix that by restoring the file from git; never by editing `schema_migrations`.

**`0014`–`0016` fail with a foreign-key error** (`23503` on PostgreSQL, `ER_NO_REFERENCED_ROW_2` on MySQL). These migrations add the `bonus` → `organization` keys ([ADR-0001 amendment](../adr/0001-modular-monolith.md#amendment-2026-12-11-foreign-keys-from-bonus-into-organization)) and check every existing row. A failure means a bonus or budget already points at an employee or team that no longer exists. Find those rows:

```sql
SELECT a.id, a.employee_id, a.team_id FROM allocations a
  LEFT JOIN employees e ON e.id = a.employee_id
  LEFT JOIN teams t ON t.id = a.team_id
WHERE e.id IS NULL OR t.id IS NULL;

SELECT b.team_id, b.cycle_id FROM team_budgets b
  LEFT JOIN teams t ON t.id = b.team_id
WHERE t.id IS NULL;
```

Restore the missing employee or team row, or agree with the People team what happens to each bonus, before you rerun `migrate`. Never delete a bonus to make a migration pass.

## Recovering an interrupted MySQL migration

**Why it can happen.** MySQL commits DDL implicitly. The migrator runs one statement per file and records the file in `schema_migrations` only after the statement succeeds. If the process dies in the instant between the two, the change exists but is not recorded. The next run then fails on that file with an error such as `Table 'x' already exists`, `Duplicate key name` or, for a foreign key, `Duplicate foreign key constraint name`.

**Recovery:**
1. Identify the file from the error output (`migrate: mysql failed: …`), for example `0017_create_probe`.
2. Confirm that the object the file creates exists and matches the file. For a table, compare `SHOW CREATE TABLE x` with the SQL file. For a foreign key, compare the `CONSTRAINT` line of `SHOW CREATE TABLE` for the table the file alters.
3. If it matches, record the migration by hand, using the checksum the migrator computes. `npm run db:migrate -- --dialect mysql --status` lists the file as pending, and `sha256sum migrations/mysql/<file>.sql` gives the checksum:
   ```sql
   INSERT INTO schema_migrations (version, name, checksum, applied_at)
   VALUES (17, 'create_probe', '<sha256 of the file>', UTC_TIMESTAMP(3));
   ```
4. If it does **not** match (a partial or foreign object), drop the object and rerun the migrator.
5. Rerun `migrate`. It continues with the next file.

Do this only with the application stopped. Record what you did in the change log.
