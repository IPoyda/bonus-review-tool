# ADR-0008: Factory functions with named interfaces for services and controllers

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

Services and controllers are factory functions, for example `createAllocationService(deps: BonusServiceDeps)`. Each takes its dependencies in one typed `deps` argument and returns an object of closures. `src/bootstrap.ts` builds every module by hand ([ADR-0001](0001-modular-monolith.md), [architecture §2](../architecture.md#2-modules-and-boundaries)). That is constructor injection without a class.

Their types were inferred. Consumers wrote `ReturnType<typeof createAllocationService>`, so a contract was whatever the implementation returned, and a reader had to open the implementation to learn it.

The question was whether to move to classes with constructor injection, possibly with a DI container. These facts were checked on Node 24.20 and against the project's lint configuration:
- **TypeScript `private` is compile-time only.** For `constructor(private readonly deps: Deps)`, `util.inspect(service)` prints `{ deps: { sessionSecret: '…' } }`, and `JSON.stringify(service)` includes `deps`. A closure prints only its method names. A class hides the field only with an ES `#private` field, which cannot be declared as a constructor parameter property. Rule 4 in `AGENTS.md` forbids secrets in logs; the auth service holds the session secret.
- **Routes pass handlers unbound** (`router.put(path, authenticate, allocations.save)`). A class method passed this way throws `TypeError: Cannot read properties of undefined` on the first request. `@typescript-eslint/unbound-method` (in `strictTypeChecked`) reports it, so every handler would need an arrow-function property or `bind`.
- **Decorator-based containers** (tsyringe, InversifyJS) read constructor parameter types from `emitDecoratorMetadata`. esbuild does not emit it, and `npm run dev` runs through `tsx`, which uses esbuild. Name-based containers such as Awilix resolve at runtime, so a missing dependency fails at startup instead of in `tsc`.
- **Testability is equal.** A fake goes into a factory as easily as into a constructor. Services are tested through the HTTP API against real databases, which wires them through `createModules`.

## Decision

- Services and controllers stay **factory functions over closures**. Each takes its dependencies in one typed `deps` argument.
- Each `services/<x>.service.ts` and `controllers/<x>.controller.ts` **exports a named interface**, and its factory **declares that interface as its return type**. Consumers import the interface with `import type`. Contracts are listed in [SPEC-018](../specs/SPEC-018-named-service-and-controller-types.md).
  - Service members are method signatures.
  - Controller members are `readonly` `RequestHandler` properties, because `routes.ts` passes them unbound.
  - A service method passed as a callback is wrapped in an arrow function; `unbound-method` reports it otherwise.
- **Wiring stays manual** in `src/bootstrap.ts`. There is no DI container.
- **Lint keeps the pattern:**
  - `no-restricted-syntax` rejects `ReturnType<typeof create…>` in `src/modules/**`;
  - `@typescript-eslint/explicit-module-boundary-types` requires a declared return type on exported functions in `services/` and `controllers/`;
  - both are tested in `test/unit/tooling/named-types.test.ts`.
- When a class is the right tool (an error type, a value object), hidden state uses `#private` fields, never TypeScript `private`.

## Consequences

- **Easier:**
  - a service's contract can be read and reviewed without its implementation;
  - a method added to the implementation but not to the interface is a compile error (excess property check on the returned literal);
  - dependencies, including the session secret, never appear when a service object is inspected or serialized;
  - handlers are safe to pass unbound;
  - a wiring mistake is a compile error.
- **Harder:**
  - each method signature is written twice, in the interface and in the implementation;
  - developers who expect NestJS-style classes need to read this ADR.
- **Watch:** revisit if the composition root grows past a few dozen services, or if dependencies become request-scoped (a per-request transaction or tenant). Those are the cases a container pays for.

## Alternatives considered

- **Classes with constructor injection, no container.** Rejected: no gain in testability or wiring. TypeScript `private` exposes dependencies at runtime. `#private` fields fix that but add boilerplate, and handlers still need arrow properties or `bind`.
- **Classes with a decorator-based container (tsyringe, InversifyJS).** Rejected: requires decorator metadata that the dev toolchain does not emit, a `reflect-metadata` runtime dependency, and runtime resolution in place of `tsc` checks.
- **Awilix (no decorators).** Rejected: resolution by name moves wiring errors from compile time to startup, for a graph of seven services that fits in one readable file.
- **`type X = ReturnType<typeof createX>` aliases.** This names the type but keeps the implementation as the source of the contract, and nothing stops a consumer from writing the inferred form again. Rejected in favour of explicit interfaces enforced by lint.
