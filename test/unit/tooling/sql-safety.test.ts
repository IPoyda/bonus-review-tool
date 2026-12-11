import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ ignore: false });

async function ruleIds(file: string): Promise<string[]> {
  const [result] = await eslint.lintFiles([`test/fixtures/boundaries/modules/alpha/repositories/${file}`]);
  return (result?.messages ?? []).map((m) => m.ruleId ?? 'parse-error');
}

describe('SQL safety in modules (AC-005.4, S2)', () => {
  it('rejects sql.raw and sql.lit', async () => {
    const ids = await ruleIds('raw-sql.repository.ts');
    expect(ids.filter((id) => id === 'no-restricted-syntax')).toHaveLength(2);
  }, 60_000);

  it('rejects bypasses: a renamed sql import, computed access, and CompiledQuery (review 2)', async () => {
    const ids = await ruleIds('raw-sql-bypass.repository.ts');
    expect(ids.filter((id) => id === 'no-restricted-syntax').length).toBeGreaterThanOrEqual(2);
    expect(ids).toContain('no-restricted-imports');
  }, 60_000);

  it('rejects importing a database driver directly', async () => {
    expect(await ruleIds('driver.repository.ts')).toContain('no-restricted-imports');
  }, 60_000);

  it('allows the sql tag with bound values', async () => {
    const ids = await ruleIds('bound-sql.repository.ts');
    expect(ids.filter((id) => id === 'no-restricted-syntax' || id === 'no-restricted-imports')).toEqual([]);
  }, 60_000);
});
