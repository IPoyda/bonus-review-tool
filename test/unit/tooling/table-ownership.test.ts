import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint();

async function restricted(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-imports').map((m) => m.message);
}

const service = 'src/modules/bonus/services/allocation.service.ts';

describe('ADR-0001: a module types queries only against its own tables', () => {
  it("rejects another module's table types", async () => {
    const code =
      "import type { OrganizationTables } from '../../../db/types.js';\nexport type T = OrganizationTables;\n";
    expect(await restricted(service, code)).toHaveLength(1);
  }, 60_000);

  it('rejects the whole-database type, which would reach every table', async () => {
    const code = "import type { DB } from '../../../db/types.js';\nexport type T = DB;\n";
    expect(await restricted(service, code)).toHaveLength(1);
  }, 60_000);

  it('allows its own table types', async () => {
    const code =
      "import type { BonusTables, AllocationsTable } from '../../../db/types.js';\nexport type T = [BonusTables, AllocationsTable];\n";
    expect(await restricted(service, code)).toEqual([]);
  }, 60_000);

  it('still rejects database drivers', async () => {
    const code = "import mysql from 'mysql2';\nexport const m = mysql;\n";
    expect(await restricted(service, code)).toHaveLength(1);
  }, 60_000);

  it.each([
    ['src/modules/auth/services/auth.service.ts', 'BonusTables'],
    ['src/modules/organization/services/directory.service.ts', 'AuthTables'],
    ['src/modules/payroll/services/payroll.service.ts', 'EmployeesTable'],
  ])(
    '%s cannot import %s',
    async (file, type) => {
      const code = `import type { ${type} } from '../../../db/types.js';\nexport type T = ${type};\n`;
      expect(await restricted(file, code)).toHaveLength(1);
    },
    60_000,
  );
});
