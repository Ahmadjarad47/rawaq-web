import { describe, expect, it } from 'vitest';
import { orderDue, orderNo, orderPaid, orderTotal, doorCount, paymentState, removePaymentOf } from '../../domain/orders/order';
import {
  orderCountsFromDto, orderFromDto, orderStatusFromApi, orderStatusToApi, orderToBody, paymentBody,
} from './orders.mapper';
import { detail, listRow } from './orders.testing';

describe('orders mapper', () => {
  it('maps kebab statuses to the SPA snake_case and back', () => {
    expect(orderStatusFromApi('in-progress')).toBe('in_progress');
    expect(orderStatusToApi('in_progress')).toBe('in-progress');
    expect(orderStatusToApi('overdue')).toBe('overdue');
    expect(orderStatusToApi('all')).toBe('all');
  });

  it('a list row without include keeps the server number and the server-computed totals; it has no lines', () => {
    const o = orderFromDto(listRow());
    expect(o).toMatchObject({ id: 'o1', no: 'ORD-2026-00001', customerName: 'منى', status: 'in_progress', stage: 2, createdAt: '2026-11-20', dueDate: '2026-12-01', version: '7' });
    expect(o.items).toEqual([]);
    expect(orderNo(o)).toBe('ORD-2026-00001');
    // totals come from the server even without lines
    expect([orderTotal(o), orderPaid(o), orderDue(o), doorCount(o), paymentState(o)]).toEqual([181.5, 100, 81.5, 3, 'partial']);
  });

  it('a list row with include=items,payments carries its lines and payments (same shapes as the detail); null include fields give none', () => {
    const d = detail();
    const o = orderFromDto({ ...listRow(), items: d.items, payments: d.payments });
    expect(o.items).toEqual([{ id: 'i1', productId: 'p1', qty: 3, unitPrice: 60.5, color: 'oak', width: 90, height: 210 }]);
    expect(o.payments).toEqual([{ id: 'pay1', amount: 100, date: '2026-11-25', method: 'knet' }]);
    expect(orderFromDto({ ...listRow(), items: null, payments: null }).items).toEqual([]);
  });

  it('the detail carries lines and payments with their ids, the quote link, and takes the version from the ETag', () => {
    const o = orderFromDto(detail(), '8');
    expect(o.version).toBe('8');
    expect(o.items).toEqual([{ id: 'i1', productId: 'p1', qty: 3, unitPrice: 60.5, color: 'oak', width: 90, height: 210 }]);
    expect(o.payments).toEqual([{ id: 'pay1', amount: 100, date: '2026-11-25', method: 'knet' }]);
    expect(o.quote).toEqual({ id: 'q1', no: 'Q-0001' });
    expect(o).toMatchObject({ notes: 'ملاحظة', customerPhone: '+965 9977 1020' });
  });

  it('removes a payment by id, not by position', () => {
    const o = orderFromDto(detail({ payments: [
      { id: 'a', amount: 10, paidOn: '2026-11-25', method: 'cash' }, { id: 'b', amount: 20, paidOn: '2026-11-26', method: 'cash' },
    ] }));
    expect(removePaymentOf(o, o.payments[1]).payments.map((p) => p.id)).toEqual(['a']);
  });

  it('counts: camelCase API keys -> SPA status keys, stages copied', () => {
    expect(orderCountsFromDto({ all: 28, pending: 3, inProgress: 11, completed: 12, cancelled: 0, overdue: 2, stages: [3, 5, 2, 1, 1, 0] }))
      .toEqual({ all: 28, pending: 3, in_progress: 11, completed: 12, cancelled: 0, overdue: 2, stages: [3, 5, 2, 1, 1, 0] });
  });

  it('request body: new lines have no id, kept lines send theirs, blanks become null, the site is trimmed', () => {
    const body = orderToBody({
      customerId: 'c1', site: '  فيلا  ', dueDate: '2027-01-15', notes: '  ',
      items: [{ id: 'i1', productId: 'p1', qty: 3, unitPrice: 60.5, color: 'oak', width: 90, height: 210 }, { productId: 'p2', qty: 1, unitPrice: 10 }, { productId: '', qty: 1, unitPrice: 1 }],
    }) as { site: string; notes: unknown; items: Record<string, unknown>[] };
    expect(body.site).toBe('فيلا');
    expect(body.notes).toBeNull();
    expect(body.items).toEqual([
      { id: 'i1', productId: 'p1', qty: 3, unitPrice: 60.5, color: 'oak', width: 90, height: 210 },
      { productId: 'p2', qty: 1, unitPrice: 10, color: null, width: null, height: null },
    ]);
  });

  it('part 13: the invoice number/date and each payment receipt number come through; absent/null stay out', () => {
    const o = orderFromDto(detail({ invoiceNo: 'INV-2026-00012', invoicedAt: '2026-12-08T08:30:00Z', payments: [
      { id: 'p1', amount: 100, paidOn: '2026-11-25', method: 'knet', receiptNo: 'RCT-2026-00031' },
      { id: 'p2', amount: 5, paidOn: '2026-11-26', method: 'cash', receiptNo: null },
    ] }));
    expect(o.invoiceNo).toBe('INV-2026-00012');
    expect(o.invoicedAt).toBe('2026-12-08T08:30:00Z');
    expect(o.payments[0].receiptNo).toBe('RCT-2026-00031');
    expect('receiptNo' in o.payments[1]).toBe(false);
    const plain = orderFromDto(detail({ invoiceNo: null, invoicedAt: null }));
    expect('invoiceNo' in plain).toBe(false);
    expect('invoicedAt' in plain).toBe(false);
    expect('invoiceNo' in orderFromDto(listRow())).toBe(false);
  });

  it('payment body: paidOn, method default and a trimmed note', () => {
    expect(paymentBody({ amount: 120, date: '2026-12-07', method: 'knet', note: ' دفعة ' })).toEqual({ amount: 120, paidOn: '2026-12-07', method: 'knet', note: 'دفعة' });
    expect(paymentBody({ amount: 5, date: '2026-12-07' })).toEqual({ amount: 5, paidOn: '2026-12-07', method: 'cash', note: null });
  });
});

describe('orders mapper: contract projects (part 20)', () => {
  it('sends the project and the phase only when the order has a project', () => {
    const base = { customerId: 'c', site: 's', dueDate: '2026-12-31', items: [{ productId: 'p', qty: 1, unitPrice: 5 }] };
    expect(orderToBody(base)).not.toHaveProperty('projectId');
    expect(orderToBody({ ...base, projectId: 'pr', phase: ' الطابق 3 ' })).toMatchObject({ projectId: 'pr', phase: 'الطابق 3' });
    expect(orderToBody({ ...base, phase: 'orphan' })).not.toHaveProperty('phase');
  });
});
