import { afterAll, beforeAll, beforeEach, describe, inject } from 'vitest';

import { createDatabaseHandle, type DatabaseHandle } from '../../src/db/connection.js';
import { TABLES_IN_FK_ORDER } from '../../src/db/types.js';
import { DIALECTS, type Dialect } from '../../src/shared/types.js';

export function openDatabase(dialect: Dialect, poolSize = 4): DatabaseHandle {
  return createDatabaseHandle(dialect, inject('databaseUrls')[dialect], { poolSize });
}

export async function resetDatabase(handle: DatabaseHandle): Promise<void> {
  for (const table of [...TABLES_IN_FK_ORDER].reverse()) {
    await handle.db.deleteFrom(table).execute();
  }
}

export function describeOnBothDialects(name: string, suite: (db: () => DatabaseHandle) => void): void {
  for (const dialect of DIALECTS) {
    describe(`${name} [${dialect}]`, () => {
      let handle: DatabaseHandle | undefined;
      beforeAll(() => {
        handle = openDatabase(dialect);
      });
      afterAll(async () => {
        await handle?.close();
      });
      beforeEach(async () => {
        if (handle) {
          await resetDatabase(handle);
        }
      });
      suite(() => {
        if (!handle) {
          throw new Error('database handle not ready');
        }
        return handle;
      });
    });
  }
}
