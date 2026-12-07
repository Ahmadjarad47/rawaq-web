import { describe, expect, it } from 'vitest';
import { activityFromDto, contactFromDto, contactToBody, customerFromDto, customerToBody } from './crm.mapper';

describe('crm mapper', () => {
  it('maps a customer list row: date from the instant, nulls dropped, order totals kept', () => {
    const c = customerFromDto({
      id: 'u1', name: 'شركة', type: 'contractor', phone: '+965 9912 3456', email: null, city: 'الجهراء', status: 'active', createdAt: '2026-12-01T08:00:00+00:00',
      orders: 3, total: 120.5, paid: 100, outstanding: 20.5, version: 7,
    });
    expect(c).toEqual({
      id: 'u1', name: 'شركة', type: 'contractor', phone: '+965 9912 3456', email: undefined, city: 'الجهراء', status: 'active', notes: undefined, createdAt: '2026-12-01',
      stats: { orders: 3, total: 120.5, paid: 100, outstanding: 20.5 },
    });
    expect('version' in c).toBe(false);
  });

  it('a detail response (no totals) maps without stats', () => {
    expect(customerFromDto({ id: 'u1', name: 'A', type: 'individual', phone: '99123456', status: 'inactive', notes: 'ملاحظة', createdAt: '2026-01-02T00:00:00Z', version: 1 }).stats).toBeUndefined();
  });

  it('customer body: trimmed, blank optionals sent as null (an edit can clear them), no id/version/stats', () => {
    const body = customerToBody({
      id: 'u1', name: ' علي ', type: 'showroom', phone: ' 99123456 ', email: '', city: undefined, status: 'inactive', notes: '  ', createdAt: '2026-01-01',
      stats: { orders: 1, total: 1, paid: 1, outstanding: 0 },
    });
    expect(body).toEqual({ name: 'علي', type: 'showroom', phone: '99123456', email: null, city: null, status: 'inactive', notes: null });
  });

  it('contacts round trip', () => {
    const c = contactFromDto({ id: 't1', name: 'فني', phone: '+965 5000 0000', role: 'فني تركيب', company: null, notes: null, createdAt: '2026-11-30T21:00:00Z', version: 2 });
    expect(c).toMatchObject({ id: 't1', role: 'فني تركيب', company: undefined, createdAt: '2026-11-30' });
    expect(contactToBody({ ...c, company: ' شركة ', role: '' })).toEqual({ name: 'فني', phone: '+965 5000 0000', role: null, company: 'شركة', notes: null });
  });

  it('activities: ISO instant -> epoch ms, kebab kind -> SPA kind (payment -> pay), optional refs kept', () => {
    const a = activityFromDto({ id: 'a1', at: '2026-12-07T10:00:00Z', kind: 'payment', text: 'دفعة', textEn: 'Payment', ref: 'ORD-2026-00028', topic: 'orders', entityId: 'e1' });
    expect(a).toEqual({ id: 'a1', at: Date.parse('2026-12-07T10:00:00Z'), kind: 'pay', text: 'دفعة', textEn: 'Payment', ref: 'ORD-2026-00028', topic: 'orders', entityId: 'e1' });
    expect(activityFromDto({ id: 'a2', at: '2026-12-07T10:00:00Z', kind: 'stage', text: 'x', textEn: null }).kind).toBe('stage');
    expect('textEn' in activityFromDto({ id: 'a2', at: '2026-12-07T10:00:00Z', kind: 'stage', text: 'x', textEn: null })).toBe(false);
  });
});
