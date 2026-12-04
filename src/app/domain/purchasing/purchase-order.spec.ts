import { describe, expect, it } from 'vitest';
import { PurchaseOrder, mergeShortages, nextPoId, onOrderQty, poTotal, reorderQty, suggestPurchaseOrders, suppliersOf } from './purchase-order';
import { StockItem } from '../stock/stock';

const item = (id: string, qty: number, min: number, cost: number, supplier?: string): StockItem => ({ id, name: id, category: 'profile', unit: 'u', qty, min, cost, active: true, supplier });
const po = (id: string, status: PurchaseOrder['status'], lines: PurchaseOrder['lines']): PurchaseOrder => ({ id, supplier: 'S', date: '2026-05-01', expectedDate: '2026-05-08', lines, status });

describe('purchasing', () => {
  it('totals lines', () => {
    expect(poTotal(po('PO-0001', 'draft', [{ itemId: 'a', qty: 3, unitCost: 2.5 }, { itemId: 'b', qty: 1, unitCost: 10 }]))).toBe(17.5);
  });
  it('generates sequential ids', () => {
    expect(nextPoId([])).toBe('PO-0001');
    expect(nextPoId([{ id: 'PO-0009' }, { id: 'PO-0003' }])).toBe('PO-0010');
    expect(nextPoId([{ id: 'PO-0009' }], 2)).toBe('PO-0012');
  });
  it('derives unique sorted suppliers', () => {
    expect(suppliersOf([item('a', 1, 1, 1, 'B'), item('b', 1, 1, 1, 'A'), item('c', 1, 1, 1, 'B'), item('d', 1, 1, 1)])).toEqual(['A', 'B']);
  });
  it('computes reorder qty (min*2 - qty, never negative)', () => {
    expect(reorderQty({ qty: 20, min: 50 })).toBe(80);
    expect(reorderQty({ qty: 500, min: 50 })).toBe(0);
  });
  it('counts qty on open POs only', () => {
    const m = onOrderQty([po('PO-0001', 'draft', [{ itemId: 'a', qty: 5, unitCost: 1 }]), po('PO-0002', 'sent', [{ itemId: 'a', qty: 2, unitCost: 1 }]), po('PO-0003', 'received', [{ itemId: 'a', qty: 99, unitCost: 1 }])]);
    expect(m.get('a')).toBe(7);
  });
  it('merges shortages by max', () => {
    expect(mergeShortages([{ itemId: 'a', qty: 3 }], [{ itemId: 'a', qty: 8 }, { itemId: 'b', qty: 1 }])).toEqual([{ itemId: 'a', qty: 8 }, { itemId: 'b', qty: 1 }]);
  });
  it('suggests draft POs grouped by supplier, net of open orders', () => {
    const items = [item('a', 0, 10, 2, 'X'), item('b', 0, 10, 3, 'Y'), item('c', 0, 10, 1, 'X'), item('d', 0, 10, 1)];
    const existing = [po('PO-0004', 'sent', [{ itemId: 'c', qty: 20, unitCost: 1 }])];
    const r = suggestPurchaseOrders(items.map((k) => ({ itemId: k.id, qty: reorderQty(k) })), items, existing, '2026-06-01');
    expect(r.map((p) => p.supplier)).toEqual(['', 'X', 'Y']);
    expect(r.map((p) => p.id)).toEqual(['PO-0005', 'PO-0006', 'PO-0007']);
    const x = r.find((p) => p.supplier === 'X')!;
    expect(x.lines).toEqual([{ itemId: 'a', qty: 20, unitCost: 2 }]);
    expect(x.status).toBe('draft');
    expect(x.expectedDate).toBe('2026-06-08');
  });
});
