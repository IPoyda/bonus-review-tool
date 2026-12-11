import type { Cents } from '../../../shared/money.js';
import type { CycleId, EmployeeId } from '../../../shared/types.js';

export interface ApprovedAllocation {
  readonly employeeId: EmployeeId;
  readonly amountCents: Cents;
  readonly approvedAt: Date;
}

export interface BonusPort {
  openCycleId(): Promise<CycleId | null>;
  cycleExists(id: CycleId): Promise<boolean>;
  listApproved(cycleId: CycleId): Promise<readonly ApprovedAllocation[]>;
}
