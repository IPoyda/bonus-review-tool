# SPEC-012: Outbox and mirror replication

- **Status:** Withdrawn by [ADR-0007](../../adr/0007-direct-mysql-cutover.md): the dual-write migration was cut. Archived as a design record: nothing described here exists in the code.
- **Milestone:** M6 (cut)
- **Covers:** ADR-0002 (write path, invariants 1, 3, 4)
- **Depends on:** SPEC-004, SPEC-005

## 1. Context & Objective

While the migration runs (phases 1–4), every business write must also reach the mirror database. Two databases cannot be written atomically, so the primary transaction records a full snapshot of each changed row in `outbox`.

A replicator applies those snapshots to the mirror:
- right after commit (fast path);
- or later, from a background worker, with retries and dead-lettering.

Mirror writes are idempotent writes by ID (select, then insert or update; never a DB upsert). They never move a row backwards in `version`, so retries and out-of-order delivery are safe.

## 2. Contracts / Interface

```ts
// src/db/replication/types.ts
type ReplicatedTable = 'allocations' | 'allocation_history' | 'export_log' | 'users';   // every table the app writes
interface OutboxEvent {
  readonly id: Uuid;                       // UUIDv7, so ordering by id = ordering by creation time
  readonly aggregateType: ReplicatedTable;
  readonly aggregateId: Uuid;              // the row's primary key
  readonly payload: Readonly<Record<string, string | number | null>>;  // the full row; money as decimal string, time as ISO-8601
  readonly createdAt: Date;
}

// Called by services inside UnitOfWork.run. Does nothing when no mirror is configured.
interface OutboxWriter { append(trx: Transaction<DB>, events: readonly NewOutboxEvent[]): Promise<readonly Uuid[]> }

interface Replicator {
  applyNow(eventIds: readonly Uuid[]): Promise<void>;                 // fast path; never throws, bounded by MIRROR_TIMEOUT_MS
  drain(opts?: { batchSize?: number }): Promise<DrainResult>;         // worker and CLI; FIFO by id
  start(): void; stop(): Promise<void>;                               // background loop every OUTBOX_POLL_MS
}
interface DrainResult { applied: number; failed: number; deadLettered: number; remaining: number }

// One applier per table; must be idempotent
interface MirrorApplier { readonly table: ReplicatedTable; apply(mirror: Executor, event: OutboxEvent): Promise<void> }
```

**Apply semantics on the mirror:**

| Table | Operation |
|---|---|
| `allocations` | In one mirror transaction: `SELECT … FOR UPDATE` by `id`. If no row exists, INSERT. If one exists, UPDATE by `id` **only if** `incoming.version >= stored.version`; otherwise do nothing. No DB upsert (SPEC-005). |
| `users` | Same as `allocations`, ordered by `session_version`. |
| `allocation_history`, `export_log` | SELECT by `id`. If absent, INSERT; if present, do nothing. These tables are immutable. |

A unique violation on any other key (for example, the mirror holds a **different** id for the same `employee_id` and `cycle_id`) means the stores have diverged. It fails the event, which is retried and then dead-lettered. It is never resolved by overwriting.

**Failure handling:**
- Each failure increments `attempts`, sets `next_attempt_at = now + min(2^attempts s, 5 min)`, and stores a sanitised `last_error`: error code and class only, never row values.
- When `attempts >= OUTBOX_MAX_ATTEMPTS`, the event is dead-lettered (`dead_lettered_at`), and the drain stops for that aggregate.
- A circuit breaker opens after 5 consecutive fast-path failures and closes again after 30 s. While it is open, `applyNow` returns immediately and leaves the work to the worker.
- The request path never waits longer than `MIRROR_TIMEOUT_MS` for the mirror, and never fails because of it.

**Ordering.** Events for one aggregate are applied in `id` order. A later event is never applied while an earlier event for the same aggregate is still unapplied.

**Scope.** Every table the application writes is replicated. Reference data the application never writes (`teams`, `employees`, `cycles`, `team_budgets`) is seeded into both databases and covered by backfill and reconciliation (SPEC-014). Operator changes to it follow the runbook on both stores (ADR-0002 addendum).

## 3. Success Criteria

- [ ] **AC-012.1** In phase 1 (primary PostgreSQL, mirror MySQL), a save followed by an approve leaves byte-identical `allocations` and `allocation_history` rows in both databases, compared through the reconciliation normaliser.
- [ ] **AC-012.2** With the mirror container paused, a save still returns 200 within `MIRROR_TIMEOUT_MS` plus 200 ms, and its event stays pending. After the mirror is unpaused, `drain()` applies it, and the two databases converge.
- [ ] **AC-012.3** Applying the same event twice, or an old version after a newer one, leaves the mirror unchanged (idempotency and monotonic version). An event whose row collides with a **different** id on `(employee_id, cycle_id)` fails in both dialects and leaves the existing mirror row untouched.
- [ ] **AC-012.4** An event that always fails is dead-lettered after `OUTBOX_MAX_ATTEMPTS`, later events for the same aggregate are held, and its `last_error` contains no amount, salary or justification.
- [ ] **AC-012.5** With `DB_MIRROR=none`, no outbox rows are written and no replication code runs.

## 4. Next Immediate Step

Write `MirrorApplier` for `allocations` with its idempotency and monotonic-version contract tests (AC-012.3) on both dialects.
