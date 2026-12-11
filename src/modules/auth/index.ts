import type { RequestHandler } from 'express';

import type { Executor } from '../../db/connection.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import type { Clock } from '../../shared/clock.js';
import type { ModuleRouter } from '../../shared/http.js';
import type { Principal, Role, UserId } from '../../shared/types.js';
import { createAuthController } from './controllers/auth.controller.js';
import { createAuthenticate, requireRole } from './middleware.js';
import { userRepository } from './repositories/user.repository.kysely.js';
import { createAuthRouter } from './routes.js';
import { createAuthService } from './services/auth.service.js';

export interface AuthApi {
  getPrincipal(userId: UserId): Promise<Principal | null>;
  getUsers(ids: readonly UserId[]): Promise<ReadonlyMap<UserId, { displayName: string }>>;
}

export interface AuthModuleDeps {
  readonly db: Executor;
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly mode: 'dev-stub' | 'oidc';
  readonly sessionSecret: string;
  readonly sessionTtlMinutes: number;
  readonly loginRateLimitPerMinute: number;
  readonly secureCookies: boolean;
}

export interface AuthModule {
  readonly api: AuthApi;
  readonly router: ModuleRouter;
  readonly authenticate: RequestHandler;
  readonly requireRole: (...roles: Role[]) => RequestHandler;
}

export function createAuthModule(deps: AuthModuleDeps): AuthModule {
  const service = createAuthService({ ...deps, users: userRepository });
  const authenticate = createAuthenticate(service);
  const controller = createAuthController(service, { secureCookies: deps.secureCookies });
  return {
    api: { getPrincipal: (id) => service.getPrincipal(id), getUsers: (ids) => service.getUsers(ids) },
    router: {
      basePath: '/api',
      router: createAuthRouter(controller, {
        devStub: deps.mode === 'dev-stub',
        authenticate,
        loginRateLimitPerMinute: deps.loginRateLimitPerMinute,
      }),
    },
    authenticate,
    requireRole,
  };
}
