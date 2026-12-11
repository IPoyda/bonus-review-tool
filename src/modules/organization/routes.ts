import { Router, type RequestHandler } from 'express';

import type { createTeamsController } from './controllers/teams.controller.js';

export function createOrganizationRouter(
  teams: ReturnType<typeof createTeamsController>,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.get('/teams', authenticate, teams.list);
  return router;
}
