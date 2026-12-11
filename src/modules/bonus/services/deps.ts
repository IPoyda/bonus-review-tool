import type { DatabaseHandle } from '../../../db/connection.js';
import type { UnitOfWork } from '../../../db/unit-of-work.js';
import type { Clock } from '../../../shared/clock.js';
import type { IdGenerator } from '../../../shared/ids.js';
import type { OrganizationPort } from '../ports/organization.port.js';
import type { UserDirectoryPort } from '../ports/user-directory.port.js';
import type { BonusRepository } from '../repositories/bonus.repository.js';

export interface BonusServiceDeps {
  readonly read: DatabaseHandle;
  readonly uow: UnitOfWork;
  readonly repository: BonusRepository;
  readonly organization: OrganizationPort;
  readonly users: UserDirectoryPort;
  readonly clock: Clock;
  readonly newId: IdGenerator;
}
