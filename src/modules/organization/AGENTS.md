# Module `organization`

The directory of teams and employees (SPEC-007).

- **Owns tables:** `teams`, `employees`
- **Public API (`index.ts`):** `createOrganizationModule(deps)` → `{ api: OrganizationApi, router }`; `scopeFor(principal, api)`; types `EmployeeRecord`, `TeamScope`, `TeamSummary`.
- **Ports it consumes:** —
- **Specs:** SPEC-007

## Invariants

- The module applies scopes but does not decide them: callers compute the scope from the principal with `scopeFor` (BR4).
- An empty team scope returns nothing, never everything.
- Name search is literal (`%`, `_`, `\`, `!` match themselves), case-insensitive and accent-sensitive; terms over 100 characters are 400.
- Salaries leave the module as integer cents (`baseSalaryCents`); `GET /api/teams` returns names only.
- An employee or team that a bonus or budget refers to cannot be deleted: the bonus module's foreign keys refuse it (`ON DELETE RESTRICT`, ADR-0001 amendment). The module has no delete path today. An offboarding feature or HR import must mark such an employee inactive instead. On MySQL, the key check locks the employee row while a bonus write is open, so writers here keep transactions short.

Keep this file in step with `index.ts` and the owned tables (see `.claude/rules/module-boundaries.md`).
