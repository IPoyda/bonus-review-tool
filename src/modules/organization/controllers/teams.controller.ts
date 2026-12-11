import type { RequestHandler } from 'express';

import { AppError } from '../../../shared/errors.js';
import { scopeFor } from '../model/directory.js';
import type { DirectoryService } from '../services/directory.service.js';

export function createTeamsController(directory: DirectoryService): { list: RequestHandler } {
  return {
    list: async (req, res) => {
      if (req.principal === undefined) {
        throw new AppError('UNAUTHENTICATED', 'Authentication required');
      }
      const scope = await scopeFor(req.principal, directory.getTeamsManagedBy);
      const teams = await directory.listTeams(scope);
      res.setHeader('Cache-Control', 'no-store');
      res.json(teams.map(({ id, name }) => ({ id, name })));
    },
  };
}
