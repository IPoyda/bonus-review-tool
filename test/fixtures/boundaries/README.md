# Boundary rule fixtures

Tiny fake modules (`alpha`, `beta`) and a fake `shared` folder. Tests in `test/unit/tooling/` lint them to prove the architecture lint rules:

- `boundaries.test.ts` proves the rules from ADR-0001 (AC-001.2):
  - cross-module imports go only through `index.ts`, and from services only via the module's own ports;
  - layering inside a module (`controllers → services → repositories/ports → model`);
  - the shared kernel never depends on modules;
  - boundary rules cannot be disabled with inline comments.
- `named-types.test.ts` proves the rules from ADR-0008 (SPEC-018): services and controllers return named interfaces, so `ReturnType<typeof create…>` and exported factories without a declared return type are rejected.

The files that violate a rule deliberately are the ones the tests expect to be rejected (`it('… rejects …')` in `boundaries.test.ts`, `sql-safety.test.ts` and `named-types.test.ts`). The folder is excluded from the normal `npm run lint` run.
