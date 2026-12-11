import { sql } from 'kysely';
import { afterAll, describe, expect, it } from 'vitest';

import { DIALECTS, type Dialect } from '../../../src/shared/types.js';
import { openDatabase } from '../../helpers/databases.js';

const EXPECTED_VERSION: Record<Dialect, RegExp> = {
  mysql: /^8\.4\./,
  postgres: /^PostgreSQL 16\./,
};

describe('R5 / AC-017.2: integration tests run on real servers', () => {
  const handles = DIALECTS.map((dialect) => [dialect, openDatabase(dialect, 1)] as const);
  afterAll(async () => {
    await Promise.all(handles.map(([, handle]) => handle.close()));
  });

  it('covers MySQL and PostgreSQL', () => {
    expect([...DIALECTS].sort()).toEqual(['mysql', 'postgres']);
  });

  it.each(handles)('%s answers with the pinned server version', async (dialect, handle) => {
    const { rows } = await sql<{ v: string }>`SELECT VERSION() AS v`.execute(handle.db);
    expect(rows[0]?.v).toMatch(EXPECTED_VERSION[dialect]);
  });
});
