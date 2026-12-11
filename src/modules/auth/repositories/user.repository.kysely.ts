import { sql } from 'kysely';

import type { UsersTable } from '../../../db/types.js';
import type { UserId } from '../../../shared/types.js';
import type { User } from '../model/user.js';
import type { UserRepository } from './user.repository.js';

type Row = Pick<UsersTable, 'id' | 'email' | 'display_name' | 'role' | 'session_version'>;
const COLUMNS = ['id', 'email', 'display_name', 'role', 'session_version'] as const;

const toUser = (row: Row): User => ({
  id: row.id as UserId,
  email: row.email,
  displayName: row.display_name,
  role: row.role,
  sessionVersion: row.session_version,
});

export const userRepository: UserRepository = {
  async findById(db, id) {
    const row = await db.selectFrom('users').select(COLUMNS).where('id', '=', id).executeTakeFirst();
    return row === undefined ? null : toUser(row);
  },

  async findByIds(db, ids) {
    if (ids.length === 0) {
      return [];
    }
    const rows = await db.selectFrom('users').select(COLUMNS).where('id', 'in', ids).execute();
    return rows.map(toUser);
  },

  async listAll(db) {
    const rows = await db
      .selectFrom('users')
      .select(COLUMNS)
      .orderBy('role')
      .orderBy('display_name')
      .execute();
    return rows.map(toUser);
  },

  async bumpSessionVersion(db, id) {
    await db
      .updateTable('users')
      .set({ session_version: sql<number>`session_version + 1` })
      .where('id', '=', id)
      .execute();
    return this.findById(db, id);
  },
};
