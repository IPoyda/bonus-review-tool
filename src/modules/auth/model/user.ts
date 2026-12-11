import type { Role, UserId } from '../../../shared/types.js';

export interface User {
  readonly id: UserId;
  readonly email: string;
  readonly displayName: string;
  readonly role: Role;
  readonly sessionVersion: number;
}

export interface DevUserDto {
  readonly id: UserId;
  readonly displayName: string;
  readonly role: Role;
}
