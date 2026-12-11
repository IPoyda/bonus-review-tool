import type { EmployeeRecord, TeamScope, TeamSummary } from '../../organization/index.js';
import type { EmployeeId, Principal } from '../../../shared/types.js';

export type { EmployeeRecord, TeamScope, TeamSummary };

export interface OrganizationPort {
  scopeFor(principal: Principal): Promise<TeamScope>;
  getEmployee(id: EmployeeId): Promise<EmployeeRecord | null>;
  getEmployees(ids: readonly EmployeeId[]): Promise<ReadonlyMap<EmployeeId, EmployeeRecord>>;
  listEmployees(scope: TeamScope, search: string): Promise<readonly EmployeeRecord[]>;
  listTeams(scope: TeamScope): Promise<readonly TeamSummary[]>;
}

export const inScope = (scope: TeamScope, teamId: string): boolean =>
  scope.kind === 'all' || scope.teamIds.some((id) => id === teamId);
