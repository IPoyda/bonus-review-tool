import type { Insertable, Transaction } from 'kysely';

import type { DatabaseHandle } from '../connection.js';
import type { DB } from '../types.js';
import { allocations, cycles, employees, teamBudgets, teams, users } from './data.js';

export interface SeedResult {
  readonly inserted: Readonly<Record<string, number>>;
}

type SeededById = 'users' | 'teams' | 'employees' | 'cycles' | 'allocations';

async function insertMissingById<T extends SeededById>(
  trx: Transaction<DB>,
  table: T,
  rows: readonly (Insertable<DB[T]> & { readonly id: string })[],
): Promise<number> {
  const existing = await trx
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- collapses the generic table type so Kysely resolves `id`
    .selectFrom(table as SeededById)
    .select('id')
    .where(
      'id',
      'in',
      rows.map((row) => row.id),
    )
    .execute();
  const present = new Set(existing.map((row) => row.id));
  const missing = rows.filter((row) => !present.has(row.id));
  if (missing.length > 0) {
    await trx.insertInto(table).values(missing).execute();
  }
  return missing.length;
}

async function insertMissingBudgets(trx: Transaction<DB>): Promise<number> {
  const existing = await trx.selectFrom('team_budgets').select(['team_id', 'cycle_id']).execute();
  const present = new Set(existing.map((row) => `${row.team_id}/${row.cycle_id}`));
  const missing = teamBudgets.filter((row) => !present.has(`${row.team_id}/${row.cycle_id}`));
  if (missing.length > 0) {
    await trx.insertInto('team_budgets').values(missing).execute();
  }
  return missing.length;
}

export async function seed(handle: DatabaseHandle): Promise<SeedResult> {
  return handle.db.transaction().execute(async (trx) => ({
    inserted: {
      users: await insertMissingById(trx, 'users', users),
      teams: await insertMissingById(trx, 'teams', teams),
      employees: await insertMissingById(trx, 'employees', employees),
      cycles: await insertMissingById(trx, 'cycles', cycles),
      team_budgets: await insertMissingBudgets(trx),
      allocations: await insertMissingById(trx, 'allocations', allocations),
    },
  }));
}
