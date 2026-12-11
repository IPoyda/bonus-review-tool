export type Brand<T, B extends string> = T & { readonly __brand: Readonly<Record<B, true>> };

export type Uuid = Brand<string, 'Uuid'>;
export type UserId = Brand<Uuid, 'UserId'>;
export type TeamId = Brand<Uuid, 'TeamId'>;
export type EmployeeId = Brand<Uuid, 'EmployeeId'>;
export type AllocationId = Brand<Uuid, 'AllocationId'>;
export type CycleId = Brand<string, 'CycleId'>;

export type AllocationStatus = 'pending' | 'approved';

export type Dialect = 'postgres' | 'mysql';
export const DIALECTS: readonly Dialect[] = ['postgres', 'mysql'];

export type Role = 'manager' | 'people';

export interface Principal {
  readonly userId: UserId;
  readonly email: string;
  readonly role: Role;
}
