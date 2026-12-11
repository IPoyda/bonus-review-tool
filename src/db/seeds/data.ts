import type { Insertable } from 'kysely';

import type { DB } from '../types.js';

const id = (kind: string, n: number): string => `0190a000-${kind}-7000-8000-${String(n).padStart(12, '0')}`;

export const SEED_IDS = {
  users: { maya: id('0001', 1), tom: id('0001', 2), lena: id('0001', 3), priya: id('0001', 4) },
  teams: { payments: id('0002', 1), growth: id('0002', 2), data: id('0002', 3) },
  employees: {
    aisha: id('0003', 1),
    ben: id('0003', 2),
    carla: id('0003', 3),
    dev: id('0003', 4),
    elena: id('0003', 5),
    farid: id('0003', 6),
    grace: id('0003', 7),
    hugo: id('0003', 8),
    ines: id('0003', 9),
    jonas: id('0003', 10),
  },
  cycles: { previous: '2025', current: '2026' },
} as const;

const U = SEED_IDS.users;
const T = SEED_IDS.teams;
const E = SEED_IDS.employees;
const at = (iso: string): Date => new Date(iso);
const SEEDED_AT = at('2026-11-15T09:00:00.000Z');

export const users: Insertable<DB['users']>[] = [
  { id: U.maya, email: 'maya.chen@example.com', display_name: 'Maya Chen', role: 'manager' },
  { id: U.tom, email: 'tom.okafor@example.com', display_name: 'Tom Okafor', role: 'manager' },
  { id: U.lena, email: 'lena.novak@example.com', display_name: 'Lena Novak', role: 'manager' },
  { id: U.priya, email: 'priya.shah@example.com', display_name: 'Priya Shah', role: 'people' },
].map((user) => ({
  ...user,
  role: user.role as 'manager' | 'people',
  session_version: 1,
  created_at: SEEDED_AT,
}));

export const teams: Insertable<DB['teams']>[] = [
  { id: T.payments, name: 'Payments', manager_user_id: U.maya, created_at: SEEDED_AT },
  { id: T.growth, name: 'Growth', manager_user_id: U.tom, created_at: SEEDED_AT },
  { id: T.data, name: 'Data', manager_user_id: U.lena, created_at: SEEDED_AT },
];

const employee = (
  key: keyof typeof E,
  name: string,
  title: string,
  team: string,
  salary: string,
  rating: string,
): Insertable<DB['employees']> => ({
  id: E[key],
  name,
  email: `${name.toLowerCase().replace(' ', '.')}@example.com`,
  title,
  team_id: team,
  base_salary: salary,
  rating,
  created_at: SEEDED_AT,
});

export const employees: Insertable<DB['employees']>[] = [
  employee('aisha', 'Aisha Rahman', 'Senior Engineer', T.payments, '95000.00', 'Exceeds'),
  employee('ben', 'Ben Walsh', 'Engineer', T.payments, '82000.00', 'Meets'),
  employee('carla', 'Carla Mendes', 'Staff Engineer', T.payments, '120000.00', 'Exceeds'),
  employee('dev', 'Dev Patel', 'QA Engineer', T.payments, '70000.00', 'Meets'),
  employee('elena', 'Elena Rossi', 'Product Manager', T.growth, '105000.00', 'Exceeds'),
  employee('farid', 'Farid Haddad', 'Engineer', T.growth, '80000.00', 'Meets'),
  employee('grace', 'Grace Kim', 'Designer', T.growth, '78000.00', 'Outstanding'),
  employee('hugo', 'Hugo Larsen', 'Data Engineer', T.data, '90000.00', 'Meets'),
  employee('ines', 'Ines Silva', 'Analyst', T.data, '65000.00', 'Exceeds'),
  employee('jonas', 'Jonas Weber', 'Senior Data Engineer', T.data, '110000.00', 'Outstanding'),
];

export const cycles: Insertable<DB['cycles']>[] = [
  { id: SEED_IDS.cycles.previous, status: 'closed', created_at: at('2025-11-15T09:00:00.000Z') },
  { id: SEED_IDS.cycles.current, status: 'open', created_at: SEEDED_AT },
];

export const teamBudgets: Insertable<DB['team_budgets']>[] = [
  { team_id: T.payments, cycle_id: '2025', budget: '28000.00' },
  { team_id: T.growth, cycle_id: '2025', budget: '36000.00' },
  { team_id: T.data, cycle_id: '2025', budget: '22000.00' },
  { team_id: T.payments, cycle_id: '2026', budget: '30000.00' },
  { team_id: T.growth, cycle_id: '2026', budget: '40000.00' },
  { team_id: T.data, cycle_id: '2026', budget: '25000.00' },
];

const TEAM_OF: Record<string, string> = Object.fromEntries(employees.map((e) => [e.id, e.team_id]));
const MANAGER_OF: Record<string, string> = Object.fromEntries(teams.map((t) => [t.id, t.manager_user_id]));

let allocationCounter = 0;
const allocation = (
  employeeKey: keyof typeof E,
  cycle: '2025' | '2026',
  amount: string,
  justification: string,
  status: 'pending' | 'approved',
): Insertable<DB['allocations']> => {
  allocationCounter += 1;
  const employeeId = E[employeeKey];
  const teamId = TEAM_OF[employeeId] ?? '';
  const manager = MANAGER_OF[teamId] ?? '';
  const created = cycle === '2025' ? at('2025-12-03T10:00:00.000Z') : at('2026-12-02T10:00:00.000Z');
  const approved = status === 'approved';
  return {
    id: id('0004', allocationCounter),
    employee_id: employeeId,
    team_id: teamId,
    cycle_id: cycle,
    amount,
    justification,
    status,
    version: approved ? 2 : 1,
    created_by: manager,
    created_at: created,
    updated_by: approved ? U.priya : manager,
    updated_at: approved ? new Date(created.getTime() + 86_400_000) : created,
    approved_by: approved ? U.priya : null,
    approved_at: approved ? new Date(created.getTime() + 86_400_000) : null,
  };
};

export const allocations: Insertable<DB['allocations']>[] = [
  allocation('aisha', '2026', '12000.00', 'Led the <b>card payments</b> migration', 'approved'),
  allocation('carla', '2026', '12000.00', 'Unblocked three teams on the ledger rewrite', 'pending'),
  allocation('elena', '2026', '9000.00', 'Shipped onboarding v2', 'pending'),
  allocation('jonas', '2026', '15000.00', 'Rebuilt the warehouse pipelines', 'approved'),
  allocation('aisha', '2025', '10000.00', 'Stabilised the payments gateway', 'approved'),
  allocation('ben', '2025', '6000.00', 'Owned the refunds service', 'approved'),
  allocation('carla', '2025', '11000.00', 'Designed the ledger rewrite', 'approved'),
  allocation('elena', '2025', '8000.00', 'Launched referrals', 'approved'),
  allocation('grace', '2025', '7000.00', 'Redesigned the signup flow', 'approved'),
  allocation('hugo', '2025', '5000.00', 'Migrated the event pipeline', 'approved'),
  allocation('jonas', '2025', '12000.00', 'Built the data quality checks', 'approved'),
  allocation('ines', '2025', '3000.00', 'Automated weekly reporting', 'pending'),
];
