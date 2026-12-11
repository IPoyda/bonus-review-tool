import { pino, type DestinationStream, type Logger } from 'pino';

export type { Logger } from 'pino';

export const REDACTED_KEYS = [
  'amount',
  'oldAmount',
  'newAmount',
  'baseSalary',
  'base_salary',
  'salary',
  'budget',
  'justification',
  'oldJustification',
  'newJustification',
  'password',
  'secret',
  'token',
  'cookie',
  'authorization',
  'set-cookie',
] as const;

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

export function redactionPaths(keys: readonly string[] = REDACTED_KEYS): string[] {
  return keys.flatMap((key) => {
    const bracketed = !IDENTIFIER.test(key);
    const segment = bracketed ? `["${key}"]` : key;
    const under = (prefix: string) => (bracketed ? `${prefix}${segment}` : `${prefix}.${segment}`);
    return [segment, under('*'), under('*.*')];
  });
}

const DRIVER_ERROR_MARKERS = ['sqlState', 'sqlMessage', 'sql', 'errno', 'severity', 'detail'] as const;
const MAX_CAUSE_DEPTH = 3;

function stackFrames(error: Error): string | undefined {
  return error.stack
    ?.split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

const pick = (source: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(
    keys
      .filter((key) => typeof source[key] === 'string' || typeof source[key] === 'number')
      .map((key) => [key, source[key]]),
  );

export function serializeError(error: unknown, depth = 0): Record<string, unknown> {
  if (!(error instanceof Error)) {
    return { type: typeof error, value: '[non-Error value not logged]' };
  }
  const fields = error as Error & Record<string, unknown>;
  const type = error.constructor.name || error.name;
  const cause =
    fields.cause !== undefined && depth < MAX_CAUSE_DEPTH
      ? { cause: serializeError(fields.cause, depth + 1) }
      : {};
  if (DRIVER_ERROR_MARKERS.some((marker) => marker in fields)) {
    return {
      type,
      database: true,
      ...pick(fields, ['code', 'errno', 'sqlState', 'constraint', 'table', 'column', 'routine']),
      stack: stackFrames(error),
      ...cause,
    };
  }
  return { type, message: error.message, ...pick(fields, ['code']), stack: stackFrames(error), ...cause };
}

export interface LoggerOptions {
  readonly level: string;
  readonly service: string;
  readonly env: string;
}

export function createLogger(options: LoggerOptions, destination?: DestinationStream): Logger {
  return pino(
    {
      level: options.level,
      base: { service: options.service, env: options.env },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: redactionPaths(), censor: '[REDACTED]' },
      serializers: { err: serializeError },
    },
    destination,
  );
}
