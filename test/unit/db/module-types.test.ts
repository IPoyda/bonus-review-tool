import { DummyDriver, Kysely, MysqlAdapter, MysqlIntrospector, MysqlQueryCompiler } from 'kysely';
import { describe, expect, it } from 'vitest';

import { scopeTo } from '../../../src/db/connection.js';
import { dialectHelpers } from '../../../src/db/dialect.js';
import type { BonusTables, DB, OrganizationTables } from '../../../src/db/types.js';

const fullDb = new Kysely<DB>({
  dialect: {
    createAdapter: () => new MysqlAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (db) => new MysqlIntrospector(db),
    createQueryCompiler: () => new MysqlQueryCompiler(),
  },
});

describe('module-scoped executors (ADR-0001, SPEC-005)', () => {
  it("lets a module query its own tables and not another module's", () => {
    const bonus = scopeTo<BonusTables>(fullDb);
    expect(bonus.selectFrom('allocations').select('amount').compile().sql).toBe(
      'select `amount` from `allocations`',
    );
    // @ts-expect-error employees belongs to the organization module
    expect(() => bonus.selectFrom('employees').compile()).toBeDefined();

    const organization = scopeTo<OrganizationTables>(fullDb);
    // @ts-expect-error allocations belongs to the bonus module
    expect(() => organization.selectFrom('allocations').compile()).toBeDefined();
  });

  it('binds dialect helpers to a database and keeps search terms as parameters', () => {
    const query = fullDb
      .selectFrom('employees')
      .select('name')
      .where(dialectHelpers('mysql').containsInsensitive('name', "50%_off!'"))
      .compile();
    expect(query.sql).toBe('select `name` from `employees` where `name` LIKE ? ESCAPE ?');
    expect(query.parameters).toEqual(["%50!%!_off!!'%", '!']);
  });
});
