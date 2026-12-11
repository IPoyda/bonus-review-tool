import { Router, type RequestHandler } from 'express';

import { rateLimit } from '../../middlewares/rate-limit.js';
import type { Role } from '../../shared/types.js';
import type { createExportController } from './controllers/export.controller.js';

export function createPayrollRouter(
  exports: ReturnType<typeof createExportController>,
  deps: {
    authenticate: RequestHandler;
    requireRole: (...roles: Role[]) => RequestHandler;
    exportRateLimitPerMinute: number;
  },
): Router {
  const router = Router();
  router.post(
    '/exports',
    deps.authenticate,
    deps.requireRole('people'),
    rateLimit({ limit: deps.exportRateLimitPerMinute, by: 'user' }),
    exports.create,
  );
  return router;
}
