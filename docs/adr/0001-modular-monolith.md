# ADR-0001: Modular monolith with extractable modules

- **Status:** Accepted
- **Date:** 2026-12-10

## Context

The prototype is one 166-line file. Routes, SQL, business rules and configuration all live in it (P4).

We need a structure that:
- another engineer can pick up quickly;
- keeps authorization and business rules in one obvious place, and testable;
- lets a part of the system become a separate service later without a rewrite. The bonus workflow and the payroll export are the likely candidates.

A team of this size, working on a tool with this load, gets nothing from microservices today. Operating several deployables, network calls and distributed data would cost more than it returns.

## Decision

The application is a **modular monolith**: one deployable, split into modules by bounded context.

| Module | Owns | Responsibility |
|---|---|---|
| `auth` | `users` | Authentication; resolves the `Principal` (user id, email, role). |
| `organization` | `teams`, `employees` | Directory: who manages whom, base salary, rating. |
| `bonus` (core) | `cycles`, `team_budgets`, `allocations`, `allocation_history` | BR1–BR5, the approval workflow, budget accounting, the audit trail. |
| `payroll` | `export_log` | CSV export of approved allocations, with an audit record of each export. |
| `health` | — | Liveness and readiness checks, metrics. |

Every module has the same internal layers: `model/`, `services/`, `repositories/`, `controllers/`, `routes.ts`, `ports/`, `index.ts`. Dependencies point inward:
- `routes → controllers → services → model`;
- `services → repositories`, through interfaces.

Cross-cutting code lives outside the modules: `config/`, `db/`, `middlewares/`, and a minimal `shared/` kernel (`Money`, `Id`, `Clock`, `Principal`, errors, logger).

Boundary rules:

1. **Public API only.** A module may import another module only through that module's `index.ts`. Lint enforces this in CI.
2. **Data ownership.** A module reads and writes only its own tables. There are **no cross-module SQL joins and no cross-module foreign keys**. When a screen needs data from two modules, the service layer composes it by calling the other module's API.
3. **Ports.** When a module needs another module, it declares a port: an interface that describes exactly what it needs (for example `bonus/ports/organization.port.ts`). The composition root (`app.ts`) wires the port to the other module's in-process implementation.
4. **Authorization lives in services.** Every use case receives the `Principal` explicitly. Route middleware only authenticates the caller.
5. **Events through the outbox.** State changes that other modules, or the database mirror (ADR-0002), need are written to an outbox in the same transaction.

## Consequences

- A module can be extracted by:
  - giving it its own database (it already owns its tables);
  - exposing its `index.ts` API over HTTP;
  - replacing its port implementations in other modules with HTTP clients.

  The services do not change.
- Without cross-module foreign keys, the database no longer guarantees referential integrity between `allocations` and `employees`. The `bonus` service validates employee existence through the organization port. Tests cover this.
- Composing data in the service layer costs more queries than one SQL join. At this tool's scale (hundreds of employees) the cost is negligible.
- There is more boilerplate than in a single file. A `new-module` scaffolding skill (`.claude/skills/`) keeps new modules consistent.

## Alternatives considered

- **Layer-first layout** (`src/services`, `src/repositories`, …). It is familiar, but domain boundaries are invisible, and extracting a context means pulling files from every folder.
- **Microservices now.** They would bring operational cost and distributed transactions (BR2 spans allocations and budgets) with no present benefit.

## Amendment (2026-12-11)

Rule 5 no longer holds. The outbox it names existed to feed the database mirror of ADR-0002, which [ADR-0007](0007-direct-mysql-cutover.md) cut; its table was never deployed, and its migrations are deleted. No module consumes another module's events today: modules call each other's public API in-process (rule 3). A module extracted into its own service would add an outbox for its own events at that point.

## Amendment (2026-12-11): foreign keys from bonus into organization

Rule 2 is narrowed. Three references from `bonus` into `organization` are foreign keys, with `ON DELETE RESTRICT` (migrations `0014`–`0016`):

| Column (bonus) | References (organization) | Constraint |
|---|---|---|
| `allocations.employee_id` | `employees(id)` | `fk_allocations_employee` |
| `allocations.team_id` | `teams(id)` | `fk_allocations_team` |
| `team_budgets.team_id` | `teams(id)` | `fk_team_budgets_team` |

**Why.** The application never writes a dangling reference. Saving checks the employee through the organization port, and no endpoint deletes or re-keys an employee, team or user. But employees and teams have no write endpoints at all: they change only outside the application, through SQL today and an HR import later. A probe on both databases showed what that path did without the keys. Deleting an employee with an approved bonus succeeded. The payroll export then failed with 500 for the whole cycle, and the review sheet still counted the bonus against the team budget with no row to show for it. The prototype's `allocations.employee_id REFERENCES employees` prevented this. While the modules share one database, only the database can refuse such a write.

**What stays without a key:**
- **References to `users`:** `allocations.created_by`, `updated_by`, `approved_by`, `allocation_history.actor_user_id`, `export_log.actor_user_id`, `teams.manager_user_id`. The application writes them only from the authenticated principal, which it has just loaded from `users`. They record who acted and decide no amount, and the history shows a missing user as "(removed user)". A key would stop the auth module, and later the identity provider (ADR-0003), from removing a user who once approved a bonus.
- **`allocation_history.employee_id`:** a copy of the allocation's employee. The history row references the allocation through `fk_allocation_history_allocation`, so the new key covers it.
- **`export_log.cycle_id` (payroll → bonus):** the service resolves the cycle through the bonus port before it writes, no path deletes a cycle, and the row is an audit record.

**Extraction is unchanged for the services.** No service relies on these keys or handles their errors, and the port checks stay. Extracting `bonus` or `organization` into its own database starts with one paired migration per key that drops it. From then on the port checks are the only guard, as the original decision describes.

**Cost.** An employee or team that a bonus or budget refers to can no longer be deleted. A future offboarding feature or HR import must mark such an employee inactive instead. The salary history has to be kept anyway. On MySQL, the key check also holds a shared lock on the employee or team row until the bonus write commits. An HR import must therefore keep its transactions short, or it can stall bonus saves ([port map](../migration/port-map.md)).

## Amendment (2026-12-11): composition root and the health module

Two details above no longer match the code. Neither changes the decision.

- **Rule 3 names `app.ts` as the composition root.** Since M5 (SPEC-006), `src/bootstrap.ts` builds the modules and wires each port to another module's public API. `src/app.ts` builds the middleware chain and mounts the module routers it is given.
- **The `health` module serves liveness and readiness only.** The metrics in the module table were withdrawn with SPEC-016 ([ADR-0007](0007-direct-mysql-cutover.md)).
