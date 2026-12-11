import type { RequestHandler } from 'express';

import { AppError } from '../../shared/errors.js';
import type { Role } from '../../shared/types.js';
import { SESSION_COOKIE } from './model/session-token.js';
import type { AuthService } from './services/auth.service.js';

function readCookie(header: string | undefined, name: string): string | undefined {
  if (header === undefined) {
    return undefined;
  }
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim();
    }
  }
  return undefined;
}

export function createAuthenticate(auth: AuthService): RequestHandler {
  return async (req, _res, next) => {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    const principal = token === undefined ? null : await auth.resolve(token);
    if (principal === null) {
      next(new AppError('UNAUTHENTICATED', 'Authentication required'));
      return;
    }
    req.principal = principal;
    next();
  };
}

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    next(
      req.principal !== undefined && roles.includes(req.principal.role)
        ? undefined
        : new AppError('FORBIDDEN', 'Not allowed for this role'),
    );
  };
}
