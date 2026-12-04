import { describe, expect, it } from 'vitest';
import { Order } from '../orders/order';
import { Station, dailyCapacity, firstWorkDay, isWorkDay, queueEta, stationLoad, workDays } from './production';

const st = (id: string, doorsPerDay: number, active = true): Station => ({ id, name: id, kind: 'cutting', doorsPerDay, active });
const ord = (id: string, qty: number, dueDate: string, stage = 1): Order => ({
  id, customerId: 'c1', site: '', items: [{ productId: 'p', qty, unitPrice: 1 }], payments: [], status: 'in_progress', stage, createdAt: '2026-01-01', dueDate,
});
// 2026-03-01 is a Sunday
describe('production domain', () => {
  it('skips Kuwait weekend', () => {
    expect(isWorkDay('2026-03-05')).toBe(true);  // Thu
    expect(isWorkDay('2026-03-06')).toBe(false); // Fri
    expect(firstWorkDay('2026-03-06')).toBe('2026-03-08'); // Sun
    expect(workDays('2026-03-05', 3)).toEqual(['2026-03-05', '2026-03-08', '2026-03-09']);
  });
  it('dailyCapacity = slowest active station', () => {
    expect(dailyCapacity([st('a', 20), st('b', 12), st('c', 5, false)])).toBe(12);
    expect(dailyCapacity([])).toBe(0);
  });
  it('spreads doors proportionally and flags overload', () => {
    const days = workDays('2026-03-01', 3);
    const res = stationLoad([ord('o1', 30, '2026-03-03')], [st('a', 8), st('b', 12)], days, '2026-03-01');
    expect(res[0].days.map((d) => d.planned)).toEqual([10, 10, 10]);
    expect(res[0].days.every((d) => d.over)).toBe(true);
    expect(res[1].days.some((d) => d.over)).toBe(false);
  });
  it('ignores orders not in production and overdue orders land on day one', () => {
    const days = workDays('2026-03-01', 2);
    const res = stationLoad([ord('late', 6, '2026-02-01'), ord('done', 9, '2026-03-02', 3)], [st('a', 5)], days, '2026-03-01');
    expect(res[0].days[0].planned).toBe(6);
    expect(res[0].days[1].planned).toBe(0);
  });
  it('queueEta sorts by due date and computes finish dates', () => {
    const q = queueEta([ord('b', 10, '2026-03-10'), ord('a', 10, '2026-03-02')], [st('x', 10)], '2026-03-01');
    expect(q.map((r) => r.orderId)).toEqual(['a', 'b']);
    expect(q[0].etaDate).toBe('2026-03-01');
    expect(q[0].lateByDays).toBe(0);
    expect(q[1].etaDate).toBe('2026-03-02');
  });
  it('queueEta reports lateness', () => {
    const q = queueEta([ord('a', 40, '2026-03-02')], [st('x', 10)], '2026-03-01');
    expect(q[0].etaDate).toBe('2026-03-04');
    expect(q[0].lateByDays).toBe(2);
  });
});
