import type { RequestHandler } from 'express';
import { z } from 'zod';

import { AppError } from '../../../shared/errors.js';
import type { createPayrollService } from '../services/payroll.service.js';

const ExportBody = z.object({ cycle: z.string().max(16).optional() }).strict();

export function createExportController(payroll: ReturnType<typeof createPayrollService>) {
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
