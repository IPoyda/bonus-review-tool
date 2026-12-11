import { Router, type RequestHandler } from 'express';

import type { Role } from '../../shared/types.js';
import type { createAllocationController } from './controllers/allocation.controller.js';
import type { createReviewController } from './controllers/review.controller.js';

export interface BonusRouteDeps {
  readonly authenticate: RequestHandler;
  readonly requireRole: (...roles: Role[]) => RequestHandler;
}

export function createBonusRouter(
  allocations: ReturnType<typeof createAllocationController>,
  reviews: ReturnType<typeof createReviewController>,
  deps: BonusRouteDeps,
): Router {
  const router = Router();
  router.get('/review-sheet', deps.authenticate, reviews.sheet);
  router.get('/allocations/:allocationId/history', deps.authenticate, reviews.history);
  router.put('/employees/:employeeId/allocation', deps.authenticate, allocations.save);
  router.post(
    '/allocations/:allocationId/approve',
    deps.authenticate,
    deps.requireRole('people'),
    allocations.approve,
  );
  return router;
}
