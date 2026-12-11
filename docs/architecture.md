# Architecture

This page is a map of the system. The reasoning behind each decision lives in the [ADRs](adr/); contracts and acceptance criteria live in the [specs](specs/).

## 1. System context

```mermaid
flowchart LR
  M[Manager<br/>browser] -- HTTPS, session cookie --> APP
  P[People team<br/>browser] -- HTTPS, session cookie --> APP
  APP[Bonus Review Tool<br/>Node.js / Express 5] --> MY[(MySQL 8.4)]
  APP -. future: OIDC .-> IDP[Company IdP]
  P -- downloads --> CSV[[Payroll CSV]]
```

There is one deployable application and one database: MySQL ([ADR-0007](adr/0007-direct-mysql-cutover.md)). The code stays dialect-neutral: the integration suite also runs on PostgreSQL, as evidence that the port is clean. Nothing else runs PostgreSQL.

## 2. Modules and boundaries

The application is a modular monolith ([ADR-0001](adr/0001-modular-monolith.md)). An arrow means "calls the public API (`index.ts`) of".

```mermaid
flowchart TB
  subgraph modules
    AUTH[auth<br/><i>users</i>]
    ORG[organization<br/><i>teams, employees</i>]
    BONUS[bonus<br/><i>cycles, team_budgets,<br/>allocations, allocation_history</i>]
    PAY[payroll<br/><i>export_log</i>]
    HEALTH[health]
  end
  BONUS -- OrganizationPort --> ORG
  BONUS -- UserDirectoryPort --> AUTH
  PAY -- BonusPort --> BONUS
  PAY -- OrganizationPort --> ORG
  subgraph platform
    CFG[config] --- DB[db<br/>handle, unit of work,<br/>dialect helpers, migrator]
    MW[middlewares] --- SH[shared kernel]
  end
  modules --> platform
```

| Module | Owns tables | Public API | Depends on |
|---|---|---|---|
| `auth` | `users` | `authenticate`, `requireRole`, `AuthApi.getPrincipal`, `AuthApi.getUsers` | — |
| `organization` | `teams`, `employees` | `OrganizationApi` (directory reads, scoped by team) | — |
| `bonus` | `cycles`, `team_budgets`, `allocations`, `allocation_history` | `BonusApi` (review sheet, save, approve, history, approved-for-cycle) | organization, auth (through ports) |
| `payroll` | `export_log` | HTTP only | bonus, organization (through ports) |
| `health` | — | HTTP only | db |

The platform owns one table that belongs to no module: `schema_migrations` (migrator).

### Rules (enforced by lint and review)

1. Import another module only through its `index.ts`. Never reach into its `services/` or `repositories/`.
2. A module reads and writes only its own tables. There are no cross-module joins. The only cross-module foreign keys are three from `bonus` into `organization`. They guard writes made outside the application, and services never rely on them ([ADR-0001 amendment](adr/0001-modular-monolith.md#amendment-2026-12-11-foreign-keys-from-bonus-into-organization)).
3. A module declares what it needs from another module as an interface in its own `ports/` folder. `src/bootstrap.ts` wires each port to an implementation.
4. Authorization decisions are made in services, which receive the `Principal` explicitly. Middleware only authenticates the caller.
5. `shared/` holds no business logic. Keep it to `Money`, ID types, `Clock`, `Principal`, error types and the logger.

**Composition root.** `src/bootstrap.ts` builds every module and wires each port to another module's public API. It is the only file that knows them all. `src/app.ts` stays generic (middleware chain, mounting).

## 3. Layers inside a module

```
routes.ts ──► controllers/ ──► services/ ──► model/
                                   │
                                   └──► repositories/ (interface ──► Kysely implementation)
                                   └──► ports/        (interfaces, wired in bootstrap.ts)
```

| Layer | May do | Must not do |
|---|---|---|
| `routes.ts` | Mount middlewares (`authenticate`, rate limits) and bind controllers | Contain logic |
| `controllers/` | Parse and validate DTOs (zod), call one service method, map the result to HTTP | Make authorization decisions, touch repositories |
| `services/` | Run use cases: authorization, business rules, transactions, audit entries | Know about HTTP (`req` / `res`) |
| `model/` | Hold entities, value objects and pure rule functions (BR1–BR3) | Do I/O of any kind |
| `repositories/` | Run SQL through Kysely and map rows to models (money ↔ cents) | Apply business rules |

Services and controllers are factory functions. Each takes its dependencies in one typed `deps` object and returns a named, exported interface. Consumers depend on that interface, never on `ReturnType<typeof create…>`. There are no classes and no DI container ([ADR-0008](adr/0008-factories-with-named-interfaces.md)).

## 4. Request flow: saving a bonus

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant R as routes + middlewares
  participant C as AllocationController
  participant S as AllocationService
  participant O as OrganizationPort
  participant P as MySQL
  B->>R: PUT /api/employees/{id}/allocation (cookie)
  R->>R: requestId, security headers, Origin check, authenticate → Principal
  R->>C: validated request
  C->>S: saveAllocation(principal, cmd)
  S->>O: getEmployee(id) → team, salary
  S->>S: authorize (BR4 / D2), validate (BR3)
  S->>P: BEGIN; lock team_budgets row FOR UPDATE
  S->>P: sum pending + approved (BR2), check cap (BR1)
  S->>P: insert or update allocation by id, insert history row; COMMIT
  S-->>C: AllocationDto
  C-->>B: 200 JSON
```

Every step after `BEGIN` runs in one transaction at READ COMMITTED. The row lock serialises budget decisions per team, which is what keeps BR2 true under concurrency (C2).

## 5. Data model (logical)

| Table | Module | Key columns | Notes |
|---|---|---|---|
| `users` | auth | `id`, `email` (unique), `display_name`, `role`, `session_version` | Role is `manager` or `people`. `session_version` revokes sessions (ADR-0003). |
| `teams` | organization | `id`, `name`, `manager_user_id` | `manager_user_id` refers to `users`, with no FK (different module). |
| `employees` | organization | `id`, `email` (unique), `team_id` → `teams`, `base_salary`, `rating` | Salary is confidential (BR6). |
| `cycles` | bonus | `id` (`'2026'`), `status` | Exactly one cycle is `open`. Earlier cycles are read-only. |
| `team_budgets` | bonus | (`team_id` → `teams`, `cycle_id`), `budget` | Its row is the lock that serialises BR2 checks. `team_id` is a cross-module FK (`ON DELETE RESTRICT`). |
| `allocations` | bonus | `id`, (`employee_id` → `employees`, `cycle_id`) unique, `team_id` → `teams`, `amount`, `status`, `version` | `team_id` is copied from the employee at save time, so BR2 sums need no cross-module join. `employee_id` and `team_id` are cross-module FKs (`ON DELETE RESTRICT`); `*_by` columns refer to `users` with no FK. |
| `allocation_history` | bonus | `id`, `allocation_id`, `action`, old/new amount and status, `actor_user_id`, `occurred_at` | Append-only audit trail (E1). |
| `export_log` | payroll | `id`, `cycle_id`, `actor_user_id`, `row_count`, `exported_at` | Records who exported payroll data, and when. |
| `schema_migrations` | platform | `version`, `checksum` | Applied migrations, one table per database. |

Every ID is a UUIDv7 generated by the application ([ADR-0005](adr/0005-uuidv7-identifiers.md)). Money is stored as `DECIMAL(12,2)` and handled as integer cents in code ([ADR-0004](adr/0004-money-as-integer-cents.md)).

## 6. Runtime view (local)

```mermaid
flowchart LR
  subgraph docker compose
    MY[(mysql:8.4)]
    MIG[migrate<br/>one-shot: migrations + seeds] --> MY
    APP[app<br/>127.0.0.1:3000] --> MY
  end
  MIG -. completes before .-> APP
```

`docker compose up` starts MySQL, then the one-shot `migrate` service applies the migrations and seed data, and the app starts only after `migrate` succeeds. The app is published on `127.0.0.1` only. Spec: [SPEC-001](specs/SPEC-001-tooling-and-containers.md).

## 7. Where things live

| Looking for… | Go to |
|---|---|
| Rules and decisions (BR, D) | [`requirements.md`](requirements.md) |
| A feature's contract and acceptance criteria | [`specs/`](specs/) |
| Why something is built this way | [`adr/`](adr/) |
| Known issues and their status | [`security/findings.md`](security/findings.md) |
| How to work in this repo (humans and AI agents) | [`../AGENTS.md`](../AGENTS.md) |

## 8. Source tree

```
src/
  main.ts        process entry: config, database, HTTP server, graceful shutdown
  app.ts         HTTP composition: middleware chain, module mounting
  bootstrap.ts   module wiring: each port → another module's public API
  config/        validated configuration (the only place that reads process.env)
  db/            Kysely handles, unit of work, dialect helpers, mappers, migrator, seeds
  middlewares/   request ID, logging, security headers, CORS and Origin check, errors, rate limits
  modules/       auth · organization · bonus · payroll · health (each with its own AGENTS.md)
  shared/        kernel: money, IDs, clock, errors, logger, types
  cli/           migrate.ts: migrations and seeds from the command line
migrations/      paired SQL files in mysql/ and postgres/, one statement each
public/          the UI (ES modules, no build step)
test/            unit/ · integration/ (both databases) · e2e/ (Compose smoke) · helpers/ · fixtures/
scripts/ci/      local.mjs (`npm run ci:local`); scan.mjs and pinned scanner images, shared with CI
.env.example     the configuration reference
legacy/          the original prototype, read-only
```
