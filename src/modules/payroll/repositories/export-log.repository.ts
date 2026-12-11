import type { ModuleExecutor } from '../../../db/connection.js';
import type { PayrollTables } from '../../../db/types.js';
import type { CycleId, UserId } from '../../../shared/types.js';

export interface ExportLogEntry {
  readonly id: string;
  readonly cycleId: CycleId;
  readonly actorUserId: UserId;
  readonly rowCount: number;
  readonly exportedAt: Date;
}

export interface ExportLogRepository {
  insert(db: ModuleExecutor<PayrollTables>, entry: ExportLogEntry): Promise<void>;
}
