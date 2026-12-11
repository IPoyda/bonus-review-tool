# SPEC-008: Bonus: save allocation

- **Status:** Implemented
- **Milestone:** M5
- **Covers:** BR1, BR2, BR3, BR4, BR6, D1, D2, D5, C1, C2, C3, C4, C6, E1 (write side)
- **Depends on:** SPEC-006, SPEC-007

## 1. Context & Objective

A manager saves a bonus and a justification for one employee in the open cycle. In the prototype:
- the budget rule was broken by string concatenation (C1) and by a race condition (C2);
- negative amounts were accepted (C3);
- any caller could write for any team (S3).

This increment implements the save as one transaction:
1. lock the team's budget row;
2. check BR1 and BR2 in integer cents;
3. insert or update the allocation by id;
4. append to the audit trail.

Pure rule functions live in `model/` so they can be unit-tested without a database.

## 2. Contracts / Interface

**Endpoint:** `PUT /api/employees/:employeeId/allocation`, for the open cycle.

```ts
// Request (zod): amount follows the money rule in docs/specs/README.md: canonical string form matches
// ^(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?$, so it is ≥ 0 (BR3) with at most 2 decimals. Converted with decimalToCents.
interface SaveAllocationRequest { amount: number | string; justification: string /* trimmed, 1..500 chars */; expectedVersion?: number }
interface AllocationDto {
  id: AllocationId; employeeId: EmployeeId; cycleId: CycleId; amount: number; justification: string;
  status: AllocationStatus; version: number; updatedAt: string /* ISO-8601 UTC */;
}
// 200 AllocationDto. Errors: 400 VALIDATION_FAILED · 401 · 403 FORBIDDEN (People role, D2) · 404 NOT_FOUND
//   (unknown employee, or not in the manager's teams, BR4) · 409 CYCLE_CLOSED | VERSION_CONFLICT
//   · 422 BONUS_EXCEEDS_SALARY_CAP | TEAM_BUDGET_EXCEEDED
```

```ts
// src/modules/bonus/model/rules.ts: pure functions, no I/O
function withinSalaryCap(amount: Money, baseSalary: Money): boolean;          // BR1: amount*100 ≤ salary*15
function withinTeamBudget(othersTotal: Money, amount: Money, budget: Money): boolean;  // BR2, inclusive (D5)

// src/modules/bonus/services/allocation.service.ts
interface AllocationService {
  save(principal: Principal, employeeId: EmployeeId, cmd: SaveAllocationCommand): Promise<AllocationDto>;
}
```

**Transaction steps.** Order matters; everything from step 3 on happens inside `UnitOfWork.run`.

| # | Step |
|---|---|
| 1 | Reject a principal with role `people` (D2). Load the employee through `OrganizationPort`. If the employee is missing or outside `scopeFor(principal)`, return 404. |
| 2 | Load the open cycle; if none exists, return 409 `CYCLE_CLOSED`. |
| 3 | Lock `team_budgets(team_id, cycle_id)` with `SELECT … FOR UPDATE`. |
| 4 | Load the existing allocation for (`employee_id`, `cycle_id`). If `expectedVersion` is given and differs, return 409 `VERSION_CONFLICT`. |
| 5 | Check BR1 against the base salary, then BR2 with `othersTotal` = the sum of `pending` and `approved` amounts in the team and cycle, **excluding** this employee's allocation. |
| 6 | If the request matches the stored allocation (same amount and same justification), return it unchanged, **whatever its status**: no new version, no history row. An approved bonus stays approved (D1). |
| 7 | Write explicitly. There is **no DB upsert** (SPEC-005). With no existing row, INSERT with a new UUIDv7, `version 1`, status `pending`. Otherwise UPDATE by `id`: `version + 1`, status `pending` (D1), `updated_by` and `updated_at`. `team_id` is copied from the employee. The team lock from step 3 serialises concurrent creates for the same employee. |
| 8 | Insert an `allocation_history` row (`created` or `updated`, old/new amount, status and justification, actor, time); commit. |

## 3. Success Criteria

- [x] **AC-008.1** Unit tests: `withinSalaryCap` accepts exactly 15% and rejects 15% + 0.01. `withinTeamBudget` accepts a total exactly equal to the budget and rejects budget + 0.01 (D5). Validation rejects these, with `VALIDATION_FAILED` and nothing stored:
  - negative amounts;
  - `NaN`;
  - non-numeric strings;
  - `1e3`;
  - 3-decimal values such as `1.005`.

  It accepts `0.29`, `1.13` and `12300.5` and stores exactly 29, 113 and 1230050 cents (BR3, C3, ADR-0004).
- [x] **AC-008.2** C1 regression on both dialects, using the seed data: Payments has 24,000 used of 30,000. As Maya, saving 12,000 for Ben returns 422 `TEAM_BUDGET_EXCEEDED`. Saving 6,000 succeeds.
- [x] **AC-008.3** Concurrency, on both dialects: Payments has 6,000 remaining. Maya fires saves of 4,000 for Ben and for Dev in parallel, repeated over 20 rounds with the database reset each time. Each save fits the budget alone, but the two together do not. In every round exactly one succeeds, the other returns 422, and the team total stays ≤ budget (C2).
- [x] **AC-008.4** Authorization: Maya saving for a Growth employee gets 404. The People team gets 403 (D2). Without a session the result is 401. Every rejected request leaves no allocation or history rows.
- [x] **AC-008.5** Changing the amount or justification of an `approved` allocation sets it to `pending` and bumps `version` (D1). Re-saving identical values leaves it `approved`, with the same version and no new history row. Each real change writes exactly one history row with the correct old and new values (E1).

## 4. Next Immediate Step

Write `withinSalaryCap` and `withinTeamBudget` with their boundary unit tests (AC-008.1), before any service code.
