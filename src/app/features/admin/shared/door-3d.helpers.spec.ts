import { Order } from '../../../domain/orders/order';
import { DEFAULT_DOOR_COLORS, DOOR_COLORS, Product } from '../../../domain/catalog/product';
import { DOOR_LIMITS } from '../../../shared/three/door-spec';
import { colorChoices, draftClamped, draftSpec, mainItem, nextDelivery, nextDeliveryOrders, orderItemSpec, productSpec } from './door-3d.helpers';

const P = (id: string, o: Partial<Product> = {}): Product => ({
  id, type: 'PVC', family: 'modern', name: id, nameEn: id, width: 90, height: 210, price: 100, colors: ['oak', 'white'], active: true, ...o,
});
const prods: Record<string, Product> = { a: P('a'), big: P('big', { width: 120, height: 240, colors: ['black'] }), w: P('w', { type: 'WPVC', family: 'luxury' }) };
const of = (id: string): Product | undefined => prods[id];
const O = (id: string, o: Partial<Order> = {}): Order => ({
  id, customerId: 'c', site: 's', items: [{ productId: 'a', qty: 1, unitPrice: 10 }], payments: [], status: 'pending', stage: 0, createdAt: '2026-01-01', dueDate: '2026-12-10', ...o,
});

describe('door-3d helpers', () => {
  // DOOR_COLORS is a module-wide registry other specs republish: start every case from the built-in colours
  beforeEach(() => { DOOR_COLORS.splice(0, DOOR_COLORS.length, ...DEFAULT_DOOR_COLORS); });
  it('colorChoices keeps order, drops unknown and duplicate ids', () => {
    expect(colorChoices(['oak', 'nope', 'white', 'oak']).map((c) => c.id)).toEqual(['oak', 'white']);
    expect(colorChoices(['black'])[0].hex).toMatch(/^#/);
  });

  it('orderItemSpec uses the line colour/size over the product defaults', () => {
    const s = orderItemSpec({ productId: 'a', qty: 1, unitPrice: 1, color: 'white', width: 100, height: 220 }, prods['a']);
    expect([s.colorId, s.widthCm, s.heightCm, s.family]).toEqual(['white', 100, 220, 'modern']);
    const d = orderItemSpec({ productId: 'a', qty: 1, unitPrice: 1 }, prods['a']);
    expect([d.colorId, d.widthCm, d.heightCm]).toEqual(['oak', 90, 210]);
  });

  it('productSpec = first colour + default size', () => {
    const s = productSpec(prods['w']);
    expect([s.colorId, s.type, s.family]).toEqual(['oak', 'WPVC', 'luxury']);
  });

  it('mainItem picks the biggest door, first on ties, skipping unknown products', () => {
    const o = O('x', { items: [
      { productId: 'ghost', qty: 1, unitPrice: 1 },
      { productId: 'a', qty: 5, unitPrice: 1 },
      { productId: 'big', qty: 1, unitPrice: 1 },
      { productId: 'a', qty: 1, unitPrice: 1, width: 120, height: 240 },
    ] });
    expect(mainItem(o, of)?.index).toBe(2);
    expect(mainItem(O('y', { items: [{ productId: 'a', qty: 1, unitPrice: 1 }, { productId: 'a', qty: 2, unitPrice: 1 }] }), of)?.index).toBe(0);
    expect(mainItem(O('z', { items: [{ productId: 'ghost', qty: 1, unitPrice: 1 }] }), of)).toBeNull();
  });

  it('nextDeliveryOrders: upcoming first (nearest), then overdue (most recent), ignoring cancelled/delivered', () => {
    const now = '2026-12-03';
    const list = nextDeliveryOrders([
      O('late-old', { dueDate: '2026-11-01' }), O('far', { dueDate: '2026-12-30' }), O('soon', { dueDate: '2026-12-05' }),
      O('late-new', { dueDate: '2026-12-01' }), O('cancelled', { status: 'cancelled', dueDate: '2026-12-04' }),
      O('delivered', { stage: 4, status: 'in_progress', dueDate: '2026-12-04' }), O('done', { status: 'completed', stage: 5, dueDate: '2026-12-04' }),
    ], now);
    expect(list.map((o) => o.id)).toEqual(['soon', 'far', 'late-new', 'late-old']);
  });

  it('nextDelivery skips orders without a renderable door; null when nothing', () => {
    const orders = [O('1', { dueDate: '2026-12-04', items: [{ productId: 'ghost', qty: 1, unitPrice: 1 }] }), O('2', { dueDate: '2026-12-09' })];
    expect(nextDelivery(orders, '2026-12-03', of)?.order.id).toBe('2');
    expect(nextDelivery([], '2026-12-03', of)).toBeNull();
  });

  it('draftSpec clamps the size, keeps the chosen colour only among selected ones', () => {
    const s = draftSpec({ type: 'PVC', family: 'plain', width: 5, height: 9999, colors: ['walnut', 'oak'], colorId: 'oak' });
    expect([s.widthCm, s.heightCm, s.colorId]).toEqual([DOOR_LIMITS.minW, DOOR_LIMITS.maxH, 'oak']);
    expect(draftSpec({ type: 'PVC', family: 'plain', width: 90, height: 210, colors: ['walnut'], colorId: 'oak' }).colorId).toBe('walnut');
    expect(draftSpec({ type: 'PVC', family: 'plain', width: NaN, height: 210, colors: [] }).colorId).toBe('white');
  });

  it('draftClamped flags sizes outside the 3D limits', () => {
    expect(draftClamped({ width: 90, height: 210 })).toBe(false);
    expect(draftClamped({ width: 40, height: 210 })).toBe(true);
    expect(draftClamped({ width: 90, height: 300 })).toBe(true);
  });
});
