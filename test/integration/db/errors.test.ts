import { Writable } from 'node:stream';

import type { Kysely } from 'kysely';
import { expect, it } from 'vitest';

import { classifyDbError, violatedConstraint, type DbErrorKind } from '../../../src/db/errors.js';
import type { DB } from '../../../src/db/types.js';
import { newId } from '../../../src/shared/ids.js';
import { createLogger } from '../../../src/shared/logger.js';
import { describeOnBothDialects } from '../../helpers/databases.js';

const NOW = new Date('2026-12-01T09:00:00.000Z');
const SECRET_AMOUNT = '-12345.67';
const SECRET_TEXT = 'TOP SECRET JUSTIFICATION';

async function failure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the database to reject the write');
}

async function setup(db: Kysely<DB>) {
  const team = newId();
  const employee = newId();
  await db
    .insertInto('teams')
    .values({ id: team, name: 'T', manager_user_id: newId(), created_at: NOW })
    .execute();
  await db
    .insertInto('employees')
    .values({
      id: employee,
      name: 'E',
      email: 'e@example.com',
      title: null,
      team_id: team,
      base_salary: '50000.00',
      rating: null,
      created_at: NOW,
    })
    .execute();
  await db.insertInto('cycles').values({ id: '2026', status: 'open', created_at: NOW }).execute();
  const allocation = (amount: string, justification: string) =>
    db
      .insertInto('allocations')
      .values({
        id: newId(),
        employee_id: employee,
        team_id: team,
        cycle_id: '2026',
        amount,
        justification,
        status: 'pending',
        version: 1,
        created_by: newId(),
        created_at: NOW,
        updated_by: newId(),
        updated_at: NOW,
        approved_by: null,
        approved_at: null,
      })
      .execute();
  return { team, employee, allocation };
}

describeOnBothDialects('database errors', (handle) => {
  it.each<[string, DbErrorKind, string]>([
    ['CHECK', 'check_violation', 'ck_allocations_amount'],
    ['UNIQUE', 'unique_violation', 'uq_allocations_employee_cycle'],
    ['FOREIGN KEY', 'foreign_key_violation', 'fk_employees_team'],
  ])('classifies a %s violation and names the constraint', async (_label, kind, constraint) => {
    const { db } = handle();
    const { allocation } = await setup(db);
    let error: unknown;
    if (kind === 'check_violation') {
      error = await failure(allocation(SECRET_AMOUNT, SECRET_TEXT));
    }
    if (kind === 'unique_violation') {
      await allocation('100.00', 'first');
      error = await failure(allocation('200.00', SECRET_TEXT));
    }
    if (kind === 'foreign_key_violation') {
      error = await failure(
        db
          .insertInto('employees')
          .values({
            id: newId(),
            name: 'Ghost',
            email: 'g@example.com',
            title: null,
            team_id: newId(),
            base_salary: '1.00',
            rating: null,
            created_at: NOW,
          })
          .execute(),
      );
    }
    expect(classifyDbError(error)).toBe(kind);
    expect(violatedConstraint(error)).toBe(constraint);
  });

  it('S9: logging a real failing write ships no amount or justification', async () => {
    const { db } = handle();
    const { allocation } = await setup(db);
    const error = await failure(allocation(SECRET_AMOUNT, SECRET_TEXT));

    const lines: string[] = [];
    const sink = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString('utf8'));
        done();
      },
    });
    createLogger({ level: 'info', service: 'test', env: 'test' }, sink).error(
      { err: error },
      'unhandled error',
    );
    const output = lines.join('');
    expect(output).not.toContain(SECRET_AMOUNT);
    expect(output).not.toContain('12345.67');
    expect(output).not.toContain(SECRET_TEXT);
    expect(output).toContain('"database":true');
  });
});
