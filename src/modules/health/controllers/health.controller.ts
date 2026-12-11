import type { RequestHandler } from 'express';

import type { ReadinessService } from '../services/readiness.service.js';

export interface ReportedFlags {
  readonly dialect: string;
}

export const liveness: RequestHandler = (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'up' });
};

export function readiness(service: ReadinessService, flags: ReportedFlags): RequestHandler {
  return async (_req, res) => {
    const report = await service.evaluate();
    res.setHeader('Cache-Control', 'no-store');
    res.status(report.ready ? 200 : 503).json({
      status: report.ready ? 'up' : 'down',
      checks: Object.fromEntries(report.results.map((result) => [result.name, result.status])),
      flags,
    });
  };
}
