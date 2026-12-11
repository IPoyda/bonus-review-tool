import { scopeTo } from '../../../db/connection.js';
import type { BonusTables } from '../../../db/types.js';
import { AppError } from '../../../shared/errors.js';
import { parseUuid } from '../../../shared/ids.js';
import type { AllocationId, Principal } from '../../../shared/types.js';
import { type Allocation, type AllocationDto, historyEntry, toAllocationDto } from '../model/allocation.js';
import { withinSalaryCap, withinTeamBudget } from '../model/rules.js';
import type { BonusServiceDeps } from './deps.js';

export interface ApprovalService {
  approve(principal: Principal, allocationIdParam: string, expectedVersion: number): Promise<AllocationDto>;
}

export function createApprovalService(deps: BonusServiceDeps): ApprovalService {
  const repo = deps.repository;
  const notFound = () => new AppError('NOT_FOUND', 'Allocation not found');

  return {
    async approve(
      principal: Principal,
      allocationIdParam: string,
      expectedVersion: number,
    ): Promise<AllocationDto> {
      if (principal.role !== 'people') {
        throw new AppError('FORBIDDEN', 'Only the People team can approve');
      }
      const allocationId = parseUuid(allocationIdParam) as AllocationId | null;
      if (allocationId === null) {
        throw notFound();
      }

      return deps.uow.run(async (trx) => {
        const db = scopeTo<BonusTables>(trx);
        const found = await repo.findById(db, allocationId);
        if (found === null) {
          throw notFound();
        }
        const cycle = await repo.cycleById(db, found.cycleId);
        if (cycle?.status !== 'open') {
          throw new AppError('CYCLE_CLOSED', 'The bonus cycle is closed');
        }
        const budget = await repo.lockTeamBudget(db, found.teamId, found.cycleId);
        const current = await repo.findById(db, allocationId);
        if (current === null) {
          throw notFound();
        }
        if (current.status === 'approved') {
          throw new AppError('ALREADY_APPROVED', 'The bonus is already approved');
        }
        if (current.version !== expectedVersion) {
          throw new AppError('VERSION_CONFLICT', 'The bonus changed since it was reviewed');
        }
        const employee = await deps.organization.getEmployee(current.employeeId);
        if (employee === null) {
          throw notFound();
        }
        if (!withinSalaryCap(current.amountCents, employee.baseSalaryCents)) {
          throw new AppError('BONUS_EXCEEDS_SALARY_CAP', 'The bonus exceeds 15% of base salary');
        }
        const others = await repo.teamTotalExcluding(db, current.teamId, current.cycleId, current.id);
        if (budget === null || !withinTeamBudget(others, current.amountCents, budget)) {
          throw new AppError('TEAM_BUDGET_EXCEEDED', 'The team budget would be exceeded');
        }
        const now = deps.clock();
        const approved: Allocation = {
          ...current,
          status: 'approved',
          version: current.version + 1,
          approvedBy: principal.userId,
          approvedAt: now,
          updatedBy: principal.userId,
          updatedAt: now,
        };
        await repo.update(db, approved);
        const entry = historyEntry(deps.newId(), 'approved', current, approved, principal.userId, now);
        await repo.insertHistory(db, entry);
        return toAllocationDto(approved);
      });
    },
  };
}
