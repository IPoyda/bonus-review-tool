export type CheckStatus = 'up' | 'down';

export interface HealthCheck {
  readonly name: string;
  readonly critical: boolean;
  check(): Promise<CheckStatus>;
}

export interface CheckResult {
  readonly name: string;
  readonly critical: boolean;
  readonly status: CheckStatus;
}

export function isReady(results: readonly CheckResult[]): boolean {
  return results.every((result) => !result.critical || result.status === 'up');
}
