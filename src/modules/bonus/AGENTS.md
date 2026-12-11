# Module `bonus`

Saving, approving and reviewing bonuses, and the audit trail (SPEC-008..010).

- **Owns tables:** `cycles`, `team_budgets`, `allocations`, `allocation_history`
- **Public API (`index.ts`):** `createBonusModule(deps)` → `{ api: BonusApi, router }`; `BonusApi.openCycle`, `cycle`, `listApproved` (for payroll).
- **Ports it consumes:** `OrganizationPort` (scope, employees, teams), `UserDirectoryPort` (actor names)
- **Specs:** SPEC-008, SPEC-009, SPEC-010

## Invariants

- BR1 and BR2 are pure functions over integer cents in `model/rules.ts`; limits are inclusive (D5).
- Save and approve lock `team_budgets(team_id, cycle_id)` with `FOR UPDATE` before reading totals, inside one READ COMMITTED transaction (C2).
- Only managers save, only for their own teams (D2, BR4; out of scope → 404). Only People approve, checked in route and service (BR5).
- An identical save is a no-op; any change re-opens approval (D1). Approve needs the version the reviewer saw (D6) and re-checks the rules (D3).
- Every change appends one `allocation_history` row in the same transaction (E1).
- No DB upserts: select, then insert or update by id.
- `allocations.employee_id`, `allocations.team_id` and `team_budgets.team_id` are foreign keys into organization's `employees` and `teams` (`ON DELETE RESTRICT`, ADR-0001 amendment). They guard writes made outside the application. Services still check the employee through `OrganizationPort` and never rely on the keys. Extracting the module drops them first.
- References to users (`created_by`, `updated_by`, `approved_by`, `actor_user_id`) have no foreign key. They are written only from the principal, and a missing user shows as "(removed user)".

Keep this file in step with `index.ts` and the owned tables (see `.claude/rules/module-boundaries.md`).
