import { describe, expect, it } from 'vitest';
import { NewQuoteInput, publicQuoteBody, quoteFromDto, quoteFromPublicDto } from './quotes.mapper';

const line = { productId: 'p1', productName: 'باب', productNameEn: 'Door', type: 'WPVC', family: 'modern', color: 'oak', width: 100, height: 230, qty: 2, unitPrice: 75, accessories: [{ id: 'handle', price: 6, name: 'مقبض', nameEn: 'Handle' }], lineTotal: 162 };
const input: NewQuoteInput = {
  customerName: ' منى ', phone: ' +965 9977 1020 ', email: '', city: 'مشرف', notes: undefined, source: 'configurator', eta: '2026-12-20', total: 1,
  lines: [{ productId: 'p1', color: 'oak', width: 100, height: 230, qty: 2, accessories: [{ id: 'handle' }, { id: 'lock' }] }],
};

describe('quotes mapper', () => {
  it('list row: number, door count, version, order id; no lines', () => {
    const q = quoteFromDto({ id: 'q1', no: 'Q-0002', customerName: 'منى', phone: '1', city: null, source: 'configurator', doorCount: 8, total: 856, eta: '2026-12-10', status: 'contacted', createdAt: '2026-12-04T09:00:00Z', orderId: null, version: 4 });
    expect(q).toMatchObject({ id: 'q1', no: 'Q-0002', doorCount: 8, total: 856, status: 'contacted', createdAt: '2026-12-04', eta: '2026-12-10', version: '4', lines: [] });
    expect(q.orderId).toBeUndefined();
  });

  it('detail: lines (accessories reduced to id + price), email/notes, linked order', () => {
    const q = quoteFromDto({
      id: 'q1', no: 'Q-0002', customerName: 'منى', phone: '1', email: 'm@x.co', notes: 'ن', city: 'مشرف', source: 'configurator', total: 162, eta: null, status: 'converted',
      createdAt: '2026-12-04T09:00:00Z', orderId: 'o1', order: { id: 'o1', no: 'ORD-2026-00029' }, version: 5, lines: [line],
    });
    expect(q.lines[0].accessories).toEqual([{ id: 'handle', price: 6 }]);
    expect(q).toMatchObject({ email: 'm@x.co', notes: 'ن', orderId: 'o1', orderNo: 'ORD-2026-00029', doorCount: 2 });
    expect(q.eta).toBeUndefined();
  });

  it('public body sends ids and sizes only (no prices), null for blanks, empty honeypot, clientTotal informational', () => {
    const b = publicQuoteBody(input) as Record<string, unknown>;
    expect(b).toEqual({
      customerName: 'منى', phone: '+965 9977 1020', email: null, city: 'مشرف', notes: null, source: 'configurator', eta: '2026-12-20',
      lines: [{ productId: 'p1', color: 'oak', width: 100, height: 230, qty: 2, accessoryIds: ['handle', 'lock'] }], clientTotal: 1, website: '',
    });
    expect(JSON.stringify(b)).not.toContain('price');
  });

  it('public body: a custom accessory resolver wins (the retry after a master data reload)', () => {
    const b = publicQuoteBody(input, () => ['handle']) as { lines: { accessoryIds: string[] }[] };
    expect(b.lines[0].accessoryIds).toEqual(['handle']);
  });

  it('public response -> the quote the confirmation shows (server number, total, priced lines)', () => {
    const q = quoteFromPublicDto({ id: 'q9', no: 'Q-0003', status: 'new', source: 'configurator', total: 162, eta: '2026-12-20', createdAt: '2026-12-07T10:00:00Z', lines: [line] }, input);
    expect(q).toMatchObject({ id: 'q9', no: 'Q-0003', total: 162, eta: '2026-12-20', status: 'new', customerName: 'منى', city: 'مشرف', doorCount: 2 });
    expect(q.lines[0].lineTotal).toBe(162);
    expect(q.email).toBeUndefined();
  });
});
