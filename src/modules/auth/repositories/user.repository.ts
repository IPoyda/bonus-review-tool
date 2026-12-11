import type { ModuleExecutor } from '../../../db/connection.js';
import type { AuthTables } from '../../../db/types.js';
import type { UserId } from '../../../shared/types.js';
import type { User } from '../model/user.js';

export type AuthExecutor = ModuleExecutor<AuthTables>;

export interface UserRepository {
  findById(db: AuthExecutor, id: UserId): Promise<User | null>;
  findByIds(db: AuthExecutor, ids: readonly UserId[]): Promise<readonly User[]>;
  listAll(db: AuthExecutor): Promise<readonly User[]>;
  bumpSessionVersion(db: AuthExecutor, id: UserId): Promise<User | null>;
}
