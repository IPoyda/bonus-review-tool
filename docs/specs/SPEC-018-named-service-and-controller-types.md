# SPEC-018: Named service and controller types

- **Status:** Implemented
- **Milestone:** Post-M9 (maintenance)
- **Covers:** ADR-0001, ADR-0008
- **Depends on:** SPEC-001 (lint, boundary fixtures), SPEC-006–SPEC-011 (the modules it retypes)

## 1. Context & Objective

Services and controllers are factory functions that take their dependencies in one `deps` argument; `src/bootstrap.ts` wires them ([architecture §2](../architecture.md#2-modules-and-boundaries)). Their types are inferred. Consumers write `ReturnType<typeof createAllocationService>`, so a service's contract is whatever its implementation happens to return.

This increment gives every service and controller an exported, named interface, which its factory declares as its return type. Two lint rules keep the pattern in place. Factories and closures stay, without classes or a DI container ([ADR-0008](../adr/0008-factories-with-named-interfaces.md)). Runtime behaviour does not change.

## 2. Contracts / Interface

**Pattern.**
- `services/<x>.service.ts` exports `interface <X>Service` next to `create<X>Service(deps): <X>Service`.
- `controllers/<x>.controller.ts` exports `interface <X>Controller` next to `create<X>Controller(…): <X>Controller`.
- Consumers (controllers, `routes.ts`, `middleware.ts`) import the interface with `import type`.
- Service members are method signatures. Controller members are `readonly` `RequestHandler` properties, because `routes.ts` passes them unbound.

**Services**

```ts
// auth/services/auth.service.ts (replaces `type AuthService = ReturnType<…>`)
interface AuthService {
  listDevUsers(): Promise<DevUserDto[]>;
  login(userIdInput: unknown): Promise<{ token: string; maxAgeSeconds: number }>;
  resolve(token: string): Promise<Principal | null>;
  logout(principal: Principal): Promise<void>;
  getPrincipal(userId: UserId): Promise<Principal | null>;
  getUsers(ids: readonly UserId[]): Promise<ReadonlyMap<UserId, { displayName: string }>>;
}

// organization/services/directory.service.ts (replaces the ReturnType alias; same shape as OrganizationApi)
interface DirectoryService {
  getTeamsManagedBy(userId: UserId): Promise<readonly TeamSummary[]>;
  listTeams(scope: TeamScope): Promise<readonly TeamSummary[]>;
  listEmployees(scope: TeamScope, search?: string): Promise<readonly EmployeeRecord[]>;
  getEmployee(id: EmployeeId): Promise<EmployeeRecord | null>;
  getEmployees(ids: readonly EmployeeId[]): Promise<ReadonlyMap<EmployeeId, EmployeeRecord>>;
}

// bonus/services/allocation.service.ts, approval.service.ts, review.service.ts
interface AllocationService {
  save(principal: Principal, employeeIdParam: string, cmd: SaveAllocationCommand): Promise<AllocationDto>;
}
interface ApprovalService {
  approve(principal: Principal, allocationIdParam: string, expectedVersion: number): Promise<AllocationDto>;
}
interface ReviewService {
  sheet(principal: Principal, search: string): Promise<ReviewSheetDto>;
  history(principal: Principal, allocationIdParam: string): Promise<AllocationHistoryEntryDto[]>;
}

// payroll/services/payroll.service.ts
interface PayrollService {
  exportCsv(principal: Principal, requestedCycle?: string): Promise<{ filename: string; body: string }>;
}

// health/services/readiness.service.ts (replaces the ReturnType alias)
interface ReadinessService {
  evaluate(): Promise<ReadinessReport>;
}
```

**Controllers**

```ts
interface AuthController {
  readonly devUsers: RequestHandler;
  readonly devLogin: RequestHandler;
  readonly logout: RequestHandler;
  readonly me: RequestHandler;
}
interface TeamsController { readonly list: RequestHandler }
interface AllocationController {
  readonly save: RequestHandler<{ employeeId: string }>;
  readonly approve: RequestHandler<{ allocationId: string }>;
}
interface ReviewController {
  readonly sheet: RequestHandler;
  readonly history: RequestHandler<{ allocationId: string }>;
}
interface ExportController { readonly create: RequestHandler }
```

- `createAllocationController` takes `{ readonly allocations: AllocationService; readonly approvals: ApprovalService }`.
- The health module has no controller object: `liveness` and `readiness()` are already typed `RequestHandler`. It is unchanged.

**Lint rules** (`eslint.config.js`; the same rules apply to `test/fixtures/boundaries/modules/**`)

| Rule | Files | Rejects |
|---|---|---|
| `no-restricted-syntax`: `ReturnType<typeof create…>` | `src/modules/**` | A type derived from a factory (`create` followed by a capital letter), also through a namespace import (`typeof ns.createX`). `ReturnType<typeof q>` of anything else, such as a Kysely query in a repository, stays allowed. The rule matches names, so a factory imported under another name is not caught; review catches that. |
| `@typescript-eslint/explicit-module-boundary-types` | `src/modules/*/{services,controllers}/**` | An exported function without a declared return type |

**Out of scope:**
- classes and a DI container (ADR-0008);
- renaming factories, changing `deps` shapes, `OrganizationApi`, the wiring in `src/bootstrap.ts`.

## 3. Success Criteria

- [x] **AC-018.1** — Lint rejects `ReturnType<typeof create…>` in a module file, including `typeof ns.createX`, and still allows `ReturnType<typeof …>` of a function that is not a factory. *(`test/unit/tooling/named-types.test.ts`, fixtures.)*
- [x] **AC-018.2** — Lint rejects an exported service factory, and an exported controller factory, that declares no return type. *(Same file, fixtures.)*
- [x] **AC-018.3** — Lint accepts a service factory that returns its named interface, and a controller that takes that interface by name. *(Same file, fixtures.)*
- [x] **AC-018.4** — Every service and controller listed in §2 exports its interface, and its factory declares it. `src/modules` contains no `ReturnType<typeof create…>`. *(Proven by command: `npm run check`, which runs typecheck and lint.)*
- [x] **AC-018.5** — Behaviour is unchanged: the unit and integration suites pass on both dialects, and no existing test is changed. *(Proven by command: `npm run test:integration`.)*

## 4. Next Immediate Step

Write the failing fixture tests for AC-018.1 and AC-018.2 in `test/unit/tooling/named-types.test.ts`.
