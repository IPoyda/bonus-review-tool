# SPEC-011: Payroll CSV export

- **Status:** Implemented
- **Milestone:** M5
- **Covers:** D4, S5 (shared key), S12, BR6, E1 (export audit)
- **Depends on:** SPEC-006, SPEC-007, SPEC-009

## 1. Context & Objective

Payroll pays from this file, so its correctness and confidentiality matter more than anything else in the tool.

In the prototype, the export was protected by a guessable key in the URL (S5). It included **pending** bonuses, and it was built by joining values with commas, without quoting or formula neutralisation (S12).

The `payroll` module produces the export:
- only for the People team;
- containing only **approved** allocations (D4);
- with RFC 4180 quoting and formula-injection protection;
- recording every export in `export_log`.

## 2. Contracts / Interface

**Endpoint:** `POST /api/payroll/exports`, body `{ "cycle"?: CycleId }`. It is a POST because every export writes an audit row, and no GET has side effects (AGENTS.md). The UI downloads the response as a file.
- Requires a session, `requireRole('people')`, the Origin check, and a rate limit per user (`PAYROLL_EXPORT_RATE_LIMIT`, default 10 per minute).
- `cycle` defaults to the open cycle. It must match `^[0-9]{4}$` and exist, otherwise 404.

**Response headers:**
- `200 text/csv; charset=utf-8`
- `Content-Disposition: attachment; filename="bonus-payroll-<cycle>.csv"`
- `Cache-Control: no-store`
- `X-Content-Type-Options: nosniff`

**CSV format:**

```
employee_id,employee_name,employee_email,team,base_salary,bonus,approved_at
```

- One row per **approved** allocation in the cycle, ordered by team, then employee name. Employees without an approved allocation are omitted.
- Money uses two decimals and `.` as the separator, with no thousands separator (`12300.50`). `approved_at` is ISO-8601 UTC.
- Quoting follows RFC 4180: a field containing `,`, `"`, CR or LF is wrapped in `"…"`, and inner `"` is doubled. Lines end with CRLF.
- Formula neutralisation: a text field starting with `=`, `+`, `-`, `@`, TAB or CR gets a leading `'`.

```ts
// src/modules/payroll/model/csv.ts: pure
function toCsv(header: readonly string[], rows: readonly (readonly string[])[]): string;
function neutralizeFormula(field: string): string;

// src/modules/payroll/ports/
interface BonusPort { listApproved(cycleId: CycleId): Promise<readonly ApprovedAllocation[]> }
interface ApprovedAllocation { employeeId: EmployeeId; amount: Money; approvedAt: Date }
// OrganizationPort.getEmployees(ids) supplies name, email, team and base salary (SPEC-007)

interface PayrollService { exportCsv(principal: Principal, cycleId?: CycleId): Promise<{ filename: string; body: string }> }
```

**Audit.** Every successful export inserts an `export_log` row (`cycle_id`, `actor_user_id`, `row_count`, `exported_at`). The log line records `cycleId`, `rowCount` and `userId`, and never the file content.

## 3. Success Criteria

- [x] **AC-011.1** With the seed data, the 2026 export contains exactly the 2 approved allocations (Aisha and Jonas) and no pending ones (D4).
- [x] **AC-011.2** `toCsv` unit tests: values containing `,`, `"`, newlines and leading `=`, `+`, `-`, `@` round-trip through an RFC 4180 parser as literal text, neutralised where required (S12).
- [x] **AC-011.3** Without a session the result is 401. A manager session gets 403. `?key=letmein` changes nothing. A People session gets 200 with the headers listed above. A wrong `Origin` gets 403. *(The `WRITES_PAUSED` clause was removed with maintenance mode, which existed only for the cut primary flip; ADR-0007 amendment.)*
- [x] **AC-011.4** Each successful export adds one `export_log` row with the correct `row_count`. A failed authorization adds none.

## 4. Next Immediate Step

Write `toCsv` and `neutralizeFormula` with their unit tests (AC-011.2).
