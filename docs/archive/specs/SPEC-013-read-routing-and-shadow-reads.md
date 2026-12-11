# SPEC-013: Read routing, shadow reads, write pause

- **Status:** Withdrawn by [ADR-0007](../../adr/0007-direct-mysql-cutover.md): the dual-write migration was cut. Archived as a design record: nothing described here exists in the code.
- **Milestone:** M6
- **Covers:** ADR-0002 (`DB_READ_FROM`, `DB_SHADOW_READS`, `WRITES_PAUSED`, invariant 2)
- **Depends on:** SPEC-002, SPEC-005, SPEC-012

## 1. Context & Objective

This spec implements the three runtime controls of the staged migration:
- `DB_READ_FROM` selects the database that serves reads;
- `DB_SHADOW_READS` re-runs a sample of reads on the other database and reports differences, which gives evidence of parity before the switch;
- `WRITES_PAUSED` stops writes during a primary flip.

Reads inside a write transaction always use the primary, whatever the flags say (invariant 2).

## 2. Contracts / Interface

```ts
// src/db/routing/read-router.ts
interface ReadRouter {
  forRead(): DatabaseHandle;                                  // registry handle for DB_READ_FROM
  shadow(): DatabaseHandle | null;                            // the other handle, when shadow reads are enabled
}

// src/db/routing/shadow.ts: wraps a read-only repository call
interface ShadowReader {
  read<T>(name: ShadowQueryName, run: (db: Executor) => Promise<T>, normalize: (result: T) => unknown): Promise<T>;
}
type ShadowQueryName = 'reviewSheet.rows' | 'reviewSheet.budgets' | 'allocation.history' | 'payroll.approved';
```

**ShadowReader behaviour:**
1. Run `run(forRead().db)` and return its result to the caller. The response never waits for step 2.
2. With probability `DB_SHADOW_SAMPLE_RATE`, after the response is sent, run `run(shadow().db)`, normalise both results, and compare them with a deep, order-sensitive equality.
3. If they differ, increment the metric `shadow_read_mismatch_total{query}` and log at `warn`: `{ query, requestId, differingIds: Uuid[] }`. **Never log values.**
4. If the shadow query itself fails, increment `shadow_read_error_total{query}`. The user is never affected.

**Normalisation** reuses the reconciliation normaliser (SPEC-014):
- money → cents strings;
- timestamps → ISO-8601 with milliseconds;
- UUIDs → lower case;
- rows sorted by `id` when the query does not guarantee an order.

**Write pause** (`src/middlewares/api-write-guards.ts`; the middleware landed early, with SPEC-003). When `WRITES_PAUSED=true`, every non-`GET`/`HEAD` request under `/api/**`, except `/api/auth/**`, returns `503 WRITES_PAUSED` with `Retry-After: 60`. Reads keep working. As a second line of defence, `UnitOfWork.run` refuses to open a write transaction while writes are paused (SPEC-005), so no code path can write, whatever its HTTP method. The one exception is `UnitOfWork.runSessionRevocation`, used only by auth for logout and lock-out, so that revoking a session is never blocked.

**Wiring rule.** Repositories never choose a database themselves:
- read methods receive `forRead().db`, or a transaction;
- **exception:** security-critical reads use the primary, for example the session principal in `authenticate` (ADR-0002 addendum);
- write methods receive only `Transaction<DB>` from `UnitOfWork`, which is always the primary;
- a lint rule forbids importing `DatabaseRegistry` in `src/modules/**`; modules receive executors through their services.

## 3. Success Criteria

- [ ] **AC-013.1** With `DB_READ_FROM=mysql`, a row inserted directly into MySQL only is visible in the review sheet. With `DB_READ_FROM=postgres`, it is not. This proves the reads are routed.
- [ ] **AC-013.2** With `DB_READ_FROM` pointing at the mirror (phase 3), a save's BR2 check still sees the primary's totals: a row inserted only into the primary pushes the team over budget, and the save returns 422 (invariant 2).
- [ ] **AC-013.3** With shadow reads on and a value tampered in the shadow database, `shadow_read_mismatch_total` increments, and the warning log contains the differing ID but no amount, salary or name. The user's response is unchanged.
- [ ] **AC-013.4** With `WRITES_PAUSED=true`, a save and an approve return 503 `WRITES_PAUSED` with `Retry-After`, while `GET /api/review-sheet`, login and logout keep working.

## 4. Next Immediate Step

Write `ReadRouter` and the routing test for AC-013.1, using the two-database Testcontainers harness.
