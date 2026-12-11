---
paths:
  - "src/modules/**"
  - "src/app.ts"
---

# Module boundaries (ADR-0001)

Every module must be extractable into its own service without rewriting its services.

- **Lint enforces these rules** (`boundaries/dependencies`, configured in `eslint.config.js`, tested in `test/unit/tooling/boundaries.test.ts`):
  - another module is reachable only through its `index.ts`, and only from `ports/` or the module's root files (`index.ts`, `routes.ts`); **services use their own ports**, never another module directly;
  - inside a module: `controllers → services → (repositories, ports) → model`; `model/` depends only on `shared/`;
  - layer folders are exactly `model`, `ports`, `repositories`, `services`, `controllers`. A new kind of folder needs an update to `eslint.config.js` first;
  - `eslint-disable` comments for `boundaries/*` are themselves lint errors.
- **When a module needs another module,** declare a port in its own `ports/` folder, as the smallest interface that covers the need. Wire it in `src/app.ts`. Never type a dependency as the other module's concrete class.
- **Touch only your own tables.** Ownership:

  | Module | Tables |
  |---|---|
  | auth | `users` |
  | organization | `teams`, `employees` |
  | bonus | `cycles`, `team_budgets`, `allocations`, `allocation_history` |
  | payroll | `export_log` |

  If you need data owned by another module, call its API.
- **No foreign keys into another module's tables,** with three exceptions from `bonus` into `organization`: `fk_allocations_employee`, `fk_allocations_team`, `fk_team_budgets_team` (`ON DELETE RESTRICT`, ADR-0001 amendment).
  - They guard writes made outside the application, such as SQL or an HR import.
  - Services still check these references through their ports. They never rely on the keys or catch their errors, so extracting a module only drops the keys.
  - A new exception needs a new ADR-0001 amendment.
- **Layer duties:**

  | Layer | Duty |
  |---|---|
  | `routes.ts` | Mount middleware and bind handlers. |
  | `controllers/` | zod DTOs and HTTP mapping only. No authorization, no repositories. |
  | `services/` | Use cases: authorization with `Principal`, rules, `UnitOfWork`, audit entries. No `req` or `res`. |
  | `model/` | Pure types and functions. No imports from `db/`, `repositories/` or Node I/O. |
  | `repositories/` | Interface + Kysely implementation. No business rules. |
- **Services and controllers are factory functions that return a named interface** ([ADR-0008](../../docs/adr/0008-factories-with-named-interfaces.md), SPEC-018):
  - the file exports the interface next to the factory, e.g. `createAllocationService(deps: BonusServiceDeps): AllocationService`;
  - consumers import the interface with `import type`. Lint rejects `ReturnType<typeof create…>` and an exported factory without a return type (`test/unit/tooling/named-types.test.ts`);
  - controller members are `readonly` `RequestHandler` properties; wrap a service method in an arrow function before passing it as a callback (`unbound-method`);
  - no classes and no DI container.
- **`index.ts` exports** the module factory, its public API types, and its router. Nothing else.
- **Every module has an `AGENTS.md`** with its invariants, owned tables and public API. Update it when any of those change.
- **New modules** are created with `/new-module`, so they all keep the same shape.
