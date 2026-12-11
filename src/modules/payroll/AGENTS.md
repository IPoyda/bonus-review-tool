# Module `payroll`

The audited payroll CSV export (SPEC-011).

- **Owns tables:** `export_log`
- **Public API (`index.ts`):** `createPayrollModule(deps)` → `{ router }` (HTTP only).
- **Ports it consumes:** `BonusPort` (cycles, approved allocations), `OrganizationPort` (employees)
- **Specs:** SPEC-011

## Invariants

- Only approved bonuses are exported (D4); People only; POST, because every export writes an audit row and no GET has side effects.
- CSV follows RFC 4180, and every field is neutralised against spreadsheet formulas (S12).
- Each export writes one `export_log` row; logs carry cycle, row count and user id, never the file content.
- An approved bonus whose employee is missing fails the export instead of being skipped. `fk_allocations_employee` prevents this while the modules share a database (ADR-0001 amendment); the check stays for when they do not.

Keep this file in step with `index.ts` and the owned tables (see `.claude/rules/module-boundaries.md`).
