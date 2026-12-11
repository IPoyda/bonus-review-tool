import type { RequestHandler } from 'express';
import { z } from 'zod';

import { AppError } from '../../../shared/errors.js';
import { parseMoneyInput } from '../../../shared/money.js';
import type { Principal } from '../../../shared/types.js';
import type { AllocationService } from '../services/allocation.service.js';
import type { ApprovalService } from '../services/approval.service.js';

const SaveBody = z
  .object({
    amount: z.union([z.number(), z.string()]),
    justification: z.string().trim().min(1).max(500),
    expectedVersion: z.number().int().min(1).optional(),
  })
  .strict();

const ApproveBody = z.object({ expectedVersion: z.number().int().min(1) }).strict();

const principalOf = (principal: Principal | undefined): Principal => {
  if (principal === undefined) {
    throw new AppError('UNAUTHENTICATED', 'Authentication required');
  }
  return principal;
};

export interface AllocationController {
  readonly save: RequestHandler<{ employeeId: string }>;
  readonly approve: RequestHandler<{ allocationId: string }>;
}

export function createAllocationController(services: {
  readonly allocations: AllocationService;
  readonly approvals: ApprovalService;
}): AllocationController {
  const save: RequestHandler<{ employeeId: string }> = async (req, res) => {
    const body = SaveBody.parse(req.body);
    const amountCents = parseMoneyInput(body.amount);
    if (amountCents === null) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Amount must be a non-negative number with at most 2 decimals',
        {
          fields: ['amount'],
        },
      );
    }
    const dto = await services.allocations.save(principalOf(req.principal), req.params.employeeId, {
      amountCents,
      justification: body.justification,
      ...(body.expectedVersion === undefined ? {} : { expectedVersion: body.expectedVersion }),
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json(dto);
  };

  const approve: RequestHandler<{ allocationId: string }> = async (req, res) => {
    const { expectedVersion } = ApproveBody.parse(req.body);
    const dto = await services.approvals.approve(
      principalOf(req.principal),
      req.params.allocationId,
      expectedVersion,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json(dto);
  };

  return { save, approve };
}
