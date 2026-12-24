import { Order, addPayment, applyDraft, buildOrder, checkPayment, customerStats, draftTotal, dueWithin, filterOrders, orderDue, ordersCsv, overdueOrders, paymentState, salesBy, sortOrders, stageCounts, statusCounts, validateDraft, withStage, removePayment } from './order';

const mk = (p: Partial<Order> = {}): Order => ({
  id: 'ORD-2026-00001', customerId: 'c1', site: 'Villa Qurain', status: 'in_progress', stage: 1, createdAt: '2026-05-01', dueDate: '2026-06-10',
  items: [{ productId: 'p1', qty: 2, unitPrice: 50 }, { productId: 'p2', qty: 1, unitPrice: 30.5 }], payments: [], ...p,
});
const NOW = '2026-06-01';
const name = (o: Order) => (o.customerId === 'c1' ? 'Al Salem' : 'Bader');

describe('order rules', () => {
  it('filters by status key, payment state and query', () => {
    const l = [mk(), mk({ id: 'B', customerId: 'c2', dueDate: '2026-05-20' }), mk({ id: 'C', status: 'completed', stage: 5, payments: [{ amount: 130.5, date: NOW }] })];
    expect(filterOrders(l, { status: 'overdue' }, name, NOW).map((o) => o.id)).toEqual(['B']);
    expect(filterOrders(l, { status: 'completed' }, name, NOW).length).toBe(1);
    expect(filterOrders(l, { pay: 'paid' }, name, NOW).map((o) => o.id)).toEqual(['C']);
    expect(filterOrders(l, { q: 'bader' }, name, NOW).map((o) => o.id)).toEqual(['B']);
    expect(filterOrders(l, { q: 'qurain' }, name, NOW).length).toBe(3);
  });
  it('counts statuses with overdue exclusive', () => {
    const c = statusCounts([mk(), mk({ dueDate: '2026-05-20' }), mk({ status: 'cancelled' })], NOW);
    expect(c).toEqual({ all: 3, pending: 0, in_progress: 1, completed: 0, cancelled: 1, overdue: 1 });
  });
  it('sorts', () => {
    const a = mk({ id: 'A', createdAt: '2026-05-01', dueDate: '2026-06-20' });
    const b = mk({ id: 'B', createdAt: '2026-05-05', dueDate: '2026-06-05', items: [{ productId: 'p', qty: 100, unitPrice: 9 }] });
    expect(sortOrders([a, b], 'newest')[0].id).toBe('B');
    expect(sortOrders([a, b], 'due')[0].id).toBe('B');
    expect(sortOrders([a, b], 'amount')[0].id).toBe('B');
  });
  it('counts active orders per stage only', () => {
    const c = stageCounts([mk({ stage: 1 }), mk({ stage: 1 }), mk({ stage: 3 }), mk({ status: 'completed', stage: 5 }), mk({ status: 'cancelled', stage: 0 })]);
    expect(c).toEqual([0, 2, 0, 1, 0, 0]);
  });
  it('finds due and overdue', () => {
    const l = [mk({ id: 'a', dueDate: '2026-06-03' }), mk({ id: 'b', dueDate: '2026-06-09' }), mk({ id: 'c', dueDate: '2026-05-30' }), mk({ id: 'd', dueDate: '2026-06-02', status: 'completed' })];
    expect(dueWithin(l, 7, NOW).map((o) => o.id)).toEqual(['a']);
    expect(overdueOrders(l, NOW).map((o) => o.id)).toEqual(['c']);
  });
  it('rejects payments above remaining and accepts exact remainder', () => {
    const o = mk({ payments: [{ amount: 100, date: NOW }] });
    expect(orderDue(o)).toBeCloseTo(30.5);
    expect(orderDue({ ...o, status: 'cancelled' })).toBe(0);
    expect(checkPayment(o, 30.501)).toBe('exceeds');
    expect(checkPayment(o, 0)).toBe('invalid');
    expect(checkPayment(o, NaN)).toBe('invalid');
    expect(checkPayment(o, 30.5)).toBe('ok');
    expect(checkPayment(mk({ status: 'cancelled' }), 1)).toBe('cancelled');
    const paid = addPayment(o, { amount: 30.5, date: NOW });
    expect(paymentState(paid)).toBe('paid');
    expect(paymentState(removePayment(paid, 1))).toBe('partial');
  });
  it('validates and builds drafts', () => {
    const d = { customerId: '', site: ' ', dueDate: '', items: [{ productId: '', qty: 1, unitPrice: 0 }] };
    expect(validateDraft(d)).toEqual(['customer', 'site', 'due', 'items']);
    expect(validateDraft({ ...d, customerId: 'c', site: 's', dueDate: NOW, items: [{ productId: 'p', qty: 0, unitPrice: 5 }] })).toEqual(['qty']);
    const ok = { customerId: 'c1', site: ' Site ', dueDate: '2026-06-20', items: [{ productId: 'p1', qty: 2, unitPrice: 10 }, { productId: '', qty: 1, unitPrice: 0 }] };
    expect(validateDraft(ok)).toEqual([]);
    expect(draftTotal(ok.items)).toBe(20);
    const o = buildOrder(ok, [mk({ id: 'ORD-2026-00007' })], NOW);
    expect(o.id).toBe('ORD-2026-00008'.replace('2026', String(new Date().getFullYear())) );
    expect(o.items.length).toBe(1);
    expect(o.status).toBe('pending');
    expect(o.stage).toBe(0);
    const edited = applyDraft(mk({ payments: [{ amount: 5, date: NOW }] }), ok);
    expect(edited.payments.length).toBe(1);
    expect(edited.site).toBe('Site');
  });
  it('withStage completes at the last stage and reopens when moved back', () => {
    expect(withStage(mk(), 5).status).toBe('completed');
    expect(withStage(mk({ status: 'completed', stage: 5 }), 0).status).toBe('pending');
    expect(withStage(mk({ status: 'cancelled' }), 3).status).toBe('cancelled');
  });
  it('rolls up customer stats ignoring cancelled from totals', () => {
    const l = [mk({ payments: [{ amount: 50, date: NOW }] }), mk({ id: 'X', status: 'cancelled' }), mk({ id: 'Y', customerId: 'c2' })];
    const s = customerStats(l, 'c1');
    expect(s).toEqual({ orders: 2, total: 130.5, paid: 50, outstanding: 80.5 });
  });
  it('groups sales and exports csv with escaping', () => {
    const l = [mk(), mk({ status: 'cancelled' })];
    expect(salesBy(l, (i) => i.productId)).toEqual({ p1: 100, p2: 30.5 });
    const csv = ordersCsv([mk({ site: 'a"b' })], name);
    expect(csv.split('\r\n').length).toBe(2);
    expect(csv).toContain('"a""b"');
  });
  it('neutralises spreadsheet formulas in csv cells', () => {
    const csv = ordersCsv([mk({ site: '=HYPERLINK("http://x")' })], () => '@cmd');
    expect(csv).toContain(`"'=HYPERLINK(`);
    expect(csv).toContain(`"'@cmd"`);
  });
});

import { cancelOrder, reopenOrder } from './order';
describe('cancel / reopen', () => {
  it('cancels and reopens by stage', () => {
    expect(cancelOrder(mk()).status).toBe('cancelled');
    expect(reopenOrder(cancelOrder(mk({ stage: 2 }))).status).toBe('in_progress');
    expect(reopenOrder(cancelOrder(mk({ stage: 0, status: 'pending' }))).status).toBe('pending');
    expect(reopenOrder(mk()).status).toBe('in_progress');
  });
});

import { customerHasOrders } from './order';
describe('customer deletion guard', () => {
  it('blocks when any order exists', () => {
    expect(customerHasOrders([mk({ status: 'cancelled' })], 'c1')).toBe(true);
    expect(customerHasOrders([mk()], 'c9')).toBe(false);
  });
});
