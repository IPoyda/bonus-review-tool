import type { Transaction } from 'kysely';

import type { DatabaseHandle } from './connection.js';
import type { DB } from './types.js';

export interface UnitOfWork {
  run<T>(work: (trx: Transaction<DB>) => Promise<T>): Promise<T>;
}

export function createUnitOfWork(database: DatabaseHandle): UnitOfWork {
  return {
    // MySQL's default REPEATABLE READ returns stale rows after a lock and deadlocks "lock, then insert";
    // READ COMMITTED makes both databases behave the same (port map).
    run: (work) => database.db.transaction().setIsolationLevel('read committed').execute(work),
  };
}
