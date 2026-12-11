import { type Cents, centsToNumber } from '../../../shared/money.js';
import type {
  AllocationId,
  AllocationStatus,
  CycleId,
  EmployeeId,
  TeamId,
  UserId,
} from '../../../shared/types.js';

export interface Allocation {
  readonly id: AllocationId;
  readonly employeeId: EmployeeId;
  readonly teamId: TeamId;
  readonly cycleId: CycleId;
  readonly amountCents: Cents;
  readonly justification: string;
  readonly status: AllocationStatus;
  readonly version: number;
  readonly createdBy: UserId;
  readonly createdAt: Date;
  readonly updatedBy: UserId;
  readonly updatedAt: Date;
  readonly approvedBy: UserId | null;
  readonly approvedAt: Date | null;
}

export type HistoryAction = 'created' | 'updated' | 'approved';

export interface HistoryEntry {
  readonly id: string;
  readonly allocationId: AllocationId;
  readonly cycleId: CycleId;
  readonly employeeId: EmployeeId;
  readonly action: HistoryAction;
  readonly oldAmountCents: Cents | null;
  readonly newAmountCents: Cents;
  readonly oldStatus: AllocationStatus | null;
  readonly newStatus: AllocationStatus;
  readonly oldJustification: string | null;
  readonly newJustification: string;
  readonly actorUserId: UserId;
  readonly occurredAt: Date;
}

export interface Cycle {
  readonly id: CycleId;
  readonly status: 'open' | 'closed';
}

export interface AllocationDto {
  readonly id: AllocationId;
  readonly employeeId: EmployeeId;
  readonly cycleId: CycleId;
  readonly amount: number;
  readonly justification: string;
  readonly status: AllocationStatus;
  readonly version: number;
  readonly updatedAt: string;
}

export const toAllocationDto = (a: Allocation): AllocationDto => ({
  id: a.id,
  employeeId: a.employeeId,
  cycleId: a.cycleId,
  amount: centsToNumber(a.amountCents),
  justification: a.justification,
  status: a.status,
  version: a.version,
  updatedAt: a.updatedAt.toISOString(),
});

export function historyEntry(
  id: string,
  action: HistoryAction,
  before: Allocation | null,
  after: Allocation,
  actor: UserId,
  at: Date,
): HistoryEntry {
  return {
    id,
    allocationId: after.id,
    cycleId: after.cycleId,
    employeeId: after.employeeId,
    action,
    oldAmountCents: before?.amountCents ?? null,
    newAmountCents: after.amountCents,
    oldStatus: before?.status ?? null,
    newStatus: after.status,
    oldJustification: before?.justification ?? null,
    newJustification: after.justification,
    actorUserId: actor,
    occurredAt: at,
  };
}
