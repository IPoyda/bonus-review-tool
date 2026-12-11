import type { AppConfig } from './config/index.js';
import { type DatabaseHandle, ping } from './db/connection.js';
import { createUnitOfWork } from './db/unit-of-work.js';
import { createAuthModule } from './modules/auth/index.js';
import { createBonusModule } from './modules/bonus/index.js';
import type { HealthCheck } from './modules/health/index.js';
import { createOrganizationModule, scopeFor } from './modules/organization/index.js';
import { createPayrollModule } from './modules/payroll/index.js';
import { type Clock, systemClock } from './shared/clock.js';
import type { ModuleRouter } from './shared/http.js';
import { type IdGenerator, newId as defaultNewId } from './shared/ids.js';
import type { Logger } from './shared/logger.js';

export interface Runtime {
  readonly config: AppConfig;
  readonly database: DatabaseHandle;
  readonly logger: Logger;
  readonly clock?: Clock;
  readonly newId?: IdGenerator;
}

export function createModules(runtime: Runtime): { modules: ModuleRouter[]; health: HealthCheck[] } {
  const { config, database } = runtime;
  const clock = runtime.clock ?? systemClock;
  const newId = runtime.newId ?? defaultNewId;
  const uow = createUnitOfWork(database);

  const auth = createAuthModule({
    db: database.db,
    uow,
    clock,
    mode: config.auth.mode,
    sessionSecret: config.auth.sessionSecret,
    sessionTtlMinutes: config.auth.sessionTtlMinutes,
    loginRateLimitPerMinute: config.auth.loginRateLimitPerMinute,
    secureCookies: config.env === 'production',
  });

  const organization = createOrganizationModule({
    read: database,
    authenticate: auth.authenticate,
  });

  const bonus = createBonusModule({
    read: database,
    uow,
    clock,
    newId,
    organization: {
      scopeFor: (principal) => scopeFor(principal, organization.api),
      getEmployee: (id) => organization.api.getEmployee(id),
      getEmployees: (ids) => organization.api.getEmployees(ids),
      listEmployees: (scope, search) => organization.api.listEmployees(scope, search),
      listTeams: (scope) => organization.api.listTeams(scope),
    },
    users: { getUsers: (ids) => auth.api.getUsers(ids) },
    authenticate: auth.authenticate,
    requireRole: auth.requireRole,
  });

  const payroll = createPayrollModule({
    uow,
    clock,
    newId,
    logger: runtime.logger,
    bonus: {
      openCycleId: async () => (await bonus.api.openCycle())?.id ?? null,
      cycleExists: async (id) => (await bonus.api.cycle(id)) !== null,
      listApproved: async (cycleId) =>
        (await bonus.api.listApproved(cycleId)).map((a) => ({
          employeeId: a.employeeId,
          amountCents: a.amountCents,
          approvedAt: a.approvedAt ?? a.updatedAt,
        })),
    },
    organization: { getEmployees: (ids) => organization.api.getEmployees(ids) },
    exportRateLimitPerMinute: config.payroll.exportRateLimitPerMinute,
    authenticate: auth.authenticate,
    requireRole: auth.requireRole,
  });

  const health: HealthCheck[] = [
    { name: `database:${database.dialect}`, critical: true, check: () => ping(database) },
  ];

  return { modules: [auth.router, organization.router, bonus.router, payroll.router], health };
}
