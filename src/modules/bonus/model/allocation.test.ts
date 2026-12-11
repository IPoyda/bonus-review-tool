import { describe, expect, it } from 'vitest';

import type { Cents } from '../../../shared/money.js';
import type { AllocationId, CycleId, EmployeeId, TeamId, UserId } from '../../../shared/types.js';
import { type Allocation, historyEntry, toAllocationDto } from './allocation.js';

const manager = '0190a000-0001-7000-8000-000000000002' as UserId;
const people = '0190a000-0001-7000-8000-000000000004' as UserId;
const created = new Date('2026-12-01T09:00:00.000Z');

const pending: Allocation = {
  id: '0190a000-0005-7000-8000-000000000001' as AllocationId,
  employeeId: '0190a000-0003-7000-8000-000000000002' as EmployeeId,
  teamId: '0190a000-0002-7000-8000-000000000001' as TeamId,
  cycleId: '2026' as CycleId,
  amountCents: 600_029 as Cents,
  justification: 'Owned the refunds service',
  status: 'pending',
  version: 1,
  createdBy: manager,
  createdAt: created,
  updatedBy: manager,
  updatedAt: created,
  approvedBy: null,
  approvedAt: null,
};

describe('allocation DTO (SPEC-008)', () => {
  it('exposes the amount as an exact decimal number and the time in UTC', () => {
    expect(toAllocationDto(pending)).toEqual({
      id: pending.id,
      employeeId: pending.employeeId,
      cycleId: '2026',
      amount: 6000.29,
      justification: 'Owned the refunds service',
      status: 'pending',
      version: 1,
      updatedAt: '2026-12-01T09:00:00.000Z',
    });
  });

  it('never exposes the team or the audit columns', () => {
    const dto = toAllocationDto(pending);
    for (const key of ['teamId', 'createdBy', 'updatedBy', 'approvedBy', 'approvedAt', 'amountCents']) {
      expect(dto).not.toHaveProperty(key);
    }
  });
});

describe('E1: history entries (AC-010.4, AC-009.5)', () => {
  const at = new Date('2026-12-02T10:00:00.000Z');

  it('records a creation with no previous values', () => {
    const entry = historyEntry('h1', 'created', null, pending, manager, at);
    expect(entry).toEqual({
      id: 'h1',
      allocationId: pending.id,
      cycleId: '2026',
      employeeId: pending.employeeId,
      action: 'created',
      oldAmountCents: null,
      newAmountCents: 600_029,
      oldStatus: null,
      newStatus: 'pending',
      oldJustification: null,
      newJustification: 'Owned the refunds service',
      actorUserId: manager,
      occurredAt: at,
    });
  });

  it('records both sides of a change, and who made it', () => {
    const approved: Allocation = {
      ...pending,
      status: 'approved',
      version: 2,
      approvedBy: people,
      approvedAt: at,
    };
    const entry = historyEntry('h2', 'approved', pending, approved, people, at);
    expect(entry).toMatchObject({
      action: 'approved',
      oldAmountCents: 600_029,
      newAmountCents: 600_029,
      oldStatus: 'pending',
      newStatus: 'approved',
      oldJustification: 'Owned the refunds service',
      actorUserId: people,
    });
  });
});
