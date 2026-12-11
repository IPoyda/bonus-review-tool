---
name: new-module
description: Scaffold a new bounded-context module under src/modules/<name> with the standard layers (model, services, repositories, controllers, routes, ports, index.ts, AGENTS.md) and wire it into src/app.ts. Use when a spec introduces a new module; never hand-roll a module layout.
argument-hint: "<module-name>"
---

Scaffold the module **$ARGUMENTS**, following ADR-0001 and `.claude/rules/module-boundaries.md`.

1. **Confirm the module is justified.** It must have its own tables or its own bounded responsibility, named in an approved spec. If it only adds a use case to an existing module, stop and say so.
2. **Create** `src/modules/$ARGUMENTS/`:

   | Path | Contents |
   |---|---|
   | `model/` | Entity and value types; pure rule functions. Empty `index.ts` only if there is nothing yet. |
   | `repositories/<entity>.repository.ts` | Interface |
   | `repositories/<entity>.repository.kysely.ts` | Kysely implementation taking an `Executor` |
   | `services/<use-case>.service.ts` | Exports `interface <UseCase>Service` and `create<UseCase>Service(deps): <UseCase>Service`. Dependencies (repositories, ports, `UnitOfWork`, `Clock`, `IdGenerator`, `Logger`) arrive in one typed `deps` object (ADR-0008) |
   | `controllers/<resource>.controller.ts` | zod request schemas and DTO mapping. Exports `interface <Resource>Controller` of `readonly` `RequestHandler`s and `create<Resource>Controller(services): <Resource>Controller` |
   | `routes.ts` | Exports `create<Name>Router(controllers)` |
   | `ports/` | One interface per dependency on another module |
   | `index.ts` | Exports only `create<Name>Module(deps)`, the public API interface, the router factory and public types |
   | `AGENTS.md` | Purpose, owned tables, public API, invariants (rule IDs), ports consumed, related specs |

   The module's purpose and invariants go in its `AGENTS.md`. In code, comment only a non-obvious variable or decision (`AGENTS.md`, Code style).
3. **Wire it.** Instantiate it in `src/app.ts`, the composition root. Connect its ports to the other modules' public APIs. Mount its router under `/api/<path>`.
4. **Register ownership.** Add its tables to the ownership table in `.claude/rules/module-boundaries.md` and in `docs/architecture.md` §2 and §5. Add it to the boundaries lint config.
5. **Verify.** Run `npm run check`. Report the output, including that the boundaries rule passes.
