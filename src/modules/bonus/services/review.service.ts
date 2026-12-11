import { scopeTo } from '../../../db/connection.js';
import type { BonusTables } from '../../../db/types.js';
import { AppError } from '../../../shared/errors.js';
import { parseUuid } from '../../../shared/ids.js';
import { type Cents, centsToNumber, toCents } from '../../../shared/money.js';
import type {
  AllocationId,
  AllocationStatus,
  CycleId,
  EmployeeId,
  Principal,
  TeamId,
  UserId,
} from '../../../shared/types.js';
import { type AllocationDto, toAllocationDto } from '../model/allocation.js';
import { maxBonusCents } from '../model/rules.js';
import { inScope } from '../ports/organization.port.js';
import type { BonusServiceDeps } from './deps.js';

export interface TeamBudgetDto {
  readonly teamId: TeamId;
  readonly teamName: string;
  readonly budget: number;
  readonly approved: number;
  readonly pending: number;
  readonly remaining: number;
}

export interface ReviewRowDto {
  readonly employeeId: EmployeeId;
  readonly name: string;
  readonly title: string | null;
  readonly teamId: TeamId;
  readonly teamName: string;
  readonly baseSalary: number;
  readonly rating: string | null;
  readonly maxBonus: number;
  readonly allocation: AllocationDto | null;
  readonly previousBonus: { readonly cycleId: CycleId; readonly amount: number } | null;
}

export interface ReviewSheetDto {
  readonly cycle: { readonly id: CycleId; readonly status: 'open' | 'closed' };
  readonly previousCycleId: CycleId | null;
  readonly teams: readonly TeamBudgetDto[];
  readonly rows: readonly ReviewRowDto[];
}

export interface AllocationHistoryEntryDto {
  readonly action: 'created' | 'updated' | 'approved';
  readonly oldAmount: number | null;
  readonly newAmount: number;
  readonly oldStatus: AllocationStatus | null;
  readonly newStatus: AllocationStatus;
  readonly oldJustification: string | null;
  readonly newJustification: string;
  readonly actor: { readonly id: UserId; readonly displayName: string };
  readonly occurredAt: string;
}

export interface ReviewService {
  sheet(principal: Principal, search: string): Promise<ReviewSheetDto>;
  history(principal: Principal, allocationIdParam: string): Promise<AllocationHistoryEntryDto[]>;
}

export function createReviewService(deps: BonusServiceDeps): ReviewService {
  const repo = deps.repository;
  const read = scopeTo<BonusTables>(deps.read.db);
  const money = (cents: Cents) => centsToNumber(cents);

  return {
    async sheet(principal: Principal, search: string): Promise<ReviewSheetDto> {
      const scope = await deps.organization.scopeFor(principal);
      const cycle = (await repo.openCycle(read)) ?? (await repo.latestCycle(read));
      if (cycle === null) {
        throw new AppError('NOT_FOUND', 'No bonus cycle exists');
      }
      const [employees, teams, previous] = await Promise.all([
        deps.organization.listEmployees(scope, search),
        deps.organization.listTeams(scope),
        repo.previousCycle(read, cycle.id),
      ]);
      const employeeIds = employees.map((e) => e.id);
      const [totals, current, last] = await Promise.all([
        repo.teamTotals(
          read,
          teams.map((t) => t.id),
          cycle.id,
        ),
        repo.forEmployees(read, employeeIds, cycle.id),
        previous === null ? Promise.resolve([]) : repo.forEmployees(read, employeeIds, previous.id),
      ]);
      const totalsByTeam = new Map(totals.map((t) => [t.teamId, t]));
      const currentByEmployee = new Map(current.map((a) => [a.employeeId, a]));
      const lastApproved = new Map(last.filter((a) => a.status === 'approved').map((a) => [a.employeeId, a]));

      return {
        cycle: { id: cycle.id, status: cycle.status },
        previousCycleId: previous?.id ?? null,
        teams: teams.map((team) => {
          const t = totalsByTeam.get(team.id);
          const budget = t?.budgetCents ?? toCents(0);
          const approved = t?.approvedCents ?? toCents(0);
          const pending = t?.pendingCents ?? toCents(0);
          return {
            teamId: team.id,
            teamName: team.name,
            budget: money(budget),
            approved: money(approved),
            pending: money(pending),
            remaining: (budget - approved - pending) / 100,
          };
        }),
        rows: employees.map((e) => {
          const allocation = currentByEmployee.get(e.id);
          const lastYear = lastApproved.get(e.id);
          return {
            employeeId: e.id,
            name: e.name,
            title: e.title,
            teamId: e.teamId,
            teamName: e.teamName,
            baseSalary: money(e.baseSalaryCents),
            rating: e.rating,
            maxBonus: money(maxBonusCents(e.baseSalaryCents)),
            allocation: allocation === undefined ? null : toAllocationDto(allocation),
            previousBonus:
              lastYear === undefined
                ? null
                : { cycleId: lastYear.cycleId, amount: money(lastYear.amountCents) },
          };
        }),
      };
    },

    async history(principal: Principal, allocationIdParam: string): Promise<AllocationHistoryEntryDto[]> {
      const notFound = new AppError('NOT_FOUND', 'Allocation not found');
      const allocationId = parseUuid(allocationIdParam) as AllocationId | null;
      if (allocationId === null) {
        throw notFound;
      }
      const allocation = await repo.findById(read, allocationId);
      if (allocation === null || !inScope(await deps.organization.scopeFor(principal), allocation.teamId)) {
        throw notFound;
      }
      const entries = await repo.history(read, allocation.id);
      const actors = await deps.users.getUsers(entries.map((e) => e.actorUserId));
      return entries.map((e) => ({
        action: e.action,
        oldAmount: e.oldAmountCents === null ? null : money(e.oldAmountCents),
        newAmount: money(e.newAmountCents),
        oldStatus: e.oldStatus,
        newStatus: e.newStatus,
        oldJustification: e.oldJustification,
        newJustification: e.newJustification,
        actor: { id: e.actorUserId, displayName: actors.get(e.actorUserId)?.displayName ?? '(removed user)' },
        occurredAt: e.occurredAt.toISOString(),
      }));
    },
  };
}
