import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';

import { createLogger, REDACTED_KEYS, redactionPaths } from './logger.js';

function captureLogger() {
  const lines: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(...chunk.toString('utf8').trim().split('\n'));
      done();
    },
  });
  const logger = createLogger({ level: 'debug', service: 'test', env: 'test' }, sink);
  return { logger, output: () => lines.join('\n') };
}

const SALARY = '95000.00';
const BONUS = '12345.67';
const JUSTIFICATION = 'Led the card payments migration';

describe('logger redaction (SPEC-003, AC-003.3)', () => {
  it.each<[string, Record<string, unknown>]>([
    ['top-level fields', { amount: BONUS, justification: JUSTIFICATION, baseSalary: SALARY }],
    ['one level deep', { allocation: { amount: BONUS, justification: JUSTIFICATION } }],
    ['two levels deep', { row: { employee: { baseSalary: SALARY, base_salary: SALARY } } }],
    [
      'history-shaped fields',
      { change: { oldAmount: BONUS, newAmount: SALARY, newJustification: JUSTIFICATION } },
    ],
    ['nested error-like details', { failure: { details: { amount: BONUS, budget: SALARY } } }],
  ])('masks %s', (_label, payload) => {
    const { logger, output } = captureLogger();
    logger.info(payload, 'event');
    const text = output();
    expect(text).toContain('[REDACTED]');
    for (const secret of [SALARY, BONUS, JUSTIFICATION]) {
      expect(text).not.toContain(secret);
    }
  });

  it('drops the details of an error logged under `err` (the err serializer keeps type, message, code)', () => {
    const { logger, output } = captureLogger();
    const error = Object.assign(new Error('rule failed'), { details: { amount: BONUS, budget: SALARY } });
    logger.error({ err: error }, 'failed');
    const text = output();
    expect(text).toContain('rule failed');
    for (const secret of [SALARY, BONUS]) {
      expect(text).not.toContain(secret);
    }
  });

  it('masks credentials and cookies in headers', () => {
    const { logger, output } = captureLogger();
    logger.info(
      {
        req: { headers: { cookie: 'brt_session=abc', authorization: 'Bearer xyz' } },
        res: { headers: { 'set-cookie': 'brt_session=abc' } },
      },
      'headers',
    );
    expect(output()).not.toMatch(/brt_session=abc|Bearer xyz/);
  });

  it('keeps identifiers, which are what logs should carry instead of values', () => {
    const { logger, output } = captureLogger();
    logger.info({ allocationId: 'a-1', employeeId: 'e-1', amount: BONUS }, 'saved');
    const entry = JSON.parse(output()) as Record<string, unknown>;
    expect(entry).toMatchObject({
      allocationId: 'a-1',
      employeeId: 'e-1',
      amount: '[REDACTED]',
      service: 'test',
      level: 'info',
    });
  });

  it('generates paths for every key at depths 0, 1 and 2', () => {
    const paths = redactionPaths();
    for (const key of REDACTED_KEYS) {
      const segment = /^[A-Za-z_$][\w$]*$/.test(key) ? key : `["${key}"]`;
      const join = (prefix: string) =>
        segment.startsWith('[') ? `${prefix}${segment}` : `${prefix}.${segment}`;
      expect(paths).toEqual(expect.arrayContaining([segment, join('*'), join('*.*')]));
    }
  });
});
