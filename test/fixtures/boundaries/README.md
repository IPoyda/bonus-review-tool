# Boundary rule fixtures

Tiny fake modules (`alpha`, `beta`) and a fake `shared` folder used by `test/unit/tooling/boundaries.test.ts` to prove the architecture lint rules from ADR-0001 (AC-001.2):

- cross-module imports only through `index.ts`, and from services only via the module's own ports;
- layering inside a module (`controllers → services → repositories/ports → model`);
- the shared kernel never depends on modules;
- boundary rules cannot be disabled with inline comments.

The files that violate a rule deliberately are the ones the tests expect to be rejected (`it('… rejects …')` in `boundaries.test.ts` and `sql-safety.test.ts`). The folder is excluded from the normal `npm run lint` run.
