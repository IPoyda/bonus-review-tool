export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'RATE_LIMITED'
  | 'VERSION_CONFLICT'
  | 'ALREADY_APPROVED'
  | 'CYCLE_CLOSED'
  | 'BONUS_EXCEEDS_SALARY_CAP'
  | 'TEAM_BUDGET_EXCEEDED'
  | 'INTERNAL';

export const HTTP_STATUS: Readonly<Record<ErrorCode, number>> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  RATE_LIMITED: 429,
  VERSION_CONFLICT: 409,
  ALREADY_APPROVED: 409,
  CYCLE_CLOSED: 409,
  BONUS_EXCEEDS_SALARY_CAP: 422,
  TEAM_BUDGET_EXCEEDED: 422,
  INTERNAL: 500,
};

export interface ErrorBody {
  error: { code: ErrorCode; message: string; requestId: string; details?: unknown };
}

export class AppError extends Error {
  readonly httpStatus: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.httpStatus = HTTP_STATUS[code];
  }
}
