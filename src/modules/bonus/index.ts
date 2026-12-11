import type { DatabaseHandle } from '../../db/connection.js';
import { scopeTo } from '../../db/connection.js';
import type { BonusTables } from '../../db/types.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import type { Clock } from '../../shared/clock.js';
import type { ModuleRouter } from '../../shared/http.js';
import type { IdGenerator } from '../../shared/ids.js';
import type { CycleId } from '../../shared/types.js';
import { createAllocationController } from './controllers/allocation.controller.js';
import { createReviewController } from './controllers/review.controller.js';
import type { Allocation, Cycle } from './model/allocation.js';
import type { OrganizationPort } from './ports/organization.port.js';
import type { UserDirectoryPort } from './ports/user-directory.port.js';
import { bonusRepository } from './repositories/bonus.repository.kysely.js';
import { type BonusRouteDeps, createBonusRouter } from './routes.js';
import { createAllocationService } from './services/allocation.service.js';
import { createApprovalService } from './services/approval.service.js';
import { createReviewService } from './services/review.service.js';

export type { Allocation, Cycle } from './model/allocation.js';
export type { OrganizationPort } from './ports/organization.port.js';
export type { UserDirectoryPort } from './ports/user-directory.port.js';

export interface BonusApi {
  openCycle(): Promise<Cycle | null>;
  cycle(id: CycleId): Promise<Cycle | null>;
  listApproved(cycleId: CycleId): Promise<readonly Allocation[]>;
}

export interface BonusModuleDeps extends BonusRouteDeps {
  readonly read: DatabaseHandle;
  readonly uow: UnitOfWork;
  readonly organization: OrganizationPort;
  readonly users: UserDirectoryPort;
  readonly clock: Clock;
  readonly newId: IdGenerator;
}

export function createBonusModule(deps: BonusModuleDeps): {
  readonly api: BonusApi;
  readonly router: ModuleRouter;
} {
  const serviceDeps = { ...deps, repository: bonusRepository };
  const controller = createAllocationController({
    allocations: createAllocationService(serviceDeps),
    approvals: createApprovalService(serviceDeps),
  });
  const read = scopeTo<BonusTables>(deps.read.db);
  return {
    api: {
      openCycle: () => bonusRepository.openCycle(read),
      cycle: (id) => bonusRepository.cycleById(read, id),
      listApproved: (cycleId) => bonusRepository.approvedInCycle(read, cycleId),
    },
    router: {
      basePath: '/api',
      router: createBonusRouter(controller, createReviewController(createReviewService(serviceDeps)), deps),
    },
  };
}
