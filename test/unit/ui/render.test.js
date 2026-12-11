// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { debounce, renderBudget, renderHistory, renderRow, sheetUrl } from '../../../public/render.js';

const XSS = '<img src=x onerror="window.__pwned=true">';

const row = (overrides = {}) => ({
  employeeId: 'e-1',
  name: 'Aisha Rahman',
  title: 'Senior Engineer',
  teamId: 't-1',
  teamName: 'Payments',
  baseSalary: 95000,
  rating: 'Exceeds',
  maxBonus: 14250,
  allocation: {
    id: 'a-1',
    employeeId: 'e-1',
    cycleId: '2026',
    amount: 12000,
    justification: 'Led the <b>card payments</b> migration',
    status: 'pending',
    version: 1,
    updatedAt: '2026-12-01T09:00:00.000Z',
  },
  previousBonus: { cycleId: '2025', amount: 10000 },
  ...overrides,
});

const manager = { role: 'manager', cycleOpen: true };
const people = { role: 'people', cycleOpen: true };

describe('AC-015.1 / S4: untrusted values are rendered as text', () => {
  it('never creates elements from names, titles, ratings or justifications', () => {
    const tr = renderRow(
      row({
        name: XSS,
        title: XSS,
        rating: XSS,
        teamName: XSS,
        allocation: { ...row().allocation, justification: XSS },
      }),
      manager,
    );
    document.body.append(tr);
    expect(tr.querySelectorAll('img')).toHaveLength(0);
    expect(tr.textContent).toContain(XSS);
    expect(tr.querySelector('input[name="justification"]').value).toBe(XSS);
    expect(window.__pwned).toBeUndefined();
  });

  it('shows the seeded <b> justification literally', () => {
    const tr = renderRow(row(), people);
    expect(tr.querySelector('b')).toBeNull();
    expect(tr.textContent).toContain('Led the <b>card payments</b> migration');
  });

  it('renders history and budgets as text too', () => {
    const list = renderHistory([
      {
        action: 'updated',
        oldAmount: 100,
        newAmount: 200,
        oldStatus: 'pending',
        newStatus: 'pending',
        oldJustification: XSS,
        newJustification: XSS,
        actor: { id: 'u', displayName: XSS },
        occurredAt: '2026-12-01T09:00:00.000Z',
      },
    ]);
    expect(list.querySelectorAll('img')).toHaveLength(0);
    expect(list.textContent).toContain(XSS);
    const budget = renderBudget({
      teamId: 't',
      teamName: XSS,
      budget: 30000,
      approved: 12000,
      pending: 12000,
      remaining: 6000,
    });
    expect(budget.querySelectorAll('img')).toHaveLength(0);
    expect(budget.textContent).toContain(XSS);
  });
});

describe('history entries', () => {
  const entry = (oldAmount, newAmount) => ({
    action: 'approved',
    oldAmount,
    newAmount,
    oldStatus: 'pending',
    newStatus: 'approved',
    oldJustification: 'x',
    newJustification: 'x',
    actor: { id: 'u', displayName: 'Priya Shah' },
    occurredAt: '2026-12-01T09:00:00.000Z',
  });

  it('shows an amount change with an arrow, and an unchanged amount once', () => {
    expect(renderHistory([entry(100, 200)]).textContent).toContain('$100.00 → $200.00');
    const approval = renderHistory([entry(6000, 6000)]).textContent;
    expect(approval).not.toContain('→ $6,000.00');
    expect(approval).toContain('$6,000.00 (pending → approved)');
  });
});

describe('AC-015.4: actions follow the role and the cycle', () => {
  const actions = (tr) => [...tr.querySelectorAll('button[data-action]')].map((b) => b.dataset.action).sort();

  it('a manager can save and see history, but never approve', () => {
    expect(actions(renderRow(row(), manager))).toEqual(['history', 'save']);
  });

  it('the People team approves pending bonuses only, and never edits (D2)', () => {
    expect(actions(renderRow(row(), people))).toEqual(['approve', 'history']);
    const approved = renderRow(row({ allocation: { ...row().allocation, status: 'approved' } }), people);
    expect(actions(approved)).toEqual(['history']);
    expect(renderRow(row(), people).querySelectorAll('input')).toHaveLength(0);
  });

  it('a closed cycle is read-only', () => {
    expect(actions(renderRow(row(), { role: 'manager', cycleOpen: false }))).toEqual(['history']);
  });

  it('a row without an allocation offers save but no history', () => {
    expect(actions(renderRow(row({ allocation: null }), manager))).toEqual(['save']);
  });

  it('carries the version for optimistic concurrency (D6)', () => {
    const approve = renderRow(row(), people).querySelector('button[data-action="approve"]');
    expect(approve.dataset.allocationId).toBe('a-1');
    expect(approve.dataset.version).toBe('1');
  });

  it("shows last year's approved bonus, or a dash (E5)", () => {
    expect(renderRow(row(), manager).querySelector('[data-col="last-year"]').textContent).toBe('$10,000.00');
    expect(
      renderRow(row({ previousBonus: null }), manager).querySelector('[data-col="last-year"]').textContent,
    ).toBe('—');
  });
});

describe('AC-015.3 / C7: search requests', () => {
  it('encodes the search term', () => {
    expect(sheetUrl('a&b#c%')).toBe('/api/review-sheet?search=a%26b%23c%25');
    expect(sheetUrl('')).toBe('/api/review-sheet');
  });

  describe('debounce', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('fires once after typing stops', () => {
      const fn = vi.fn();
      const debounced = debounce(fn, 300);
      for (const value of ['a', 'ai', 'ais', 'aish', 'aisha']) {
        debounced(value);
      }
      expect(fn).not.toHaveBeenCalled();
      vi.advanceTimersByTime(300);
      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn).toHaveBeenCalledWith('aisha');
    });
  });
});
