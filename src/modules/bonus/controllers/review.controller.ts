import type { RequestHandler } from 'express';
import { z } from 'zod';

import { AppError } from '../../../shared/errors.js';
import type { ReviewService } from '../services/review.service.js';

const SheetQuery = z.object({ search: z.string().optional() });

export interface ReviewController {
  readonly sheet: RequestHandler;
  readonly history: RequestHandler<{ allocationId: string }>;
}

export function createReviewController(reviews: ReviewService): ReviewController {
  const sheet: RequestHandler = async (req, res) => {
    if (req.principal === undefined) {
      throw new AppError('UNAUTHENTICATED', 'Authentication required');
    }
    const { search } = SheetQuery.parse(req.query);
    const body = await reviews.sheet(req.principal, search ?? '');
    res.setHeader('Cache-Control', 'no-store');
    res.json(body);
  };

  const history: RequestHandler<{ allocationId: string }> = async (req, res) => {
    if (req.principal === undefined) {
      throw new AppError('UNAUTHENTICATED', 'Authentication required');
    }
    const body = await reviews.history(req.principal, req.params.allocationId);
    res.setHeader('Cache-Control', 'no-store');
    res.json(body);
  };

  return { sheet, history };
}
