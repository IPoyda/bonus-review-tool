import type { ModuleExecutor } from '../../../db/connection.js';
import type { BonusTables } from '../../../db/types.js';
import type { Cents } from '../../../shared/money.js';
import type { AllocationId, CycleId, EmployeeId, TeamId } from '../../../shared/types.js';
import type { Allocation, Cycle, HistoryEntry } from '../model/allocation.js';

export type BonusExecutor = ModuleExecutor<BonusTables>;

export interface TeamTotals {
  readonly teamId: TeamId;
  readonly budgetCents: Cents;
  readonly approvedCents: Cents;
  readonly pendingCents: Cents;
}

export interface BonusRepository {
  openCycle(db: BonusExecutor): Promise<Cycle | null>;
  cycleById(db: BonusExecutor, id: CycleId): Promise<Cycle | null>;
  latestCycle(db: BonusExecutor): Promise<Cycle | null>;
  previousCycle(db: BonusExecutor, cycleId: CycleId): Promise<Cycle | null>;
  lockTeamBudget(db: BonusExecutor, teamId: TeamId, cycleId: CycleId): Promise<Cents | null>;
  findById(db: BonusExecutor, id: AllocationId): Promise<Allocation | null>;
  findByEmployee(db: BonusExecutor, employeeId: EmployeeId, cycleId: CycleId): Promise<Allocation | null>;
  teamTotalExcluding(
    db: BonusExecutor,
    teamId: TeamId,
    cycleId: CycleId,
    excluded: AllocationId | null,
  ): Promise<Cents>;
  insert(db: BonusExecutor, allocation: Allocation): Promise<void>;
  update(db: BonusExecutor, allocation: Allocation): Promise<void>;
  insertHistory(db: BonusExecutor, entry: HistoryEntry): Promise<void>;
  history(db: BonusExecutor, allocationId: AllocationId): Promise<readonly HistoryEntry[]>;
  teamTotals(db: BonusExecutor, teamIds: readonly TeamId[], cycleId: CycleId): Promise<readonly TeamTotals[]>;
  forEmployees(
    db: BonusExecutor,
    employeeIds: readonly EmployeeId[],
    cycleId: CycleId,
  ): Promise<readonly Allocation[]>;
  approvedInCycle(db: BonusExecutor, cycleId: CycleId): Promise<readonly Allocation[]>;
}
