# Business rules: traceability

Every rule and decision from [`requirements.md`](../requirements.md) §2, mapped to where it is enforced and which tests prove it. Test names carry the IDs, so `grep -rn "BR2" src test` finds them all.

Unless marked "unit", the tests run against **both MySQL 8.4 and PostgreSQL 16**: through the real HTTP API in `test/integration/api/`, or at the database level in `test/integration/db/`.

| ID | Rule | Enforced in | Proven by |
|---|---|---|---|
| **BR1** | Bonus ≤ 15% of base salary | `bonus/model/rules.ts` `withinSalaryCap` (`amount*100 <= salary*15`, integer cents); called by the save and approve services | unit: `rules.test.ts` (exactly 15% allowed, +1 cent rejected, tiny salaries); API: `BR1: one cent over 15% …`; seed: `AC-004.5 / BR1` |
| **BR2** | Team total (pending + approved) ≤ budget | `bonus/model/rules.ts` `withinTeamBudget`; services lock `team_budgets … FOR UPDATE` and sum the other allocations in the same transaction (READ COMMITTED) | unit: `rules.test.ts`; API: `AC-008.2 / C1` (the prototype's string-concatenation case), `AC-008.3 / C2` (20 rounds of concurrent saves, **fails without the lock**, checked by mutation), `AC-009.4 / D3` |
| **BR3** | Bonuses can't be negative | `shared/money.ts` `parseMoneyInput` (canonical non-negative decimal), DB `CHECK amount >= 0` | unit: `money.test.ts`; API: `AC-008.1 / BR3 / C3`; DB: `AC-004.3` CHECK violation |
| **BR4** | Managers see and change only their own team | `organization` `scopeFor` + services (`inScope`); out of scope → 404 | API: `AC-008.4 / BR4 / D2`, `AC-010.1 / BR4 / BR6`, `AC-010.4` (history), `AC-007.4` (teams) |
| **BR5** | Only the People team approves | route `requireRole('people')` **and** `approval.service` | API: `AC-009.1 / BR5`, `AC-006.5` |
| **BR6** | Salaries and bonuses are confidential | session auth on every route (`AC-006.1`), scoping (BR4), `Cache-Control: no-store`, log redaction + `err` serializer, static files from `public/` only | API: `AC-006.1`, `AC-010.1`, `AC-010.5`, `AC-011.3`; logging: `logger.test.ts`, `S9: logging a real failing write …`; platform: `AC-003.1` |
| **D1** | Editing an approved bonus re-opens it; an identical save changes nothing | `allocation.service` steps 6–7 | API: `AC-008.5 / D1 / E1` |
| **D2** | The People team does not create or edit bonuses | `allocation.service` step 1 | API: `AC-008.4 / BR4 / D2` |
| **D3** | Approval re-checks BR1 and BR2 | `approval.service` step 5, under the budget lock | API: `AC-009.4 / D3` |
| **D4** | Payroll exports approved bonuses only | `bonus` `listApproved`, `payroll.service` | API: `AC-011.1 / D4` |
| **D5** | Limits are inclusive | `rules.ts` (`<=`) | unit: `rules.test.ts`; API: `AC-008.2` (exactly the budget), `BR1 …` (exactly 15%) |
| **D6** | Approve only the version the reviewer saw | `approval.service` step 4 (`expectedVersion`) | API: `AC-009.2 / D6` |
| **D7** | Edits after a payroll export (**open**, for the People team) | — | — (no behaviour decided yet) |
| **E1** | Audit trail: who changed what, from what, when | `allocation_history` written in the same transaction as each change; `export_log` for exports | API: `AC-008.5 / D1 / E1`, `AC-009.5`, `AC-010.4 / E1`, `AC-011.4 / E1` |
| **E5** | Last year's bonus next to this year's | `review.service` (latest closed cycle, approved only) | API: `AC-010.3 / E5` |

## Running them

```bash
npm run test:unit            # rules, money, CSV, session tokens (no Docker)
npm run test:integration     # everything above on MySQL and PostgreSQL (Docker)
```
