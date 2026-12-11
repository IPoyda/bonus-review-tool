import { decimalToCents } from '../../../db/mappers.js';
import type { EmployeeId, TeamId, UserId } from '../../../shared/types.js';
import type { EmployeeRecord, TeamSummary } from '../model/directory.js';
import type { DirectoryRepository, OrganizationExecutor } from './directory.repository.js';

const employeeQuery = (db: OrganizationExecutor) =>
  db
    .selectFrom('employees')
    .innerJoin('teams', 'teams.id', 'employees.team_id')
    .select([
      'employees.id as id',
      'employees.name as name',
      'employees.email as email',
      'employees.title as title',
      'employees.team_id as teamId',
      'teams.name as teamName',
      'employees.base_salary as baseSalary',
      'employees.rating as rating',
    ]);

type EmployeeRow = Awaited<ReturnType<ReturnType<typeof employeeQuery>['execute']>>[number];

const toEmployee = (row: EmployeeRow): EmployeeRecord => ({
  id: row.id as EmployeeId,
  name: row.name,
  email: row.email,
  title: row.title,
  teamId: row.teamId as TeamId,
  teamName: row.teamName,
  baseSalaryCents: decimalToCents(row.baseSalary),
  rating: row.rating,
});

const toTeam = (row: { id: string; name: string; manager_user_id: string }): TeamSummary => ({
  id: row.id as TeamId,
  name: row.name,
  managerUserId: row.manager_user_id as UserId,
});

export const directoryRepository: DirectoryRepository = {
  async teamsManagedBy(db, userId) {
    const rows = await db
      .selectFrom('teams')
      .select(['id', 'name', 'manager_user_id'])
      .where('manager_user_id', '=', userId)
      .orderBy('name')
      .execute();
    return rows.map(toTeam);
  },

  async listTeams(db, scope) {
    if (scope.kind === 'teams' && scope.teamIds.length === 0) {
      return [];
    }
    let query = db.selectFrom('teams').select(['id', 'name', 'manager_user_id']).orderBy('name');
    if (scope.kind === 'teams') {
      query = query.where('id', 'in', scope.teamIds);
    }
    return (await query.execute()).map(toTeam);
  },

  async listEmployees(db, helpers, scope, search) {
    if (scope.kind === 'teams' && scope.teamIds.length === 0) {
      return [];
    }
    let query = employeeQuery(db).orderBy('teams.name').orderBy('employees.name');
    if (scope.kind === 'teams') {
      query = query.where('employees.team_id', 'in', scope.teamIds);
    }
    if (search !== '') {
      query = query.where(helpers.containsInsensitive('employees.name', search));
    }
    return (await query.execute()).map(toEmployee);
  },

  async findEmployees(db, ids) {
    if (ids.length === 0) {
      return [];
    }
    return (await employeeQuery(db).where('employees.id', 'in', ids).execute()).map(toEmployee);
  },
};
