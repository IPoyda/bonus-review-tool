import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ ignore: false });

async function architectureErrors(file: string): Promise<string[]> {
  const [result] = await eslint.lintFiles([`test/fixtures/boundaries/${file}`]);
  return (result?.messages ?? [])
    .map((m) => `${m.ruleId ?? ''}: ${m.message}`)
    .filter(
      (line) => line.startsWith('boundaries/') || line.startsWith('@eslint-community/eslint-comments/'),
    );
}

const timeout = 60_000;

describe('module boundaries (ADR-0001)', () => {
  describe('between modules', () => {
    it(
      'AC-001.2: allows a port to depend on another module through its index.ts',
      async () => {
        expect(await architectureErrors('modules/beta/ports/alpha.port.ts')).toEqual([]);
      },
      timeout,
    );

    it(
      "AC-001.2: rejects importing another module's internal file",
      async () => {
        const errors = await architectureErrors('modules/beta/services/forbidden.service.ts');
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain('boundaries/dependencies');
      },
      timeout,
    );

    it(
      'AC-001.2: rejects a service using another module directly instead of its own port',
      async () => {
        const errors = await architectureErrors('modules/beta/services/via-index.service.ts');
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain('boundaries/dependencies');
      },
      timeout,
    );

    it(
      'AC-001.2: rejects disabling a boundary rule with an inline comment',
      async () => {
        const errors = await architectureErrors('modules/beta/services/disable-comment.service.ts');
        expect(errors.some((e) => e.includes('eslint-comments/no-restricted-disable'))).toBe(true);
      },
      timeout,
    );
  });

  describe('layers inside a module', () => {
    it.each([
      ['a repository using its model', 'modules/alpha/repositories/thing.repository.ts'],
      ['a service using its repositories and model', 'modules/alpha/services/thing.service.ts'],
      ['a service using its own port', 'modules/beta/services/uses-port.service.ts'],
      ['a controller using its services', 'modules/alpha/controllers/thing.controller.ts'],
    ])(
      'AC-001.2: allows %s',
      async (_label, file) => {
        expect(await architectureErrors(file)).toEqual([]);
      },
      timeout,
    );

    it.each([
      ['a controller using repositories directly', 'modules/alpha/controllers/bypass.controller.ts'],
      ['the model depending on repositories', 'modules/alpha/model/impure.ts'],
    ])(
      'AC-001.2: rejects %s',
      async (_label, file) => {
        const errors = await architectureErrors(file);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain('boundaries/dependencies');
      },
      timeout,
    );
  });

  describe('platform layers', () => {
    it(
      'AC-001.2: rejects the shared kernel depending on a module',
      async () => {
        const errors = await architectureErrors('shared/uses-module.ts');
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain('boundaries/dependencies');
      },
      timeout,
    );
  });
});
