import { Router, type RequestHandler } from 'express';

import type { TeamsController } from './controllers/teams.controller.js';

export function createOrganizationRouter(teams: TeamsController, authenticate: RequestHandler): Router {
  const router = Router();
  router.get('/teams', authenticate, teams.list);
  return router;
}
