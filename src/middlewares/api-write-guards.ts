import type { Request, RequestHandler } from 'express';

import { AppError } from '../shared/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const isApiWrite = (req: Request): boolean =>
  !SAFE_METHODS.has(req.method) && req.path.toLowerCase().startsWith('/api/');

export function originCheck(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    if (!isApiWrite(req)) {
      next();
      return;
    }
    const origin = req.get('origin');
    next(
      origin !== undefined && allowed.has(origin)
        ? undefined
        : new AppError('FORBIDDEN', 'Cross-origin request rejected'),
    );
  };
}

const hasBody = (req: Request): boolean =>
  req.headers['transfer-encoding'] !== undefined || Number(req.headers['content-length'] ?? '0') > 0;

export const jsonOnly: RequestHandler = (req, _res, next) => {
  next(
    isApiWrite(req) && hasBody(req) && req.is('application/json') === false
      ? new AppError('UNSUPPORTED_MEDIA_TYPE', 'Request body must be application/json')
      : undefined,
  );
};
