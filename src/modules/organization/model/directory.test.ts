import { describe, expect, it, vi } from 'vitest';

import type { Principal, TeamId, UserId } from '../../../shared/types.js';
import { hasControlCharacters, scopeFor, type TeamSummary } from './directory.js';

const maya: Principal = { userId: 'u-maya' as UserId, email: 'maya.chen@example.com', role: 'manager' };
const priya: Principal = { userId: 'u-priya' as UserId, email: 'priya.shah@example.com', role: 'people' };
const team = (id: string): TeamSummary => ({ id: id as TeamId, name: id, managerUserId: maya.userId });

describe('BR4: scope by role (AC-007.4)', () => {
  it('gives the People team every team, without looking up managed teams', async () => {
    const teamsManagedBy = vi.fn();
    expect(await scopeFor(priya, teamsManagedBy)).toEqual({ kind: 'all' });
    expect(teamsManagedBy).not.toHaveBeenCalled();
  });

  it('gives a manager exactly the teams they manage', async () => {
    const teamsManagedBy = vi.fn(() => Promise.resolve([team('payments'), team('data')]));
    expect(await scopeFor(maya, teamsManagedBy)).toEqual({ kind: 'teams', teamIds: ['payments', 'data'] });
    expect(teamsManagedBy).toHaveBeenCalledWith('u-maya');
  });

  it('gives a manager with no teams an empty scope, never "all"', async () => {
    expect(await scopeFor(maya, () => Promise.resolve([]))).toEqual({ kind: 'teams', teamIds: [] });
  });
});

describe('AC-010.5: search terms', () => {
  it.each([
    ['Carla Mendes', false],
    ['Zoë Ångström', false],
    ['', false],
    ['a\u0000b', true],
    ['a\nb', true],
    ['a\tb', true],
    ['\u007f', true],
  ])('%j has control characters: %s', (term, expected) => {
    expect(hasControlCharacters(term)).toBe(expected);
  });
});
