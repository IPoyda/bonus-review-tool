import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';

import { AppError, type ErrorBody } from '../shared/errors.js';
import type { Logger } from '../shared/logger.js';

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError('NOT_FOUND', 'Not found'));
};

function bodyParserType(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'type' in error && typeof error.type === 'string') {
    return error.type;
  }
  return undefined;
}

function clientStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const status =
    (error as { status?: unknown; statusCode?: unknown }).status ??
    (error as { statusCode?: unknown }).statusCode;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (error instanceof ZodError) {
    const fields = [...new Set(error.issues.map((issue) => issue.path.join('.') || '(body)'))];
    return new AppError('VALIDATION_FAILED', 'Request validation failed', { fields });
  }
  switch (bodyParserType(error)) {
    case 'entity.parse.failed':
      return new AppError('VALIDATION_FAILED', 'Malformed JSON body');
    case 'entity.too.large':
      return new AppError('PAYLOAD_TOO_LARGE', 'Request body is too large');
    case 'charset.unsupported':
    case 'encoding.unsupported':
      return new AppError('UNSUPPORTED_MEDIA_TYPE', 'Unsupported request body encoding');
    default:
      break;
  }
  switch (clientStatus(error)) {
    case undefined:
      return new AppError('INTERNAL', 'Internal server error');
    case 404:
      return new AppError('NOT_FOUND', 'Not found');
    case 413:
      return new AppError('PAYLOAD_TOO_LARGE', 'Request body is too large');
    case 415:
      return new AppError('UNSUPPORTED_MEDIA_TYPE', 'Unsupported request body');
    default:
      return new AppError('VALIDATION_FAILED', 'Malformed request');
  }
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, next) => {
    const appError = toAppError(error);
    if (appError.code === 'INTERNAL') {
      logger.error({ err: error, requestId: req.requestId }, 'unhandled error');
    } else {
      logger.warn({ code: appError.code, requestId: req.requestId }, 'request rejected');
    }
    if (res.headersSent) {
      next(error);
      return;
    }
    const body: ErrorBody = {
      error: {
        code: appError.code,
        message: appError.message,
        requestId: req.requestId,
        ...(appError.details === undefined ? {} : { details: appError.details }),
      },
    };
    res.status(appError.httpStatus).json(body);
  };
}
