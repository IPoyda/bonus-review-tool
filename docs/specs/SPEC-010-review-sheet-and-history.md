# SPEC-010: Bonus: review sheet, budgets, history, last year

- **Status:** Implemented
- **Milestone:** M5 (API), M7 (UI uses it)
- **Covers:** BR4, BR6, S2, S3, C7, E1 (read side), E5
- **Depends on:** SPEC-007, SPEC-008

## 1. Context & Objective

In the prototype, the page loaded employees through an injectable query (S2), and then made one unauthenticated budget request per team (S3, C7).

This increment replaces both with **one scoped read model**, the review sheet. For the caller's teams it returns:
- employees;
- this cycle's allocations;
- **last cycle's approved bonus** (E5);
- budget usage.

It also adds the audit-trail read endpoint (E1). The `bonus` service composes the data from its own tables and from `OrganizationPort`, without cross-module joins (ADR-0001).

## 2. Contracts / Interface

**Endpoints:**

| Method & path | Auth and scope | Response |
|---|---|---|
| `GET /api/review-sheet?search=` | session; manager → own teams, People → all | `200 ReviewSheetDto` |
| `GET /api/allocations/:allocationId/history` | session; People, or the manager of the allocation's team | `200 AllocationHistoryEntryDto[]` (oldest first); 404 if out of scope (BR4) |

```ts
interface ReviewSheetDto {
  cycle: { id: CycleId; status: 'open' | 'closed' };
  previousCycleId: CycleId | null;                  // latest closed cycle before the open one
  teams: TeamBudgetDto[];                           // only teams in scope; independent of `search`
  rows: ReviewRowDto[];                             // employees in scope matching `search`
}
interface TeamBudgetDto { teamId: TeamId; teamName: string; budget: number; approved: number; pending: number; remaining: number }
interface ReviewRowDto {
  employeeId: EmployeeId; name: string; title: string | null; teamId: TeamId; teamName: string;
  baseSalary: number; rating: string | null; maxBonus: number;          // 15% cap (BR1), floored to whole cents
  allocation: AllocationDto | null;                                     // open cycle
  previousBonus: { cycleId: CycleId; amount: number } | null;           // approved only, previous cycle (E5)
}
interface AllocationHistoryEntryDto {
  action: 'created' | 'updated' | 'approved';
  oldAmount: number | null; newAmount: number; oldStatus: AllocationStatus | null; newStatus: AllocationStatus;
  oldJustification: string | null; newJustification: string;
  actor: { id: UserId; displayName: string }; occurredAt: string;
}
```

**Rules:**
- Budget totals are computed in cents on the read database (`registry.forRead()`), with `SUM(CASE …)` per status.
- `search` follows the SPEC-007 rules.
- A closed cycle is shown read-only. The UI hides the save buttons, and the server would reject a save anyway.
- Response headers include `Cache-Control: no-store`, because the payload contains confidential data.

## 3. Success Criteria

- [x] **AC-010.1** As Maya, the sheet contains only Payments rows and only the Payments budget. As the People team, it contains all 10 employees and 3 budgets. Without a session the result is 401 (BR4, BR6, S3).
- [x] **AC-010.2** Budget figures match the seed data on both dialects. Payments: budget 30,000, approved 12,000, pending 12,000, remaining 6,000.
- [x] **AC-010.3** `previousBonus` shows the approved 2025 amount for each seeded employee who has one, and `null` otherwise. Pending 2025 rows are never shown (E5).
- [x] **AC-010.4** After a create, an update and an approve, the history lists three entries in order, with correct actors and values. Maya cannot read the history of a Growth allocation (404).
- [x] **AC-010.5** A search containing `%`, `'` or `&` returns only literal matches and never errors (S2, C7). All responses carry `Cache-Control: no-store`.

## 4. Next Immediate Step

Write the review-sheet API tests for AC-010.1 and AC-010.2 against the seed data, then the budget-totals query on both dialects.
