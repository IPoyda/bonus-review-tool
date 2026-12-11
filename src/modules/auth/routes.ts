import { Router, type RequestHandler } from 'express';

import { rateLimit } from '../../middlewares/rate-limit.js';
import type { createAuthController } from './controllers/auth.controller.js';

export function createAuthRouter(
  controller: ReturnType<typeof createAuthController>,
  options: { devStub: boolean; authenticate: RequestHandler; loginRateLimitPerMinute: number },
): Router {
  const router = Router();
  if (options.devStub) {
    router.get('/auth/dev-users', controller.devUsers);
    router.post(
      '/auth/dev-login',
      rateLimit({ limit: options.loginRateLimitPerMinute, by: 'ip' }),
      controller.devLogin,
    );
  }
  router.post('/auth/logout', options.authenticate, controller.logout);
  router.get('/me', options.authenticate, controller.me);
  return router;
}
