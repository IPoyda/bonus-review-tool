# SPEC-009: Bonus: approve allocation

- **Status:** Implemented
- **Milestone:** M5
- **Covers:** BR5, D3, D6, C5, S2 (approve injection), S5 (GET + shared key), E1 (write side)
- **Depends on:** SPEC-008

## 1. Context & Objective

In the prototype, approving was a `GET` with the ID interpolated into SQL. It accepted a shared key in the URL (S5), and it never checked that the allocation existed or was pending (C5).

Here only the People team can approve (BR5), with a `POST`. The request carries the version the reviewer saw (D6), so a bonus that changed in the meantime is never approved by mistake. BR1 and BR2 are re-checked at approval time (D3). The same lock and audit mechanics as SPEC-008 apply.

## 2. Contracts / Interface

**Endpoint:** `POST /api/allocations/:allocationId/approve`

```ts
interface ApproveAllocationRequest { expectedVersion: number /* integer ≥ 1 */ }
// 200 AllocationDto (status 'approved', version + 1)
// Errors: 400 VALIDATION_FAILED · 401 · 403 FORBIDDEN (not People) · 404 NOT_FOUND (unknown id, or not a UUID)
//   · 409 VERSION_CONFLICT | ALREADY_APPROVED | CYCLE_CLOSED · 422 BONUS_EXCEEDS_SALARY_CAP | TEAM_BUDGET_EXCEEDED

interface ApprovalService {
  approve(principal: Principal, allocationId: AllocationId, expectedVersion: number): Promise<AllocationDto>;
}
```

**Transaction steps:**

| # | Step |
|---|---|
| 1 | Require role `people` (BR5). The route uses `requireRole('people')`, and the service checks the role again, so the rule holds even if the route wiring changes. |
| 2 | Load the allocation (404 if missing). Its cycle must be open (409 `CYCLE_CLOSED`). |
| 3 | Lock `team_budgets(team_id, cycle_id)` with `FOR UPDATE`, then re-read the allocation inside the transaction. |
| 4 | If the status is `approved`, return 409 `ALREADY_APPROVED`. If `version ≠ expectedVersion`, return 409 `VERSION_CONFLICT`. |
| 5 | Re-check BR1 with the current base salary (from `OrganizationPort`) and BR2 with the current budget and totals (D3). |
| 6 | Set `status = 'approved'`, `version + 1`, `approved_by`, `approved_at`, `updated_by`, `updated_at`. |
| 7 | Insert an `allocation_history` row (`action = 'approved'`, old and new status); commit. |

**Removed behaviour.**
- `GET /api/allocations/:id/approve` no longer exists; the router answers `405` or `404` for `GET`.
- `?key=` is ignored everywhere.
- Approval links in emails must point to the UI instead (documented in the README).

## 3. Success Criteria

- [x] **AC-009.1** A manager session gets 403 when approving an allocation in their own team. A spoofed `X-Role: people` header without a People session gets 401. `?key=` has no effect (S1, S5 regressions).
- [x] **AC-009.2** If the version changes between the moment the People team reads the allocation and the moment they approve it (because the manager edited it), approve returns 409 `VERSION_CONFLICT`, and the stored status stays `pending` (D6).
- [x] **AC-009.3** Approving twice returns 409 `ALREADY_APPROVED` the second time. Approving an unknown UUID, or a path like `1 OR 1=1`, returns 404 and changes no rows (C5, S2 regressions).
- [x] **AC-009.4** If the team budget has been lowered below the current total since submission, approval returns 422 `TEAM_BUDGET_EXCEEDED` (D3). This is tested by changing the seed budget directly in the database.
- [x] **AC-009.5** A successful approval writes exactly one history row (`approved`, actor = the People user), on both dialects.

## 4. Next Immediate Step

Write the API tests for AC-009.1 and AC-009.2 against the seeded database. They fail until the route exists.
