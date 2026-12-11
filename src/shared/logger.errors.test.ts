import { Writable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { createLogger, serializeError } from './logger.js';

const SECRET_AMOUNT = '-12345.67';
const SECRET_TEXT = 'TOP SECRET JUSTIFICATION';
const SECRET_EMAIL = 'josé@example.com';

function mysqlLikeError(): Error {
  return Object.assign(
    new Error(`Check constraint 'ck_allocations_amount' is violated. value ${SECRET_AMOUNT}`),
    {
      code: 'ER_CHECK_CONSTRAINT_VIOLATED',
      errno: 3819,
      sqlState: 'HY000',
      sqlMessage: `Check constraint 'ck_allocations_amount' is violated. ${SECRET_TEXT}`,
      sql: `update allocations set amount = '${SECRET_AMOUNT}', justification = '${SECRET_TEXT}'`,
    },
  );
}

function postgresLikeError(): Error {
  class DatabaseError extends Error {}
  return Object.assign(new DatabaseError(`duplicate key value violates unique constraint "uq_users_email"`), {
    code: '23505',
    severity: 'ERROR',
    constraint: 'uq_users_email',
    table: 'users',
    detail: `Key (email)=(${SECRET_EMAIL}) already exists.`,
    where: `row (${SECRET_AMOUNT}, ${SECRET_TEXT})`,
  });
}

function capture() {
  const lines: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString('utf8'));
      done();
    },
  });
  return {
    logger: createLogger({ level: 'debug', service: 'test', env: 'test' }, sink),
    text: () => lines.join(''),
  };
}

describe('error serialization (S9)', () => {
  it.each([
    ['mysql2-style', mysqlLikeError()],
    ['pg-style', postgresLikeError()],
  ])('keeps only codes and constraint names of a %s driver error', (_label, error) => {
    const { logger, text } = capture();
    logger.error({ err: error, requestId: 'r-1' }, 'unhandled error');
    const output = text();
    for (const secret of [SECRET_AMOUNT, SECRET_TEXT, SECRET_EMAIL]) {
      expect(output).not.toContain(secret);
    }
    expect(output).toMatch(/"code":"(ER_CHECK_CONSTRAINT_VIOLATED|23505)"/);
    expect(output).toContain('"database":true');
  });

  it('keeps the message and stack frames of ordinary programming errors', () => {
    const serialized = serializeError(new TypeError('cannot read properties of undefined'));
    expect(serialized).toMatchObject({ type: 'TypeError', message: 'cannot read properties of undefined' });
    expect(String(serialized.stack)).toContain('logger.errors.test.ts');
  });

  it('drops the message line from the stack of a driver error (the stack repeats the message)', () => {
    const serialized = serializeError(mysqlLikeError());
    expect(JSON.stringify(serialized)).not.toContain(SECRET_AMOUNT);
    expect(serialized.message).toBeUndefined();
  });

  it('follows `cause` chains, sanitizing each link', () => {
    const wrapped = new Error('save failed', { cause: postgresLikeError() });
    const output = JSON.stringify(serializeError(wrapped));
    expect(output).toContain('save failed');
    expect(output).toContain('uq_users_email');
    expect(output).not.toContain(SECRET_EMAIL);
  });

  it('never logs a thrown non-Error value verbatim', () => {
    expect(JSON.stringify(serializeError(`salary is ${SECRET_AMOUNT}`))).not.toContain(SECRET_AMOUNT);
  });
});
