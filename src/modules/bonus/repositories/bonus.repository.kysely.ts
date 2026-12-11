import { sql } from 'kysely';

import { centsToDecimal, decimalToCents } from '../../../db/mappers.js';
import type { AllocationsTable, AllocationHistoryTable } from '../../../db/types.js';
import type { AllocationId, CycleId, EmployeeId, TeamId, UserId } from '../../../shared/types.js';
import type { Allocation, Cycle, HistoryEntry } from '../model/allocation.js';
import type { BonusExecutor, BonusRepository } from './bonus.repository.js';

type AllocationRow = Omit<AllocationsTable, 'created_at' | 'updated_at' | 'approved_at'> & {
  created_at: Date;
  updated_at: Date;
  approved_at: Date | null;
};
type HistoryRow = Omit<AllocationHistoryTable, 'occurred_at'> & { occurred_at: Date };

const toAllocation = (row: AllocationRow): Allocation => ({
  id: row.id as AllocationId,
  employeeId: row.employee_id as EmployeeId,
  teamId: row.team_id as TeamId,
  cycleId: row.cycle_id as CycleId,
  amountCents: decimalToCents(row.amount),
  justification: row.justification,
  status: row.status,
  version: row.version,
  createdBy: row.created_by as UserId,
  createdAt: row.created_at,
  updatedBy: row.updated_by as UserId,
  updatedAt: row.updated_at,
  approvedBy: row.approved_by as UserId | null,
  approvedAt: row.approved_at,
});

export const toAllocationRow = (a: Allocation): AllocationRow => ({
  id: a.id,
  employee_id: a.employeeId,
  team_id: a.teamId,
  cycle_id: a.cycleId,
  amount: centsToDecimal(a.amountCents),
  justification: a.justification,
  status: a.status,
  version: a.version,
  created_by: a.createdBy,
  created_at: a.createdAt,
  updated_by: a.updatedBy,
  updated_at: a.updatedAt,
  approved_by: a.approvedBy,
  approved_at: a.approvedAt,
});

export const toHistoryRow = (h: HistoryEntry): HistoryRow => ({
  id: h.id,
  allocation_id: h.allocationId,
  cycle_id: h.cycleId,
  employee_id: h.employeeId,
  action: h.action,
  old_amount: h.oldAmountCents === null ? null : centsToDecimal(h.oldAmountCents),
  new_amount: centsToDecimal(h.newAmountCents),
  old_status: h.oldStatus,
  new_status: h.newStatus,
  old_justification: h.oldJustification,
  new_justification: h.newJustification,
  actor_user_id: h.actorUserId,
  occurred_at: h.occurredAt,
});

const toHistory = (row: HistoryRow): HistoryEntry => ({
  id: row.id,
  allocationId: row.allocation_id as AllocationId,
  cycleId: row.cycle_id as CycleId,
  employeeId: row.employee_id as EmployeeId,
  action: row.action,
  oldAmountCents: row.old_amount === null ? null : decimalToCents(row.old_amount),
  newAmountCents: decimalToCents(row.new_amount),
  oldStatus: row.old_status,
  newStatus: row.new_status,
  oldJustification: row.old_justification,
  newJustification: row.new_justification,
  actorUserId: row.actor_user_id as UserId,
  occurredAt: row.occurred_at,
});

const toCycle = (row: { id: string; status: 'open' | 'closed' }): Cycle => ({
  id: row.id as CycleId,
  status: row.status,
});

const sumCents = (value: string | number | null | undefined) =>
  decimalToCents(value === null || value === undefined ? '0' : normalizeSum(String(value)));

const normalizeSum = (value: string) => {
  const [units = '0', fraction = ''] = value.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  return trimmed === '' ? units : `${units}.${trimmed}`;
};

const allocations = (db: BonusExecutor) => db.selectFrom('allocations').selectAll();

export const bonusRepository: BonusRepository = {
  async openCycle(db) {
    const row = await db
      .selectFrom('cycles')
      .select(['id', 'status'])
      .where('status', '=', 'open')
      .orderBy('id', 'desc')
      .executeTakeFirst();
    return row === undefined ? null : toCycle(row);
  },

  async cycleById(db, id) {
    const row = await db
      .selectFrom('cycles')
      .select(['id', 'status'])
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? null : toCycle(row);
  },

  async latestCycle(db) {
    const row = await db
      .selectFrom('cycles')
      .select(['id', 'status'])
      .orderBy('id', 'desc')
      .executeTakeFirst();
    return row === undefined ? null : toCycle(row);
  },

  async previousCycle(db, cycleId) {
    const row = await db
      .selectFrom('cycles')
      .select(['id', 'status'])
      .where('status', '=', 'closed')
      .where('id', '<', cycleId)
      .orderBy('id', 'desc')
      .executeTakeFirst();
    return row === undefined ? null : toCycle(row);
  },

  async lockTeamBudget(db, teamId, cycleId) {
    const row = await db
      .selectFrom('team_budgets')
      .select('budget')
      .where('team_id', '=', teamId)
      .where('cycle_id', '=', cycleId)
      // Serialises concurrent saves for one team, so two of them cannot both pass the budget check (C2).
      .forUpdate()
      .executeTakeFirst();
    return row === undefined ? null : decimalToCents(row.budget);
  },

  async findById(db, id) {
    const row = await allocations(db).where('id', '=', id).executeTakeFirst();
    return row === undefined ? null : toAllocation(row);
  },

  async findByEmployee(db, employeeId, cycleId) {
    const row = await allocations(db)
      .where('employee_id', '=', employeeId)
      .where('cycle_id', '=', cycleId)
      .executeTakeFirst();
    return row === undefined ? null : toAllocation(row);
  },

  async teamTotalExcluding(db, teamId, cycleId, excluded) {
    let query = db
      .selectFrom('allocations')
      .select(sql<string | null>`SUM(amount)`.as('total'))
      .where('team_id', '=', teamId)
      .where('cycle_id', '=', cycleId)
      .where('status', 'in', ['pending', 'approved']);
    if (excluded !== null) {
      query = query.where('id', '<>', excluded);
    }
    return sumCents((await query.executeTakeFirst())?.total);
  },

  async insert(db, allocation) {
    await db.insertInto('allocations').values(toAllocationRow(allocation)).execute();
  },

  async update(db, allocation) {
    const { id, ...changes } = toAllocationRow(allocation);
    await db.updateTable('allocations').set(changes).where('id', '=', id).execute();
  },

  async insertHistory(db, entry) {
    await db.insertInto('allocation_history').values(toHistoryRow(entry)).execute();
  },

  async history(db, allocationId) {
    const rows = await db
      .selectFrom('allocation_history')
      .selectAll()
      .where('allocation_id', '=', allocationId)
      .orderBy('occurred_at')
      .orderBy('id')
      .execute();
    return rows.map(toHistory);
  },

  async teamTotals(db, teamIds, cycleId) {
    if (teamIds.length === 0) {
      return [];
    }
    const budgets = await db
      .selectFrom('team_budgets')
      .select(['team_id', 'budget'])
      .where('cycle_id', '=', cycleId)
      .where('team_id', 'in', teamIds)
      .execute();
    const sums = await db
      .selectFrom('allocations')
      .select([
        'team_id',
        sql<string | null>`SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END)`.as('approved'),
        sql<string | null>`SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END)`.as('pending'),
      ])
      .where('cycle_id', '=', cycleId)
      .where('team_id', 'in', teamIds)
      .groupBy('team_id')
      .execute();
    const byTeam = new Map(sums.map((row) => [row.team_id, row]));
    return budgets.map((row) => ({
      teamId: row.team_id as TeamId,
      budgetCents: decimalToCents(row.budget),
      approvedCents: sumCents(byTeam.get(row.team_id)?.approved),
      pendingCents: sumCents(byTeam.get(row.team_id)?.pending),
    }));
  },

  async forEmployees(db, employeeIds, cycleId) {
    if (employeeIds.length === 0) {
      return [];
    }
    const rows = await allocations(db)
      .where('employee_id', 'in', employeeIds)
      .where('cycle_id', '=', cycleId)
      .execute();
    return rows.map(toAllocation);
  },

  async approvedInCycle(db, cycleId) {
    const rows = await allocations(db)
      .where('cycle_id', '=', cycleId)
      .where('status', '=', 'approved')
      .execute();
    return rows.map(toAllocation);
  },
};
