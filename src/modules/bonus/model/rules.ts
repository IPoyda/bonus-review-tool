import type { Cents } from '../../../shared/money.js';

const CAP_PERCENT = 15;

export function withinSalaryCap(amount: Cents, baseSalary: Cents): boolean {
  return amount * 100 <= baseSalary * CAP_PERCENT;
}

export function maxBonusCents(baseSalary: Cents): Cents {
  return Math.floor((baseSalary * CAP_PERCENT) / 100) as Cents;
}

export function withinTeamBudget(othersTotal: Cents, amount: Cents, budget: Cents): boolean {
  return othersTotal + amount <= budget;
}
