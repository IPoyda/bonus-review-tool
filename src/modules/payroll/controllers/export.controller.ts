import type { RequestHandler } from 'express';
import { z } from 'zod';

import { AppError } from '../../../shared/errors.js';
import type { PayrollService } from '../services/payroll.service.js';

const ExportBody = z.object({ cycle: z.string().max(16).optional() }).strict();

export interface ExportController {
  readonly create: RequestHandler;
}

export function createExportController(payroll: PayrollService): ExportController {
  const create: RequestHandler = async (req, res) => {
    if (req.principal === undefined) {
      throw new AppError('UNAUTHENTICATED', 'Authentication required');
    }
    const { cycle } = ExportBody.parse(req.body ?? {});
    const { filename, body } = await payroll.exportCsv(req.principal, cycle);
    res
      .status(200)
      .type('text/csv; charset=utf-8')
      .setHeader('Content-Disposition', `attachment; filename="${filename}"`)
      .setHeader('Cache-Control', 'no-store')
      .send(body);
  };
  return { create };
}
