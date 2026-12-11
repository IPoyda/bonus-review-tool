import { Router } from 'express';

import { liveness, readiness, type ReportedFlags } from './controllers/health.controller.js';
import type { ReadinessService } from './services/readiness.service.js';

export function createHealthRouter(service: ReadinessService, flags: ReportedFlags): Router {
  const router = Router();
  router.get('/healthz', liveness);
  router.get('/readyz', readiness(service, flags));
  return router;
}
