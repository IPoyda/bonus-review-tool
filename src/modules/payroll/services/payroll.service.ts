import { scopeTo } from '../../../db/connection.js';
import type { PayrollTables } from '../../../db/types.js';
import type { UnitOfWork } from '../../../db/unit-of-work.js';
import type { Clock } from '../../../shared/clock.js';
import { AppError } from '../../../shared/errors.js';
import type { IdGenerator } from '../../../shared/ids.js';
import type { Logger } from '../../../shared/logger.js';
import { formatCents } from '../../../shared/money.js';
import type { CycleId, Principal } from '../../../shared/types.js';
import { toCsv } from '../model/csv.js';
import type { BonusPort } from '../ports/bonus.port.js';
import type { OrganizationPort } from '../ports/organization.port.js';
import type { ExportLogRepository } from '../repositories/export-log.repository.js';

export const CSV_HEADER = [
  'employee_id',
  'employee_name',
  'employee_email',
  'team',
  'base_salary',
  'bonus',
  'approved_at',
];
const CYCLE_FORMAT = /^[0-9]{4}$/;

export interface PayrollServiceDeps {
  readonly uow: UnitOfWork;
  readonly exportLog: ExportLogRepository;
  readonly bonus: BonusPort;
  readonly organization: OrganizationPort;
  readonly clock: Clock;
  readonly newId: IdGenerator;
  readonly logger: Logger;
}

export interface PayrollService {
  exportCsv(principal: Principal, requestedCycle?: string): Promise<{ filename: string; body: string }>;
}

export function createPayrollService(deps: PayrollServiceDeps): PayrollService {
  async function resolveCycle(requested: string | undefined): Promise<CycleId> {
    const notFound = new AppError('NOT_FOUND', 'Bonus cycle not found');
    if (requested === undefined) {
      const open = await deps.bonus.openCycleId();
      if (open === null) {
        throw notFound;
      }
      return open;
    }
    if (!CYCLE_FORMAT.test(requested) || !(await deps.bonus.cycleExists(requested as CycleId))) {
      throw notFound;
    }
    return requested as CycleId;
  }

  return {
    async exportCsv(
      principal: Principal,
      requestedCycle?: string,
    ): Promise<{ filename: string; body: string }> {
      if (principal.role !== 'people') {
        throw new AppError('FORBIDDEN', 'Only the People team can export payroll');
      }
      const cycleId = await resolveCycle(requestedCycle);
      const approved = await deps.bonus.listApproved(cycleId);
      const employees = await deps.organization.getEmployees(approved.map((a) => a.employeeId));

      const rows = approved.map((allocation) => {
        const employee = employees.get(allocation.employeeId);
        if (employee === undefined) {
          throw new Error('An approved bonus references a missing employee');
        }
        return { employee, allocation };
      });
      rows.sort(
        (a, b) =>
          a.employee.teamName.localeCompare(b.employee.teamName) ||
          a.employee.name.localeCompare(b.employee.name),
      );

      const now = deps.clock();
      const entry = {
        id: deps.newId(),
        cycleId,
        actorUserId: principal.userId,
        rowCount: rows.length,
        exportedAt: now,
      };
      await deps.uow.run(async (trx) => {
        await deps.exportLog.insert(scopeTo<PayrollTables>(trx), entry);
      });
      deps.logger.info({ cycleId, rowCount: rows.length, userId: principal.userId }, 'payroll exported');

      const body = toCsv(
        CSV_HEADER,
        rows.map(({ employee, allocation }) => [
          employee.id,
          employee.name,
          employee.email,
          employee.teamName,
          formatCents(employee.baseSalaryCents),
          formatCents(allocation.amountCents),
          allocation.approvedAt.toISOString(),
        ]),
      );
      return { filename: `bonus-payroll-${cycleId}.csv`, body };
    },
  };
}
