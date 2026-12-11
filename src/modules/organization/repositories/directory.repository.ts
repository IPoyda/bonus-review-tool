import type { ModuleExecutor } from '../../../db/connection.js';
import type { DialectHelpers } from '../../../db/dialect.js';
import type { OrganizationTables } from '../../../db/types.js';
import type { EmployeeId, UserId } from '../../../shared/types.js';
import type { EmployeeRecord, TeamScope, TeamSummary } from '../model/directory.js';

export type OrganizationExecutor = ModuleExecutor<OrganizationTables>;

export interface DirectoryRepository {
  teamsManagedBy(db: OrganizationExecutor, userId: UserId): Promise<readonly TeamSummary[]>;
  listTeams(db: OrganizationExecutor, scope: TeamScope): Promise<readonly TeamSummary[]>;
  listEmployees(
    db: OrganizationExecutor,
    helpers: DialectHelpers,
    scope: TeamScope,
    search: string,
  ): Promise<readonly EmployeeRecord[]>;
  findEmployees(db: OrganizationExecutor, ids: readonly EmployeeId[]): Promise<readonly EmployeeRecord[]>;
}
