export type DbErrorKind =
  | 'unique_violation'
  | 'foreign_key_violation'
  | 'check_violation'
  | 'not_null_violation'
  | 'deadlock'
  | 'lock_timeout'
  | 'other';

const POSTGRES: Readonly<Record<string, DbErrorKind>> = {
  '23505': 'unique_violation',
  '23503': 'foreign_key_violation',
  '23514': 'check_violation',
  '23502': 'not_null_violation',
  '40P01': 'deadlock',
  '55P03': 'lock_timeout',
};

const MYSQL: Readonly<Record<string, DbErrorKind>> = {
  ER_DUP_ENTRY: 'unique_violation',
  ER_NO_REFERENCED_ROW_2: 'foreign_key_violation',
  ER_ROW_IS_REFERENCED_2: 'foreign_key_violation',
  ER_CHECK_CONSTRAINT_VIOLATED: 'check_violation',
  ER_BAD_NULL_ERROR: 'not_null_violation',
  ER_LOCK_DEADLOCK: 'deadlock',
  ER_LOCK_WAIT_TIMEOUT: 'lock_timeout',
};

const field = (error: unknown, key: string): string | undefined => {
  if (typeof error !== 'object' || error === null || !(key in error)) {
    return undefined;
  }
  const value = (error as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
};

export function classifyDbError(error: unknown): DbErrorKind {
  const code = field(error, 'code');
  if (code === undefined) {
    return 'other';
  }
  return POSTGRES[code] ?? MYSQL[code] ?? 'other';
}

export function violatedConstraint(error: unknown): string | undefined {
  const pgConstraint = field(error, 'constraint');
  if (pgConstraint !== undefined) {
    return pgConstraint;
  }
  const message = field(error, 'sqlMessage') ?? '';
  const match =
    /for key '(?:[^'.]+\.)?([A-Za-z0-9_]+)'/.exec(message) ??
    /Check constraint '([A-Za-z0-9_]+)'/.exec(message) ??
    /CONSTRAINT `([A-Za-z0-9_]+)`/.exec(message);
  return match?.[1];
}
