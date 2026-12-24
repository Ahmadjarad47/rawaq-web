import { describe, expect, it } from 'vitest';
import { defaultSnapshot } from '../planning/eta-engine';
import { DEFAULT_PLANNING } from '../planning/planning-settings';
import { addWorkDays } from '../shared/dates';
import { PublicTracking, lookupProblems, normalizeOrderNo, normalizeQuoteNo, trackingEta } from './tracking';

const TODAY = '2026-12-13';
const page = (over: Partial<PublicTracking> = {}): PublicTracking => ({
  orderNo: 'ORD-2026-00042', firstName: 'أحمد', state: 'active', stage: 0, stageKey: 'measure', orderedOn: TODAY, promisedOn: TODAY,
  timeline: [], nextVisit: null, doorCount: 2,
  lines: [{ productId: 'p1', slug: null, nameAr: 'باب', nameEn: 'Door', type: 'PVC', family: 'plain', color: 'white', width: 90, height: 210, qty: 2 }],
  payment: null, doors: [], reviewToken: null, company: { nameAr: 'رواق', nameEn: 'Rawaq' }, contact: { phone: '', whatsapp: '' }, updatedAt: '',
  ...over,
});

describe('order tracking rules', () => {
  it('cleans the order number like the server', () => {
    expect(normalizeOrderNo(' ord-2026-00042 ')).toBe('ORD-2026-00042');
    expect(normalizeOrderNo('2026-00042')).toBe('ORD-2026-00042');
    expect(normalizeOrderNo('ORD-26-1')).toBeNull();
    expect(lookupProblems('x', '123', '')).toEqual(['orderNo', 'phone', 'email']);
    expect(lookupProblems('ORD-2026-00042', '+965 9912 3456', 'a@b')).toEqual(['email']);
    expect(lookupProblems('ORD-2026-00042', '+965 9912 3456', ' ahmad@example.com ')).toEqual([]);
  });

  it('takes a quote number too (the reference the success screen shows)', () => {
    expect(normalizeQuoteNo(' q-0002 ')).toBe('Q-0002');
    expect(normalizeQuoteNo('Q 0002')).toBe('Q-0002');
    expect(normalizeQuoteNo('Q0002')).toBe('Q-0002');
    expect(normalizeQuoteNo('Q-02')).toBeNull();
    expect(normalizeQuoteNo('ORD-2026-00042')).toBeNull();
    expect(lookupProblems('Q-0002', '+4915207610021', 'ahmad@example.com')).toEqual([]);
  });

  it('gives no estimate once delivered or cancelled, and the booked delivery day when there is one', () => {
    const snap = defaultSnapshot(TODAY);
    expect(trackingEta(page({ stage: 4 }), snap).kind).toBe('none');
    expect(trackingEta(page({ state: 'cancelled' }), snap).kind).toBe('none');
    const visit = { kind: 'delivery' as const, date: '2026-12-20', window: 'am' as const, status: 'planned' as const, teamName: 'أ', teamNameEn: null };
    expect(trackingEta(page({ stage: 3, nextVisit: visit }), snap)).toEqual({ kind: 'confirmed', date: '2026-12-20' });
  });

  it('a ready order is expected after the delivery days, never before the promised day', () => {
    const snap = defaultSnapshot(TODAY, { planning: DEFAULT_PLANNING });
    expect(trackingEta(page({ stage: 3 }), snap)).toEqual({ kind: 'estimate', date: addWorkDays(TODAY, DEFAULT_PLANNING.deliveryDays) });
    expect(trackingEta(page({ stage: 3, promisedOn: '2027-01-30' }), snap).date).toBe('2027-01-30');
  });

  it('drops the steps already behind: an order in quality is expected sooner than one not started', () => {
    const snap = defaultSnapshot(TODAY, { openOrdersLoad: 200 });
    const fresh = trackingEta(page({ stage: 0 }), snap).date!;
    const inProduction = trackingEta(page({ stage: 1 }), snap).date!;
    const inQuality = trackingEta(page({ stage: 2 }), snap).date!;
    expect(fresh > inProduction).toBe(true);
    expect(inProduction >= inQuality).toBe(true);
  });
});
