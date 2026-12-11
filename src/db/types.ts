import type { ColumnType } from 'kysely';

type Decimal = string;
type Int = number;
type Timestamp = ColumnType<Date, Date, Date>;

export interface UsersTable {
  id: string;
  email: string;
  display_name: string;
  role: 'manager' | 'people';
  session_version: Int;
  created_at: Timestamp;
}

export interface TeamsTable {
  id: string;
  name: string;
  manager_user_id: string;
  created_at: Timestamp;
}

export interface EmployeesTable {
  id: string;
  name: string;
  email: string;
  title: string | null;
  team_id: string;
  base_salary: Decimal;
  rating: string | null;
  created_at: Timestamp;
}

export interface CyclesTable {
  id: string;
  status: 'open' | 'closed';
  created_at: Timestamp;
}

export interface TeamBudgetsTable {
  team_id: string;
  cycle_id: string;
  budget: Decimal;
}

export interface AllocationsTable {
  id: string;
  employee_id: string;
  team_id: string;
  cycle_id: string;
  amount: Decimal;
  justification: string;
  status: 'pending' | 'approved';
  version: Int;
  created_by: string;
  created_at: Timestamp;
  updated_by: string;
  updated_at: Timestamp;
  approved_by: string | null;
  approved_at: Timestamp | null;
}

export interface AllocationHistoryTable {
  id: string;
  allocation_id: string;
  cycle_id: string;
  employee_id: string;
  action: 'created' | 'updated' | 'approved';
  old_amount: Decimal | null;
  new_amount: Decimal;
  old_status: 'pending' | 'approved' | null;
  new_status: 'pending' | 'approved';
  old_justification: string | null;
  new_justification: string;
  actor_user_id: string;
  occurred_at: Timestamp;
}

export interface ExportLogTable {
  id: string;
  cycle_id: string;
  actor_user_id: string;
  row_count: Int;
  exported_at: Timestamp;
}

export interface DB {
  users: UsersTable;
  teams: TeamsTable;
  employees: EmployeesTable;
  cycles: CyclesTable;
  team_budgets: TeamBudgetsTable;
  allocations: AllocationsTable;
  allocation_history: AllocationHistoryTable;
  export_log: ExportLogTable;
}

export const TABLES_IN_FK_ORDER = [
  'users',
  'teams',
  'employees',
  'cycles',
  'team_budgets',
  'allocations',
  'allocation_history',
  'export_log',
] as const satisfies readonly (keyof DB)[];

export type AuthTables = Pick<DB, 'users'>;
export type OrganizationTables = Pick<DB, 'teams' | 'employees'>;
export type BonusTables = Pick<DB, 'cycles' | 'team_budgets' | 'allocations' | 'allocation_history'>;
export type PayrollTables = Pick<DB, 'export_log'>;
