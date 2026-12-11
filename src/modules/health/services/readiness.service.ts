import { type CheckResult, type CheckStatus, type HealthCheck, isReady } from '../model/health.js';

export interface ReadinessReport {
  readonly ready: boolean;
  readonly results: readonly CheckResult[];
}

export interface ReadinessService {
  evaluate(): Promise<ReadinessReport>;
}

export function createReadinessService(checks: readonly HealthCheck[], timeoutMs = 2000): ReadinessService {
  const run = async (check: HealthCheck): Promise<CheckStatus> => {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<CheckStatus>((resolve) => {
      timer = setTimeout(() => {
        resolve('down');
      }, timeoutMs);
    });
    try {
      return await Promise.race([check.check().catch((): CheckStatus => 'down'), timeout]);
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    async evaluate(): Promise<ReadinessReport> {
      const results = await Promise.all(
        checks.map(async (check) => ({
          name: check.name,
          critical: check.critical,
          status: await run(check),
        })),
      );
      return { ready: isReady(results), results };
    },
  };
}
