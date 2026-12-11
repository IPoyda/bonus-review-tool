import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit as expressRateLimit } from 'express-rate-limit';

import { AppError } from '../shared/errors.js';

export interface RateLimitOptions {
  readonly limit: number;
  readonly windowMs?: number;
  readonly by?: 'ip' | 'user';
}

export function rateLimit(options: RateLimitOptions): RequestHandler {
  return expressRateLimit({
    windowMs: options.windowMs ?? 60_000,
    limit: options.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req: Request) =>
      options.by === 'user' && req.principal !== undefined
        ? `user:${req.principal.userId}`
        : ipKeyGenerator(req.ip ?? 'unknown'),
    handler: (_req, _res, next) => {
      next(new AppError('RATE_LIMITED', 'Too many requests; please slow down'));
    },
  });
}
