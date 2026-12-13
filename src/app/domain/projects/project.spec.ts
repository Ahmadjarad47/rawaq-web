import { describe, expect, it } from 'vitest';
import { Project, canClose, canHandover, canReopen, canRelease, isRetentionDue, priceDiffPercent, projectKpis, retentionDueOn, retentionOf, validateProjectDraft } from './project';

const p = (o: Partial<Project> = {}): Project => ({
  id: 'p1', no: 'PRJ-2026-001', name: 'برج', customerId: 'c1', customerName: 'ع', site: 'س', status: 'active', ordersCount: 3, total: 1800, invoiced: 1500, paid: 0, due: 1800,
  retentionHeld: 150, version: '1', ...o,
});

describe('project rules', () => {
  it('validates the draft like the server', () => {
    expect(validateProjectDraft({ customerId: 'c', name: 'برج السالمية', site: 'السالمية' })).toEqual([]);
    expect(validateProjectDraft({ customerId: '', name: 'x', site: '', retentionPercent: 25, retentionMonths: 40 })).toEqual(['customer', 'name', 'site', 'retention', 'months']);
    expect(validateProjectDraft({ customerId: 'c', name: 'برج', site: 'سس', retentionPercent: 10.123 })).toEqual(['retention']);
  });
  it('holds a percentage of the invoiced total', () => {
    expect(retentionOf(10, 1500)).toBe(150);
    expect(retentionOf(3.33, 10)).toBe(0.333);
  });
  it('adds the retention months to the handover date and clamps a short month', () => {
    expect(retentionDueOn('2026-12-11', 12)).toBe('2027-12-11');
    expect(retentionDueOn('2026-01-31', 1)).toBe('2026-02-28');
    expect(retentionDueOn('2026-03-15', 0)).toBe('2026-03-15');
  });
  it('offers the actions that can work', () => {
    expect(canHandover(p())).toBe(true);
    expect(canRelease(p({ status: 'handed_over' }))).toBe(true);
    expect(canRelease(p({ status: 'handed_over', retention: { percent: 10, months: 12, held: 0, releasedOn: '2026-12-01' } }))).toBe(false);
    expect(canClose(p({ status: 'handed_over' }))).toBe(true);
    expect(canReopen(p({ status: 'closed' }))).toBe(true);
    expect(canHandover(p({ status: 'closed' }))).toBe(false);
  });
  it('knows when the retention is due', () => {
    const r = { percent: 10, months: 12, held: 5, dueOn: '2027-01-01' };
    expect(isRetentionDue({ retention: r }, '2026-12-31')).toBe(false);
    expect(isRetentionDue({ retention: r }, '2027-01-01')).toBe(true);
    expect(isRetentionDue({}, '2027-01-01')).toBe(false);
  });
  it('adds up the header figures and the price difference', () => {
    expect(projectKpis([p(), p({ status: 'closed', invoiced: 500, retentionHeld: 0, due: 0 })])).toEqual({ active: 1, invoiced: 2000, retentionHeld: 150, due: 1800 });
    expect(priceDiffPercent(64, 55)).toBe(-14.1);
    expect(priceDiffPercent(0, 5)).toBe(0);
  });
});
