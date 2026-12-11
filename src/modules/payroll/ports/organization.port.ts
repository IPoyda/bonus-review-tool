import type { EmployeeRecord } from '../../organization/index.js';
import type { EmployeeId } from '../../../shared/types.js';

export type { EmployeeRecord };

export interface OrganizationPort {
  getEmployees(ids: readonly EmployeeId[]): Promise<ReadonlyMap<EmployeeId, EmployeeRecord>>;
}
