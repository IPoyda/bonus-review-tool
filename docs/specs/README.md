# Specs

A spec describes **one increment that fits in a single pull request**. It holds only:
- contracts: types, interfaces, endpoints and schemas;
- acceptance criteria.

It contains no implementation code. Specs are written and reviewed **before** the code. Code and tests refer to specs by ID (`SPEC-008`) and to criteria by `AC-008.3`.

## Rules

- **Size.** At most 150 lines. If a spec grows past that, split it.
- **Structure.** Exactly four sections, in the [`_template.md`](_template.md) order:
  1. Context & Objective
  2. Contracts / Interface
  3. Success Criteria
  4. Next Immediate Step
- **Success criteria.** 3–5 checkable items, each traceable to a test.
- **Lifecycle.** `Draft` → `Approved` (reviewed, ready to build) → `Implemented` (merged, criteria proven by tests), or `Withdrawn` (with the ADR that explains why). Withdrawn specs move to [`../archive/specs/`](../archive/specs/) and keep their number. If the contract changes after approval, update the spec in the same PR as the code.
- **Links, not copies.** Specs link to rules (BR*, D*), findings (S*, C*, P*) and ADRs; they do not restate them.

## Index

| Spec | Title | Milestone | Covers | Status |
|---|---|---|---|---|
| [001](SPEC-001-tooling-and-containers.md) | Tooling, container and Compose skeleton | M2 | R1, R3, P1–P3 | Implemented |
| [002](SPEC-002-configuration-and-flags.md) | Configuration and feature flags | M3 | S6, ADR-0003, ADR-0007 | Implemented |
| [003](SPEC-003-http-platform.md) | HTTP platform: middleware chain, errors, logging, health | M3 | S7–S11, S13, E4 | Implemented |
| [004](SPEC-004-schema-migrations-seeds.md) | Schema, migrations and seeds (both dialects) | M4 | R2, P6, ADR-0005 | Implemented |
| [005](SPEC-005-database-access.md) | Database access, transactions, repository contract tests | M4 | R5, ADR-0007 | Implemented |
| [006](SPEC-006-auth-dev-login.md) | Auth: users, dev login, session, authenticate | M5 | S1, S5, ADR-0003 | Implemented |
| [007](SPEC-007-organization-directory.md) | Organization directory | M5 | BR4, BR6 | Implemented |
| [008](SPEC-008-save-allocation.md) | Bonus: save allocation | M5 | BR1–BR4, BR6, D1, D2, C1–C3, E1 | Implemented |
| [009](SPEC-009-approve-allocation.md) | Bonus: approve allocation | M5 | BR5, D3, D6, C5, E1 | Implemented |
| [010](SPEC-010-review-sheet-and-history.md) | Bonus: review sheet, budgets, history, last year | M5 | BR4, BR6, S3, E1, E5 | Implemented |
| [011](SPEC-011-payroll-export.md) | Payroll CSV export | M5 | D4, S12, BR6 | Implemented |
| [012](../archive/specs/SPEC-012-outbox-replication.md) | Outbox and mirror replication | M6 | ADR-0002 | Withdrawn (ADR-0007), archived |
| [013](../archive/specs/SPEC-013-read-routing-and-shadow-reads.md) | Read routing, shadow reads, write pause | M6 | ADR-0002 | Withdrawn (ADR-0007), archived |
| [014](../archive/specs/SPEC-014-backfill-reconcile-and-phases.md) | Backfill, reconciliation, phase presets | M6 | ADR-0002, R3 | Withdrawn (ADR-0007), archived |
| [015](SPEC-015-frontend-hardening.md) | Frontend hardening | M7 | S4, C7, E5 | Implemented |
| [016](../archive/specs/SPEC-016-metrics.md) | Metrics | M8 | E4 | Withdrawn (ADR-0007), archived |
| [017](SPEC-017-ci-and-supply-chain.md) | CI pipeline and supply chain | M8 | E3, R5, P3, S13 | Implemented |
| [018](SPEC-018-named-service-and-controller-types.md) | Named service and controller types | Post-M9 | ADR-0001, ADR-0008 | Implemented |

## Shared contracts

Types used by more than one spec are defined once here. Their code lives in `src/shared/`.

```ts
type Brand<T, B extends string> = T & { readonly __brand: Readonly<Record<B, true>> };  // brands nest: a UserId is a Uuid
type Uuid = Brand<string, 'Uuid'>;                       // UUIDv7, lower-case, ADR-0005
function parseUuid(value: unknown): Uuid | null;         // request input → canonical lower case, else null (AC-005.5)
type UserId = Brand<Uuid, 'UserId'>;      type TeamId = Brand<Uuid, 'TeamId'>;
type EmployeeId = Brand<Uuid, 'EmployeeId'>; type AllocationId = Brand<Uuid, 'AllocationId'>;
type CycleId = Brand<string, 'CycleId'>;                 // natural key, e.g. '2026'

type Cents = Brand<number, 'Cents'>;                     // safe integer, ADR-0004
interface Money { readonly cents: Cents }                // immutable value object

type Role = 'manager' | 'people';
interface Principal { readonly userId: UserId; readonly email: string; readonly role: Role }

type AllocationStatus = 'pending' | 'approved';
type Dialect = 'postgres' | 'mysql';

// Every error response body (SPEC-003). Never contains stack traces, SQL or salary data.
interface ErrorBody { error: { code: ErrorCode; message: string; requestId: string; details?: unknown } }
type ErrorCode =
  | 'VALIDATION_FAILED' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE' | 'UNSUPPORTED_MEDIA_TYPE'                      // 413, 415
  | 'VERSION_CONFLICT' | 'ALREADY_APPROVED' | 'CYCLE_CLOSED'          // 409
  | 'BONUS_EXCEEDS_SALARY_CAP' | 'TEAM_BUDGET_EXCEEDED'              // 422 (BR1, BR2)
  | 'INTERNAL';                                                      // 500
```

Money crosses the HTTP boundary as follows (ADR-0004):
- **Requests** accept a JSON number or a decimal string. The value is validated on its canonical string form (`String(value)`) against `^(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?$`, then converted with `decimalToCents`. No float arithmetic such as `* 100` or `Math.round` is ever done: `0.29 * 100` is `28.999…`, and `Math.round(1.005 * 100)` is `100`.
- **Responses** return JSON numbers with at most 2 decimal places, computed from cents.
