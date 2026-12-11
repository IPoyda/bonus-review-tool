import type { Executor } from '../../../db/connection.js';
import { scopeTo } from '../../../db/connection.js';
import type { AuthTables } from '../../../db/types.js';
import type { UnitOfWork } from '../../../db/unit-of-work.js';
import type { Clock } from '../../../shared/clock.js';
import { AppError } from '../../../shared/errors.js';
import { parseUuid } from '../../../shared/ids.js';
import type { Principal, UserId } from '../../../shared/types.js';
import { signSession, verifySession } from '../model/session-token.js';
import type { DevUserDto, User } from '../model/user.js';
import type { UserRepository } from '../repositories/user.repository.js';

export interface AuthServiceDeps {
  readonly db: Executor;
  readonly users: UserRepository;
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly sessionSecret: string;
  readonly sessionTtlMinutes: number;
}

export interface AuthService {
  listDevUsers(): Promise<DevUserDto[]>;
  login(userIdInput: unknown): Promise<{ token: string; maxAgeSeconds: number }>;
  resolve(token: string): Promise<Principal | null>;
  logout(principal: Principal): Promise<void>;
  getPrincipal(userId: UserId): Promise<Principal | null>;
  getUsers(ids: readonly UserId[]): Promise<ReadonlyMap<UserId, { displayName: string }>>;
}

const toPrincipal = (user: User): Principal => ({ userId: user.id, email: user.email, role: user.role });

export function createAuthService(deps: AuthServiceDeps): AuthService {
  const db = scopeTo<AuthTables>(deps.db);
  const nowSeconds = () => Math.floor(deps.clock().getTime() / 1000);

  return {
    async listDevUsers(): Promise<DevUserDto[]> {
      return (await deps.users.listAll(db)).map(({ id, displayName, role }) => ({
        id,
        displayName,
        role,
      }));
    },

    async login(userIdInput: unknown): Promise<{ token: string; maxAgeSeconds: number }> {
      const userId = parseUuid(userIdInput) as UserId | null;
      const user = userId === null ? null : await deps.users.findById(db, userId);
      if (user === null) {
        throw new AppError('UNAUTHENTICATED', 'Unknown user');
      }
      const iat = nowSeconds();
      const maxAgeSeconds = deps.sessionTtlMinutes * 60;
      const token = signSession(
        { sub: user.id, sv: user.sessionVersion, iat, exp: iat + maxAgeSeconds },
        deps.sessionSecret,
      );
      return { token, maxAgeSeconds };
    },

    async resolve(token: string): Promise<Principal | null> {
      const claims = verifySession(token, deps.sessionSecret, nowSeconds());
      if (claims === null) {
        return null;
      }
      const user = await deps.users.findById(db, claims.sub);
      if (user?.sessionVersion !== claims.sv) {
        return null;
      }
      return toPrincipal(user);
    },

    async logout(principal: Principal): Promise<void> {
      await deps.uow.run(async (trx) => {
        await deps.users.bumpSessionVersion(scopeTo<AuthTables>(trx), principal.userId);
      });
    },

    async getPrincipal(userId: UserId): Promise<Principal | null> {
      const user = await deps.users.findById(db, userId);
      return user === null ? null : toPrincipal(user);
    },

    async getUsers(ids: readonly UserId[]): Promise<ReadonlyMap<UserId, { displayName: string }>> {
      const users = await deps.users.findByIds(db, [...new Set(ids)]);
      return new Map(users.map((user) => [user.id, { displayName: user.displayName }]));
    },
  };
}
