import { version as uuidVersion } from 'uuid';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { newId, parseUuid } from './ids.js';
import type { AllocationId, EmployeeId, TeamId, UserId, Uuid } from './types.js';

const CANONICAL_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SAMPLE = '0190a000-0003-7000-8000-000000000002';

describe('newId (ADR-0005)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ADR-0005: returns RFC 9562 version-7, variant-10 IDs in lower-case canonical form', () => {
    for (let i = 0; i < 1_000; i += 1) {
      const id = newId();
      expect(id).toMatch(CANONICAL_V7);
      expect(uuidVersion(id)).toBe(7);
    }
  });

  it('ADR-0005: carries the creation time in its first 48 bits', () => {
    const before = Date.now();
    const id = newId();
    const after = Date.now();
    const embedded = parseInt(id.replaceAll('-', '').slice(0, 12), 16);
    expect(embedded).toBeGreaterThanOrEqual(before);
    expect(embedded).toBeLessThanOrEqual(after);
  });

  it('ADR-0005: IDs from one process sort in creation order within one millisecond, and when the clock steps back', () => {
    const future = Date.now() + 60_000;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(future);
    const sameMillisecond = Array.from({ length: 10_000 }, () => newId());
    vi.setSystemTime(future - 1_000);
    const afterStepBack = Array.from({ length: 100 }, () => newId());
    const all = [...sameMillisecond, ...afterStepBack];
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(all);
  });
});

describe('parseUuid (AC-005.5)', () => {
  it('AC-005.5: accepts the canonical form in any letter case and returns it in lower case', () => {
    expect(parseUuid(SAMPLE)).toBe(SAMPLE);
    expect(parseUuid(SAMPLE.toUpperCase())).toBe(SAMPLE);
    expect(parseUuid('0190A000-0003-7000-8000-00000000000a')).toBe('0190a000-0003-7000-8000-00000000000a');
  });

  it.each<[string, unknown]>([
    ['braces', `{${SAMPLE}}`],
    ['no hyphens', SAMPLE.replaceAll('-', '')],
    ['a URN', `urn:uuid:${SAMPLE}`],
    ['surrounding spaces', ` ${SAMPLE} `],
    ['a trailing newline', `${SAMPLE}\n`],
    ['a non-hex digit', SAMPLE.replace('a', 'g')],
    ['too short', SAMPLE.slice(0, 35)],
    ['an empty string', ''],
    ['a number', 42],
    ['null', null],
    ['an array', [SAMPLE]],
  ])('AC-005.5: rejects %s', (_label, value) => {
    expect(parseUuid(value)).toBeNull();
  });
});

describe('branded ID types (ADR-0005, docs/specs/README.md)', () => {
  it('keeps ID kinds apart at compile time', () => {
    const user = parseUuid(SAMPLE) as UserId;
    const takesEmployee = (id: EmployeeId): string => id;
    const takesUuid = (id: Uuid): string => id;
    // @ts-expect-error a UserId is not an EmployeeId
    takesEmployee(user);
    // @ts-expect-error a TeamId is not an EmployeeId
    takesEmployee(user as unknown as TeamId);
    // @ts-expect-error an AllocationId is not an EmployeeId
    takesEmployee(user as unknown as AllocationId);
    // @ts-expect-error a plain string is not an ID
    takesUuid(SAMPLE);
    expect(takesUuid(user)).toBe(SAMPLE);
  });
});
