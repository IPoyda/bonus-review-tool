import type { Router } from 'express';

import type { ReportedFlags } from './controllers/health.controller.js';
import type { HealthCheck } from './model/health.js';
import { createHealthRouter } from './routes.js';
import { createReadinessService } from './services/readiness.service.js';

export type { CheckStatus, HealthCheck } from './model/health.js';
export type { ReportedFlags } from './controllers/health.controller.js';

export interface HealthModuleDeps {
  readonly checks: readonly HealthCheck[];
  readonly flags: ReportedFlags;
  readonly checkTimeoutMs?: number;
}

export function createHealthModule(deps: HealthModuleDeps): { readonly router: Router } {
  const service = createReadinessService(deps.checks, deps.checkTimeoutMs);
  return { router: createHealthRouter(service, deps.flags) };
}
