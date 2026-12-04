import { describe, expect, it } from 'vitest';
import { Order } from '../orders/order';
import { Job, deliveryKpis, readyToSchedule, stageForStatus, weekDays, weekStart } from './delivery';

const ord = (id: string, stage: number, status: Order['status'] = 'in_progress'): Order => ({
  id, customerId: 'c', site: 's', items: [], payments: [], status, stage, createdAt: '2026-01-01', dueDate: '2026-02-01',
});
const job = (id: string, orderId: string, over: Partial<Job> = {}): Job => ({
  id, orderId, kind: 'delivery', teamId: 't1', date: '2026-03-01', window: 'am', status: 'planned', address: '', ...over,
});
describe('delivery domain', () => {
  it('week starts on Sunday', () => {
    expect(weekStart('2026-03-04')).toBe('2026-03-01');
    expect(weekStart('2026-03-04', 1)).toBe('2026-03-08');
    expect(weekDays('2026-03-01')).toHaveLength(7);
  });
  it('lists orders awaiting a job, ignoring failed jobs', () => {
    const orders = [ord('a', 3), ord('b', 3), ord('c', 4), ord('d', 2)];
    const jobs = [job('1', 'a'), job('2', 'b', { status: 'failed' })];
    const r = readyToSchedule(orders, jobs);
    expect(r.map((x) => x.order.id + ':' + x.kind)).toEqual(['b:delivery', 'c:installation']);
  });
  it('maps completion to order stage', () => {
    expect(stageForStatus({ kind: 'delivery' }, 'done', 3)).toBe(4);
    expect(stageForStatus({ kind: 'installation' }, 'done', 4)).toBe(5);
    expect(stageForStatus({ kind: 'delivery' }, 'done', 5)).toBeNull();
    expect(stageForStatus({ kind: 'delivery' }, 'failed', 3)).toBeNull();
  });
  it('computes KPIs', () => {
    const k = deliveryKpis([job('1', 'a'), job('2', 'b', { date: '2026-03-02', status: 'failed' }), job('3', 'c', { date: '2026-04-01', status: 'done' })], '2026-03-01', weekDays('2026-03-01'));
    expect(k).toEqual({ today: 1, week: 2, failed: 1, open: 1 });
  });
});
