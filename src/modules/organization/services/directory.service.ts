import { scopeTo, type DatabaseHandle } from '../../../db/connection.js';
import type { OrganizationTables } from '../../../db/types.js';
import { AppError } from '../../../shared/errors.js';
import type { EmployeeId, UserId } from '../../../shared/types.js';
import {
  type EmployeeRecord,
  hasControlCharacters,
  MAX_SEARCH_LENGTH,
  type TeamScope,
  type TeamSummary,
} from '../model/directory.js';
import type { DirectoryRepository } from '../repositories/directory.repository.js';

export interface DirectoryService {
  getTeamsManagedBy(userId: UserId): Promise<readonly TeamSummary[]>;
  listTeams(scope: TeamScope): Promise<readonly TeamSummary[]>;
  listEmployees(scope: TeamScope, search?: string): Promise<readonly EmployeeRecord[]>;
  getEmployee(id: EmployeeId): Promise<EmployeeRecord | null>;
  getEmployees(ids: readonly EmployeeId[]): Promise<ReadonlyMap<EmployeeId, EmployeeRecord>>;
}

export function createDirectoryService(deps: {
  read: DatabaseHandle;
  repository: DirectoryRepository;
}): DirectoryService {
  const db = scopeTo<OrganizationTables>(deps.read.db);
  const repo = deps.repository;

  return {
    getTeamsManagedBy: (userId: UserId): Promise<readonly TeamSummary[]> => repo.teamsManagedBy(db, userId),

    listTeams: (scope: TeamScope): Promise<readonly TeamSummary[]> => repo.listTeams(db, scope),

    async listEmployees(scope: TeamScope, search = ''): Promise<readonly EmployeeRecord[]> {
      const term = search.trim();
      if (term.length > MAX_SEARCH_LENGTH) {
        throw new AppError(
          'VALIDATION_FAILED',
          `Search term must be at most ${String(MAX_SEARCH_LENGTH)} characters`,
          {
            fields: ['search'],
          },
        );
      }
      if (hasControlCharacters(term)) {
        throw new AppError('VALIDATION_FAILED', 'Search term must not contain control characters', {
          fields: ['search'],
        });
      }
      return repo.listEmployees(db, deps.read.helpers, scope, term);
    },

    async getEmployee(id: EmployeeId): Promise<EmployeeRecord | null> {
      return (await repo.findEmployees(db, [id]))[0] ?? null;
    },

    async getEmployees(ids: readonly EmployeeId[]): Promise<ReadonlyMap<EmployeeId, EmployeeRecord>> {
      const found = await repo.findEmployees(db, [...new Set(ids)]);
      return new Map(found.map((employee) => [employee.id, employee]));
    },
  };
}
