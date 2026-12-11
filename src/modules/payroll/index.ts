import type { RequestHandler } from 'express';

import type { UnitOfWork } from '../../db/unit-of-work.js';
import type { Clock } from '../../shared/clock.js';
import type { ModuleRouter } from '../../shared/http.js';
import type { IdGenerator } from '../../shared/ids.js';
import type { Logger } from '../../shared/logger.js';
import type { Role } from '../../shared/types.js';
import { createExportController } from './controllers/export.controller.js';
import type { BonusPort } from './ports/bonus.port.js';
import type { OrganizationPort } from './ports/organization.port.js';
import { exportLogRepository } from './repositories/export-log.repository.kysely.js';
import { createPayrollRouter } from './routes.js';
import { createPayrollService } from './services/payroll.service.js';

export type { ApprovedAllocation, BonusPort } from './ports/bonus.port.js';
export type { OrganizationPort } from './ports/organization.port.js';

export interface PayrollModuleDeps {
  readonly uow: UnitOfWork;
  readonly bonus: BonusPort;
  readonly organization: OrganizationPort;
  readonly clock: Clock;
  readonly newId: IdGenerator;
  readonly logger: Logger;
  readonly authenticate: RequestHandler;
  readonly requireRole: (...roles: Role[]) => RequestHandler;
  readonly exportRateLimitPerMinute: number;
}

export function createPayrollModule(deps: PayrollModuleDeps): { readonly router: ModuleRouter } {
  const service = createPayrollService({ ...deps, exportLog: exportLogRepository });
  return {
    router: { basePath: '/api/payroll', router: createPayrollRouter(createExportController(service), deps) },
  };
}
