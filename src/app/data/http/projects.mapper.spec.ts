import { describe, expect, it } from 'vitest';
import { priceHintFromDto, projectFromDto, projectToBody, statementFromDto, termsFromDto } from './projects.mapper';

describe('projects mapper', () => {
  it('maps a detail: kebab status, dates, retention and the phases', () => {
    const p = projectFromDto({
      id: 'p', no: 'PRJ-2026-001', name: 'برج', customerId: 'c', customerName: 'ع', site: 'س', status: 'handed-over', ordersCount: 2, total: 1800, invoiced: 1500, paid: 0, due: 1800,
      retentionHeld: 150, expectedHandover: null, version: 4, notes: 'ن', handedOverOn: '2026-12-01',
      retention: { percent: 10, months: 12, held: 150, dueOn: '2027-12-01', releasedOn: null, releasedAmount: null },
      orders: [{ id: 'o', no: 'ORD-1', phase: 'الطابق 1', stage: 1, status: 'in-progress', total: 1000, paid: 0, due: 1000, invoiceNo: 'INV-1' }],
    }, '"9"'.replace(/"/g, ''));
    expect(p.status).toBe('handed_over');
    expect(p.version).toBe('9');
    expect(p.retention).toEqual({ percent: 10, months: 12, held: 150, dueOn: '2027-12-01' });
    expect(p.orders?.[0]).toEqual({ id: 'o', no: 'ORD-1', phase: 'الطابق 1', stage: 1, status: 'in_progress', total: 1000, paid: 0, due: 1000, invoiceNo: 'INV-1' });
    expect(p.expectedHandover).toBeUndefined();
  });
  it('leaves an empty retention out of the body', () => {
    expect(projectToBody({ customerId: 'c', name: ' برج ', site: 'س ', notes: ' ' })).toEqual({
      customerId: 'c', name: 'برج', site: 'س', retentionPercent: null, retentionMonths: null, expectedHandover: null, notes: null,
    });
  });
  it('turns a general discount into its percent', () => {
    const line = { productId: 'p', basePrice: 57.6, priceSource: 'discount' as const, unitPrice: 58, accessoriesPerDoor: 0, lineTotal: 116 };
    expect(priceHintFromDto(line, 64)).toEqual({ source: 'discount', basePrice: 57.6, unitPrice: 58, discountPercent: 10 });
    expect(priceHintFromDto({ ...line, priceSource: 'fixed' }, 64).discountPercent).toBeUndefined();
  });
  it('maps the terms and a statement', () => {
    expect(termsFromDto({ discountPercent: 8, defaultRetentionPercent: 10, paymentTermsDays: 30, notes: null, version: 2 })).toEqual({ discountPercent: 8, defaultRetentionPercent: 10, paymentTermsDays: 30, version: '2' });
    const s = statementFromDto({
      customer: { id: 'c', name: 'ع', type: 'contractor', phone: null, paymentTermsDays: 30 }, project: null, from: '2026-01-01', to: '2026-12-31', opening: 70,
      rows: [{ date: '2026-12-01', kind: 'retention-release', ref: 'PRJ-1', projectNo: 'PRJ-1', debit: 0, credit: 0, balance: 70 }],
      uninvoiced: [{ orderNo: 'ORD-2', orderDate: '2026-12-02', total: 400, paid: 100 }],
      summary: { invoiced: 0, paid: 0, retentionHeld: 0, dueNow: 70, closing: 70 },
    });
    expect(s.rows[0].kind).toBe('retention_release');
    expect(s.uninvoiced[0]).toEqual({ orderNo: 'ORD-2', orderDate: '2026-12-02', total: 400, paid: 100 });
    expect(s.customer.phone).toBeUndefined();
  });
});
