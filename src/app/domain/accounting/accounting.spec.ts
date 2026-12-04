import { describe, expect, it } from 'vitest';
import { CostProfile, ageBucket, agingTotals, costBreakdown, filterByPeriod, isLowMargin, periodStart, profitByCustomer, profitByDoorType, quote, receivablesAging } from './accounting';
import { Order } from '../orders/order';

const order = (id: string, customerId: string, createdAt: string, qty: number, unitPrice: number, paid = 0, productId = 'p1', status: Order['status'] = 'pending'): Order => ({
  id, customerId, site: 's', items: [{ productId, qty, unitPrice }], payments: paid ? [{ amount: paid, date: createdAt }] : [], status, stage: 0, createdAt, dueDate: createdAt,
});
const costs: CostProfile[] = [
  { id: 'cp-p1', productId: 'p1', materialCost: 10, laborCost: 5, overheadPct: 0 },
  { id: 'cp-p4', productId: 'p4', materialCost: 20, laborCost: 10, overheadPct: 10 },
];

describe('accounting – periods', () => {
  it('computes period starts', () => {
    expect(periodStart('month', '2026-05-17')).toBe('2026-05-01');
    expect(periodStart('year', '2026-05-17')).toBe('2026-01-01');
    expect(periodStart('d30', '2026-05-31')).toBe('2026-05-01');
    expect(periodStart('all')).toBeNull();
  });
  it('filters orders by createdAt', () => {
    const os = [order('a', 'c1', '2026-05-02', 1, 10), order('b', 'c1', '2026-03-02', 1, 10)];
    expect(filterByPeriod(os, 'month', '2026-05-17').map((o) => o.id)).toEqual(['a']);
    expect(filterByPeriod(os, 'all', '2026-05-17')).toHaveLength(2);
  });
});

describe('accounting – grouping', () => {
  const os = [order('a', 'c1', '2026-05-02', 2, 38), order('b', 'c2', '2026-05-03', 1, 64, 0, 'p4'), order('c', 'c1', '2026-05-04', 5, 38, 0, 'p1', 'cancelled'), order('d', 'c3', '2026-05-04', 1, 99, 0, 'p9')];
  it('groups by door type and skips cancelled / uncosted lines', () => {
    const rows = profitByDoorType(os, costs, [{ id: 'p1', type: 'PVC' }, { id: 'p4', type: 'WPVC' }, { id: 'p9', type: 'WPVC' }]);
    expect(rows.map((r) => r.key)).toEqual(['PVC', 'WPVC']);
    expect(rows[0].revenue).toBe(76);
    expect(rows[0].cost).toBe(30);
    expect(rows[1].revenue).toBe(64);
    expect(rows[1].cost).toBeCloseTo(33);
  });
  it('groups by customer, sorted by revenue and limited', () => {
    const rows = profitByCustomer(os, costs, 1);
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe('c1');
    expect(rows[0].marginPct).toBeCloseTo(((76 - 30) / 76) * 100);
  });
});

describe('accounting – cost profile', () => {
  it('computes margin and flags low margin', () => {
    const b = costBreakdown(costs[1], 64);
    expect(b.unit).toBeCloseTo(33);
    expect(b.marginPct).toBeCloseTo(48.4375);
    expect(isLowMargin(24.9)).toBe(true);
    expect(isLowMargin(25)).toBe(false);
    expect(costBreakdown(costs[0], 0).marginPct).toBe(0);
  });
});

describe('accounting – receivables aging', () => {
  it('buckets by order age', () => {
    expect(ageBucket(30)).toBe('b30');
    expect(ageBucket(31)).toBe('b60');
    expect(ageBucket(60)).toBe('b60');
    expect(ageBucket(61)).toBe('b90');
  });
  it('sums outstanding per customer and ignores paid / cancelled', () => {
    const now = '2026-06-30';
    const os = [
      order('a', 'c1', '2026-06-20', 1, 100, 40),
      order('b', 'c1', '2026-05-15', 1, 50),
      order('c', 'c2', '2026-03-01', 1, 70),
      order('d', 'c2', '2026-06-01', 1, 10, 10),
      order('e', 'c3', '2026-06-01', 1, 10, 0, 'p1', 'cancelled'),
    ];
    const rows = receivablesAging(os, now);
    expect(rows.map((r) => r.customerId)).toEqual(['c1', 'c2']);
    expect(rows[0]).toMatchObject({ b30: 60, b60: 50, b90: 0, total: 110 });
    expect(rows[1]).toMatchObject({ b90: 70, total: 70 });
    expect(agingTotals(rows).total).toBe(180);
  });
});

describe('accounting – quote', () => {
  it('applies discount then VAT and computes margin on net', () => {
    const q = quote({ unitPrice: 100, qty: 10, discountPct: 10, vatPct: 5, unitCost: 60 });
    expect(q.gross).toBe(1000);
    expect(q.net).toBe(900);
    expect(q.vat).toBe(45);
    expect(q.total).toBe(945);
    expect(q.profit).toBe(300);
    expect(q.marginPct).toBeCloseTo(33.333, 2);
  });
  it('is safe with bad input', () => {
    const q = quote({ unitPrice: 10, qty: -3, discountPct: 250, vatPct: NaN });
    expect(q.total).toBe(0);
    expect(q.marginPct).toBe(0);
  });
});
