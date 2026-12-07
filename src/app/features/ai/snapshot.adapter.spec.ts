import { buildSnapshot } from './snapshot.adapter';
import { Order } from '../../domain/orders/order';
import { StockItem } from '../../domain/stock/stock';

const k = (id: string, qty: number, min = 10, active = true): StockItem => ({ id, name: id, category: 'board', unit: 'm', qty, min, cost: 1, active });
const o = (id: string, stage: number, qty: number, status: Order['status'] = 'in_progress'): Order => ({
  id, customerId: 'c', site: '', items: [{ productId: 'p', qty, unitPrice: 1 }], payments: [], status, stage, createdAt: '2026-12-01', dueDate: '2026-12-20',
});

describe('buildSnapshot', () => {
  it('maps stock items to material keys and ignores unknown/inactive items', () => {
    const s = buildSnapshot([k('k4', 0, 150), k('k5', 260), k('zz', 5), k('k9', 55, 150, false)], [], '2026-12-06');
    expect(s.stock).toEqual({ film_walnut: 0, film_oak: 260 });
    expect(s.minStock?.['film_walnut']).toBe(150);
    expect(s.today).toBe('2026-12-06');
  });
  it('API items (uuid ids) map through their own materialKey', () => {
    const s = buildSnapshot([{ ...k('6f1c-uuid', 40, 25), materialKey: 'film_oak' }, k('7a2d-uuid', 9)], [], '2026-12-06');
    expect(s.stock).toEqual({ film_oak: 40 });
    expect(s.minStock?.['film_oak']).toBe(25);
  });
  it('queue counts doors of active orders still at measure/production only', () => {
    const s = buildSnapshot([], [o('a', 0, 10, 'pending'), o('b', 1, 10), o('c', 3, 50), o('d', 0, 99, 'cancelled'), o('e', 5, 20, 'completed')]);
    expect(s.openOrdersLoad).toBe(15); // 10 + 5
  });
});

import { seedOrders, seedProducts, seedStock } from '../../data/mock/seed';
import { estimateDelivery, suggestAlternatives } from '../../domain/planning/eta-engine';

describe('demo scenario with seed data', () => {
  const snap = buildSnapshot(seedStock(), seedOrders());
  const p = seedProducts().find((x) => x.id === 'p4')!; // WPC plain: walnut / oak / white / beige
  const req = (color: string) => ({ type: p.type, family: p.family, color, qty: 4, modelId: p.id, widthCm: p.width, heightCm: p.height });
  it('walnut is delayed; oak is available and white is suggested as faster', () => {
    const w = estimateDelivery(req('walnut'), snap);
    expect(w.available).toBe(false);
    expect(w.shortages[0].material).toBe('film_walnut');
    expect(estimateDelivery(req('oak'), snap).available).toBe(true);
    const alts = suggestAlternatives(req('walnut'), snap, { colors: p.colors });
    const colors = alts.map((a) => a.color);
    expect(colors).toContain('white');
    expect(alts[0].daysSaved).toBeGreaterThan(0);
  });
});
