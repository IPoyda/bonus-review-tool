import type { RequestHandler } from 'express';

import type { DatabaseHandle } from '../../db/connection.js';
import type { ModuleRouter } from '../../shared/http.js';
import type { EmployeeId, Principal, UserId } from '../../shared/types.js';
import { createTeamsController } from './controllers/teams.controller.js';
import {
  scopeFor as scopeForPrincipal,
  type EmployeeRecord,
  type TeamScope,
  type TeamSummary,
} from './model/directory.js';
import { directoryRepository } from './repositories/directory.repository.kysely.js';
import { createOrganizationRouter } from './routes.js';
import { createDirectoryService } from './services/directory.service.js';

export type { EmployeeRecord, TeamScope, TeamSummary } from './model/directory.js';

export interface OrganizationApi {
  getTeamsManagedBy(userId: UserId): Promise<readonly TeamSummary[]>;
  listTeams(scope: TeamScope): Promise<readonly TeamSummary[]>;
  listEmployees(scope: TeamScope, search?: string): Promise<readonly EmployeeRecord[]>;
  getEmployee(id: EmployeeId): Promise<EmployeeRecord | null>;
  getEmployees(ids: readonly EmployeeId[]): Promise<ReadonlyMap<EmployeeId, EmployeeRecord>>;
}

export const scopeFor = (
  principal: Principal,
  api: Pick<OrganizationApi, 'getTeamsManagedBy'>,
): Promise<TeamScope> => scopeForPrincipal(principal, (userId) => api.getTeamsManagedBy(userId));

export function createOrganizationModule(deps: { read: DatabaseHandle; authenticate: RequestHandler }): {
  readonly api: OrganizationApi;
  readonly router: ModuleRouter;
} {
  const service = createDirectoryService({ read: deps.read, repository: directoryRepository });
  return {
    api: service,
    router: {
      basePath: '/api',
      router: createOrganizationRouter(createTeamsController(service), deps.authenticate),
    },
  };
}
