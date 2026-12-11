import { createHmac, timingSafeEqual } from 'node:crypto';

import { validate as isUuid } from 'uuid';

import type { UserId } from '../../../shared/types.js';

export const SESSION_COOKIE = 'brt_session';

export interface SessionClaims {
  readonly sub: UserId;
  readonly sv: number;
  readonly iat: number;
  readonly exp: number;
}

const sign = (payload: string, secret: string): Buffer =>
  createHmac('sha256', secret).update(payload).digest();

export function signSession(claims: SessionClaims, secret: string): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${sign(payload, secret).toString('base64url')}`;
}

function isClaims(value: unknown): value is SessionClaims {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    typeof v.sub === 'string' &&
    isUuid(v.sub) &&
    Number.isSafeInteger(v.sv) &&
    Number.isSafeInteger(v.iat) &&
    Number.isSafeInteger(v.exp)
  );
}

export function verifySession(token: string, secret: string, nowSeconds: number): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [payload = '', signature = ''] = parts;
  const expected = sign(payload, secret);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!isClaims(claims) || claims.exp <= nowSeconds) {
    return null;
  }
  return { sub: claims.sub, sv: claims.sv, iat: claims.iat, exp: claims.exp };
}
