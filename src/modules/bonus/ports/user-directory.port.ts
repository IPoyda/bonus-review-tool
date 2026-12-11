import type { UserId } from '../../../shared/types.js';

export interface UserDirectoryPort {
  getUsers(ids: readonly UserId[]): Promise<ReadonlyMap<UserId, { displayName: string }>>;
}
