import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ ignore: false });

const NAMED_TYPE_RULES = new Set([
  'no-restricted-syntax',
  '@typescript-eslint/explicit-module-boundary-types',
]);

async function namedTypeErrors(file: string): Promise<string[]> {
  const [result] = await eslint.lintFiles([`test/fixtures/boundaries/modules/alpha/${file}`]);
  return (result?.messages ?? [])
    .filter((m) => NAMED_TYPE_RULES.has(m.ruleId ?? ''))
    .map((m) => `${m.ruleId ?? ''}: ${m.message}`);
}

const timeout = 60_000;

describe('named service and controller types (SPEC-018, ADR-0008)', () => {
  it.each([
    ['ReturnType<typeof createX>', 'controllers/inferred.controller.ts'],
    [
      'ReturnType<typeof ns.createX> through a namespace import',
      'controllers/namespace-inferred.controller.ts',
    ],
  ])(
    'AC-018.1: rejects a type derived from a factory in a module: %s',
    async (_form, file) => {
      const errors = await namedTypeErrors(file);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('no-restricted-syntax');
    },
    timeout,
  );

  it(
    'AC-018.1: allows ReturnType<typeof …> of a function that is not a factory',
    async () => {
      expect(await namedTypeErrors('repositories/query-type.repository.ts')).toEqual([]);
    },
    timeout,
  );

  it.each([
    ['service', 'services/untyped.service.ts'],
    ['controller', 'controllers/untyped.controller.ts'],
  ])(
    'AC-018.2: rejects an exported %s factory without a declared return type',
    async (_kind, file) => {
      const errors = await namedTypeErrors(file);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('@typescript-eslint/explicit-module-boundary-types');
    },
    timeout,
  );

  it.each([
    ['a service factory that returns its named interface', 'services/named.service.ts'],
    ['a controller that takes the service interface by name', 'controllers/named.controller.ts'],
  ])(
    'AC-018.3: allows %s',
    async (_label, file) => {
      expect(await namedTypeErrors(file)).toEqual([]);
    },
    timeout,
  );
});
