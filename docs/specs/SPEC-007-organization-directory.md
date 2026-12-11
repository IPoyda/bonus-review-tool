# SPEC-007: Organization directory

- **Status:** Implemented
- **Milestone:** M5
- **Covers:** BR4 and BR6 (data scoping), S2 (search), S3 (teams endpoints)
- **Depends on:** SPEC-005, SPEC-006

## 1. Context & Objective

The `organization` module owns `teams` and `employees`. It is the only module that knows who manages whom, and what each employee's base salary is.

In the prototype, the directory endpoints were unauthenticated (S3) and the search was injectable (S2). Here the module exposes an **internal API with explicit scopes**. The module does not decide who may see what: callers (the `bonus` and `payroll` services) compute the scope from the `Principal`.

Its only HTTP endpoint returns team names, scoped to the caller. It returns no salaries.

## 2. Contracts / Interface

```ts
// src/modules/organization/index.ts
type TeamScope = { readonly kind: 'all' } | { readonly kind: 'teams'; readonly teamIds: readonly TeamId[] };

interface TeamSummary { readonly id: TeamId; readonly name: string; readonly managerUserId: UserId }
interface EmployeeRecord {
  readonly id: EmployeeId; readonly name: string; readonly email: string; readonly title: string | null;
  readonly teamId: TeamId; readonly teamName: string; readonly baseSalaryCents: Cents; readonly rating: string | null;
}

interface OrganizationApi {
  getTeamsManagedBy(userId: UserId): Promise<readonly TeamSummary[]>;
  listTeams(scope: TeamScope): Promise<readonly TeamSummary[]>;
  listEmployees(scope: TeamScope, search?: string): Promise<readonly EmployeeRecord[]>;  // ordered by team name, then employee name
  getEmployee(id: EmployeeId): Promise<EmployeeRecord | null>;                           // unscoped: callers must authorize
  getEmployees(ids: readonly EmployeeId[]): Promise<ReadonlyMap<EmployeeId, EmployeeRecord>>;  // unscoped batch lookup (payroll, history)
}

// Helper used by consumers to build a scope from a principal
function scopeFor(principal: Principal, org: OrganizationApi): Promise<TeamScope>;
// people → { kind: 'all' }; manager → { kind: 'teams', teamIds: getTeamsManagedBy(principal.userId) }
```

**Search:**
- Case-insensitive substring match on the employee name.
- The term is trimmed and limited to 100 characters (longer input returns `400`).
- `%`, `_` and `\` are matched literally (`DialectHelpers.containsInsensitive`).
- An empty term means no filter.

**HTTP endpoint:**

| Method & path | Auth | Response |
|---|---|---|
| `GET /api/teams` | session | `200 { id, name }[]` for the caller's scope. A manager with no teams gets `[]`. |

The prototype endpoints `GET /api/employees/:id` and `GET /api/teams/:id/budget` are **not** carried over. Budgets move to the review sheet (SPEC-010).

## 3. Success Criteria

- [x] **AC-007.1** `listEmployees({ kind:'teams', teamIds:[payments] })` returns only Payments employees on both dialects. `{ kind:'teams', teamIds:[] }` returns `[]` and never "all".
- [x] **AC-007.2** Search for `"' OR '1'='1"`, `"%"` and `"_"` returns only literal matches, which is none in the seed data, on both dialects (S2 regression). Search for `"aisha"` returns Aisha Rahman.
- [x] **AC-007.3** `scopeFor` maps the People role to `all` and each seeded manager to exactly their own team.
- [x] **AC-007.4** `GET /api/teams` without a session returns 401. As Maya it returns only Payments. As the People team it returns all three teams. No response contains salary or budget fields.

## 4. Next Immediate Step

Write the organization repository contract tests (scoping and search) against the seed data on both dialects.
