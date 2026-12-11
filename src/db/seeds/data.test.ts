import { describe, expect, it } from 'vitest';

import { validate as isUuid, version as uuidVersion } from 'uuid';

import { decimalToCents } from '../mappers.js';
import { allocations, cycles, employees, teamBudgets, teams, users } from './data.js';

const salaryOf = new Map(employees.map((e) => [e.id, decimalToCents(e.base_salary)]));

describe('seed data (SPEC-004)', () => {
  it('AC-004.5 / BR1: no seeded bonus exceeds 15% of base salary', () => {
    for (const a of allocations) {
      const salary = salaryOf.get(a.employee_id);
      expect(salary, a.employee_id).toBeDefined();
      expect(decimalToCents(a.amount) * 100).toBeLessThanOrEqual((salary ?? 0) * 15);
    }
  });

  it('AC-004.5 / BR2: no team exceeds its budget in any cycle (pending + approved)', () => {
    for (const budget of teamBudgets) {
      const total = allocations
        .filter((a) => a.team_id === budget.team_id && a.cycle_id === budget.cycle_id)
        .reduce((sum, a) => sum + decimalToCents(a.amount), 0);
      expect(total, `${budget.team_id}/${budget.cycle_id}`).toBeLessThanOrEqual(
        decimalToCents(budget.budget),
      );
    }
  });

  it('AC-004.5 / BR3: no seeded bonus is negative, and allocations match their employee team', () => {
    const teamOf = new Map(employees.map((e) => [e.id, e.team_id]));
    for (const a of allocations) {
      expect(decimalToCents(a.amount)).toBeGreaterThanOrEqual(0);
      expect(a.team_id).toBe(teamOf.get(a.employee_id));
    }
  });

  it('uses valid UUIDv7 identifiers and lower-case emails (ADR-0005)', () => {
    for (const row of [...users, ...teams, ...employees, ...allocations]) {
      expect(isUuid(row.id) && uuidVersion(row.id)).toBe(7);
    }
    for (const row of [...users, ...employees]) {
      expect(row.email).toBe(row.email.toLowerCase());
    }
  });

  it('has exactly one open cycle and keeps the prototype fixtures', () => {
    expect(cycles.filter((c) => c.status === 'open').map((c) => c.id)).toEqual(['2026']);
    expect(allocations.some((a) => a.justification.includes('<b>'))).toBe(true);
    expect(allocations.filter((a) => a.cycle_id === '2026' && a.status === 'approved')).toHaveLength(2);
  });
});
