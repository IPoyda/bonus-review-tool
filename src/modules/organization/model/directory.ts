import type { Cents } from '../../../shared/money.js';
import type { EmployeeId, Principal, TeamId, UserId } from '../../../shared/types.js';

export type TeamScope =
  { readonly kind: 'all' } | { readonly kind: 'teams'; readonly teamIds: readonly TeamId[] };

export interface TeamSummary {
  readonly id: TeamId;
  readonly name: string;
  readonly managerUserId: UserId;
}

export interface EmployeeRecord {
  readonly id: EmployeeId;
  readonly name: string;
  readonly email: string;
  readonly title: string | null;
  readonly teamId: TeamId;
  readonly teamName: string;
  readonly baseSalaryCents: Cents;
  readonly rating: string | null;
}

export const MAX_SEARCH_LENGTH = 100;

export function hasControlCharacters(text: string): boolean {
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export async function scopeFor(
  principal: Principal,
  teamsManagedBy: (userId: UserId) => Promise<readonly TeamSummary[]>,
): Promise<TeamScope> {
  if (principal.role === 'people') {
    return { kind: 'all' };
  }
  return { kind: 'teams', teamIds: (await teamsManagedBy(principal.userId)).map((team) => team.id) };
}
