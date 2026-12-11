import { scopeTo } from '../../../db/connection.js';
import type { BonusTables } from '../../../db/types.js';
import { AppError } from '../../../shared/errors.js';
import { parseUuid } from '../../../shared/ids.js';
import type { Cents } from '../../../shared/money.js';
import type { AllocationId, EmployeeId, Principal } from '../../../shared/types.js';
import { type Allocation, type AllocationDto, historyEntry, toAllocationDto } from '../model/allocation.js';
import { withinSalaryCap, withinTeamBudget } from '../model/rules.js';
import { inScope } from '../ports/organization.port.js';
import type { BonusServiceDeps } from './deps.js';

export interface SaveAllocationCommand {
  readonly amountCents: Cents;
  readonly justification: string;
  readonly expectedVersion?: number;
}

export interface AllocationService {
  save(principal: Principal, employeeIdParam: string, cmd: SaveAllocationCommand): Promise<AllocationDto>;
}

export function createAllocationService(deps: BonusServiceDeps): AllocationService {
  const repo = deps.repository;

  return {
    async save(
      principal: Principal,
      employeeIdParam: string,
      cmd: SaveAllocationCommand,
    ): Promise<AllocationDto> {
      if (principal.role !== 'manager') {
        throw new AppError('FORBIDDEN', 'Only managers can set bonuses');
      }
      const employeeId = parseUuid(employeeIdParam) as EmployeeId | null;
      const employee = employeeId === null ? null : await deps.organization.getEmployee(employeeId);
      if (employee === null || !inScope(await deps.organization.scopeFor(principal), employee.teamId)) {
        throw new AppError('NOT_FOUND', 'Employee not found');
      }

      return deps.uow.run(async (trx) => {
        const db = scopeTo<BonusTables>(trx);
        const cycle = await repo.openCycle(db);
        if (cycle === null) {
          throw new AppError('CYCLE_CLOSED', 'No bonus cycle is open');
        }
        const budget = await repo.lockTeamBudget(db, employee.teamId, cycle.id);
        if (budget === null) {
          throw new AppError('TEAM_BUDGET_EXCEEDED', 'No budget is set for this team');
        }
        const existing = await repo.findByEmployee(db, employee.id, cycle.id);
        if (cmd.expectedVersion !== undefined && cmd.expectedVersion !== (existing?.version ?? 0)) {
          throw new AppError('VERSION_CONFLICT', 'The bonus changed since it was loaded');
        }
        if (!withinSalaryCap(cmd.amountCents, employee.baseSalaryCents)) {
          throw new AppError('BONUS_EXCEEDS_SALARY_CAP', 'The bonus exceeds 15% of base salary');
        }
        const others = await repo.teamTotalExcluding(db, employee.teamId, cycle.id, existing?.id ?? null);
        if (!withinTeamBudget(others, cmd.amountCents, budget)) {
          throw new AppError('TEAM_BUDGET_EXCEEDED', 'The team budget would be exceeded');
        }
        if (
          existing !== null &&
          existing.amountCents === cmd.amountCents &&
          existing.justification === cmd.justification
        ) {
          return toAllocationDto(existing);
        }
        const now = deps.clock();
        const saved: Allocation =
          existing === null
            ? {
                id: deps.newId() as AllocationId,
                employeeId: employee.id,
                teamId: employee.teamId,
                cycleId: cycle.id,
                amountCents: cmd.amountCents,
                justification: cmd.justification,
                status: 'pending',
                version: 1,
                createdBy: principal.userId,
                createdAt: now,
                updatedBy: principal.userId,
                updatedAt: now,
                approvedBy: null,
                approvedAt: null,
              }
            : {
                ...existing,
                teamId: employee.teamId,
                amountCents: cmd.amountCents,
                justification: cmd.justification,
                status: 'pending',
                version: existing.version + 1,
                updatedBy: principal.userId,
                updatedAt: now,
                approvedBy: null,
                approvedAt: null,
              };
        if (existing === null) {
          await repo.insert(db, saved);
        } else {
          await repo.update(db, saved);
        }
        const entry = historyEntry(
          deps.newId(),
          existing === null ? 'created' : 'updated',
          existing,
          saved,
          principal.userId,
          now,
        );
        await repo.insertHistory(db, entry);
        return toAllocationDto(saved);
      });
    },
  };
}
