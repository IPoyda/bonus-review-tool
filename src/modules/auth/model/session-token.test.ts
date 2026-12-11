import { describe, expect, it } from 'vitest';

import type { UserId } from '../../../shared/types.js';
import { signSession, verifySession } from './session-token.js';

const SECRET = 's'.repeat(32);
const claims = { sub: '0190a000-0001-7000-8000-000000000001' as UserId, sv: 1, iat: 1_000, exp: 2_000 };

describe('session token (SPEC-006, AC-006.2)', () => {
  it('round-trips a valid token before expiry', () => {
    expect(verifySession(signSession(claims, SECRET), SECRET, 1_500)).toEqual(claims);
  });

  it('carries no email or role, only the user id and session version (AC-006.4)', () => {
    const [payload = ''] = signSession(claims, SECRET).split('.');
    expect(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))).toEqual(claims);
  });

  it('rejects a tampered payload', () => {
    const [, signature] = signSession(claims, SECRET).split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...claims, sub: '0190a000-0001-7000-8000-000000000004' }),
    ).toString('base64url');
    expect(verifySession(`${forged}.${signature ?? ''}`, SECRET, 1_500)).toBeNull();
  });

  it('rejects a wrong signature or another secret', () => {
    const token = signSession(claims, SECRET);
    expect(verifySession(`${token.slice(0, -2)}xx`, SECRET, 1_500)).toBeNull();
    expect(verifySession(token, 't'.repeat(32), 1_500)).toBeNull();
  });

  it('rejects an expired token', () => {
    expect(verifySession(signSession(claims, SECRET), SECRET, 2_000)).toBeNull();
  });

  it.each(['', 'abc', 'a.b.c', '.', 'eyJ9.', `${Buffer.from('not json').toString('base64url')}.sig`])(
    'rejects a malformed token %j',
    (token) => {
      expect(verifySession(token, SECRET, 1_500)).toBeNull();
    },
  );

  it('rejects well-signed payloads with the wrong shape', () => {
    const odd = { sub: 'not-a-uuid', sv: '1', iat: 1_000, exp: 2_000 } as unknown as typeof claims;
    expect(verifySession(signSession(odd, SECRET), SECRET, 1_500)).toBeNull();
  });
});
