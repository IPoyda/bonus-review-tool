import { describe, expect, it } from 'vitest';

import type { Cents } from '../../../shared/money.js';
import { maxBonusCents, withinSalaryCap, withinTeamBudget } from './rules.js';

const c = (n: number) => n as Cents;

describe('BR1: a bonus can be at most 15% of base salary (AC-008.1)', () => {
  it.each<[number, number, boolean]>([
    [1_230_000, 8_200_000, true],
    [1_230_001, 8_200_000, false],
    [0, 8_200_000, true],
    [1_425_000, 9_500_000, true],
    [1, 6, false],
    [15, 100, true],
    [16, 100, false],
  ])('%i cents on a salary of %i cents → %s', (amount, salary, expected) => {
    expect(withinSalaryCap(c(amount), c(salary))).toBe(expected);
  });

  it('computes the cap without floats, floored to whole cents', () => {
    expect(maxBonusCents(c(8_200_000))).toBe(1_230_000);
    expect(maxBonusCents(c(8_200_001))).toBe(1_230_000);
    expect(maxBonusCents(c(7))).toBe(1);
  });
});

describe('BR2: the team total (pending + approved) stays within the budget (AC-008.1)', () => {
  it.each<[number, number, number, boolean]>([
    [2_400_000, 600_000, 3_000_000, true],
    [2_400_000, 600_001, 3_000_000, false],
    [2_400_000, 1_200_000, 3_000_000, false],
    [0, 0, 0, true],
  ])('others %i + new %i vs budget %i → %s', (others, amount, budget, expected) => {
    expect(withinTeamBudget(c(others), c(amount), c(budget))).toBe(expected);
  });
});
