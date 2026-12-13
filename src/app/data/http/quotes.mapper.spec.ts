import { describe, expect, it } from 'vitest';
import { NewQuoteInput, publicQuoteBody, quoteFromDto, quoteFromPublicDto, winLossFromDto } from './quotes.mapper';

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

describe('quotes mapper: follow-up fields (part 22)', () => {
  it('a list row carries the validity, the follow-up, the last contact, the expired flag and the counters', () => {
    const q = quoteFromDto({
      id: 'q1', no: 'Q-0001', customerName: 'م', phone: '1', source: 'contact', doorCount: 0, total: 0, status: 'contacted', createdAt: '2026-12-01T00:00:00Z', version: 3,
      validUntil: '2026-12-15', followUpAt: '2026-12-10', lastContactAt: '2026-12-09T08:00:00Z', expired: false, lostReason: null, remindersSent: 1,
    });
    expect(q).toMatchObject({ validUntil: '2026-12-15', followUpAt: '2026-12-10', lastContactAt: '2026-12-09T08:00:00Z', expired: false, remindersSent: 1 });
    expect(q.lostReason).toBeUndefined();
  });
  it('a lost quote keeps its reason and note; the detail keeps the messages with a null sentAt', () => {
    const q = quoteFromDto({
      id: 'q1', no: 'Q-0001', customerName: 'م', phone: '1', source: 'contact', total: 0, status: 'lost', createdAt: '2026-12-01T00:00:00Z', version: 3, lines: [],
      validUntil: '2026-12-15', followUpAt: null, expired: false, lostReason: 'price', lostNote: 'غالي', remindersSent: 0,
      messages: [{ id: 'm1', status: 'queued', channel: 'manual', queuedAt: '2026-12-09T08:00:00Z', sentAt: null }],
    });
    expect(q).toMatchObject({ status: 'lost', lostReason: 'price', lostNote: 'غالي' });
    expect(q.followUpAt).toBeUndefined();
    expect(q.messages).toEqual([{ id: 'm1', status: 'queued', channel: 'manual', queuedAt: '2026-12-09T08:00:00Z', sentAt: null }]);
  });
  it('a server without the part 22 fields leaves them off (the offline demo and older rows)', () => {
    const q = quoteFromDto({ id: 'q1', no: 'Q-0001', customerName: 'م', phone: '1', source: 'contact', doorCount: 0, total: 0, status: 'new', createdAt: '2026-12-01T00:00:00Z', version: 3 });
    expect(q.validUntil).toBeUndefined();
    expect(q.expired).toBeUndefined();
    expect(q.messages).toBeUndefined();
  });
});

describe('winLossFromDto', () => {
  it('coerces the numbers, defaults the lists and recomputes a missing win rate', () => {
    expect(winLossFromDto({ from: 'a', to: 'b', totals: { converted: 1, lost: 4 }, bySource: [{ source: 'contact', created: 5, converted: 1, lost: 4 } as never] })).toEqual({
      from: 'a', to: 'b',
      totals: { created: 0, converted: 1, lost: 4, open: 0, expired: 0, winRatePct: 20, convertedValue: 0, lostValue: 0, avgDaysToConvert: 0 },
      byReason: [], bySource: [{ source: 'contact', created: 5, converted: 1, lost: 4, winRatePct: 20 }], byMonth: [],
    });
  });
});
