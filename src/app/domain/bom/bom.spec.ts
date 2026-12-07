import { describe, expect, it } from 'vitest';
import { Bom, bomIdFor, bomMaterialCost, bomRequirements, emptyBom, lineQty, processTotal, productsWithoutBom } from './bom';
import { StockItem } from '../stock/stock';

const item = (id: string, qty: number, cost: number): StockItem => ({ id, name: id, category: 'profile', unit: 'u', qty, min: 0, cost, active: true });
const items = [item('k1', 100, 2), item('k2', 5, 10)];
const bom = (productId: string, lines: Bom['lines']): Bom => ({ ...emptyBom(productId), lines });

describe('bom', () => {
  it('builds ids and empty boms', () => {
    expect(bomIdFor('p1')).toBe('bom-p1');
    expect(emptyBom('p1').lines).toEqual([]);
  });
  it('adds waste to quantity and cost', () => {
    const l = { itemId: 'k1', qtyPerDoor: 10, wastePct: 10 };
    expect(lineQty(l)).toBeCloseTo(11);
    expect(bomMaterialCost(bom('p1', [l, { itemId: 'k2', qtyPerDoor: 1, wastePct: 0 }]), items)).toBeCloseTo(32);
    expect(bomMaterialCost(bom('p1', [{ itemId: 'zz', qtyPerDoor: 1, wastePct: 0 }]), items)).toBe(0);
  });
  it('sums process minutes', () => {
    expect(processTotal({ ...emptyBom('p1'), processMinutes: { cutting: 10, assembly: 20, finishing: 5, packing: 5 } })).toBe(40);
  });
  it('computes requirements, shortages and sorts shortages first', () => {
    const boms = [bom('p1', [{ itemId: 'k1', qtyPerDoor: 10, wastePct: 0 }, { itemId: 'k2', qtyPerDoor: 1, wastePct: 0 }]), bom('p2', [{ itemId: 'k1', qtyPerDoor: 5, wastePct: 0 }])];
    const r = bomRequirements(boms, items, [{ productId: 'p1', qty: 4 }, { productId: 'p2', qty: 2 }, { productId: 'p3', qty: 9 }]);
    const k1 = r.find((x) => x.itemId === 'k1')!, k2 = r.find((x) => x.itemId === 'k2')!;
    expect(k1.required).toBe(50);
    expect(k1.shortage).toBe(0);
    expect(k2.required).toBe(4);
    expect(k2.shortage).toBe(0);
    const big = bomRequirements(boms, items, [{ productId: 'p1', qty: 20 }]);
    expect(big[0].itemId).toBe('k1');
    expect(big[0].shortage).toBe(100);
    const bk2 = big.find((x) => x.itemId === 'k2')!;
    expect(bk2.shortage).toBe(15);
    expect(bk2.cost).toBe(200);
  });
  it('colour lines: the average door costs the same as one uncoloured line; a known colour takes only its lines', () => {
    const split = bom('p1', [
      { itemId: 'k1', qtyPerDoor: 1, wastePct: 0 },
      { itemId: 'k2', qtyPerDoor: 2, wastePct: 0, color: 'oak' },
      { itemId: 'k2', qtyPerDoor: 2, wastePct: 0, color: 'walnut' },
    ]);
    const plain = bom('p1', [{ itemId: 'k1', qtyPerDoor: 1, wastePct: 0 }, { itemId: 'k2', qtyPerDoor: 2, wastePct: 0 }]);
    expect(bomMaterialCost(split, items, 2)).toBeCloseTo(bomMaterialCost(plain, items));
    // a third colour without film: the film share drops to 2/3
    expect(bomMaterialCost(split, items, 3)).toBeCloseTo(2 + (2 * 10 * 2) / 3);
    const oak = bomRequirements([split], items, [{ productId: 'p1', qty: 3, color: 'oak' }]);
    expect(oak.find((x) => x.itemId === 'k2')!.required).toBe(6);
    const white = bomRequirements([split], items, [{ productId: 'p1', qty: 3, color: 'white' }]);
    expect(white.find((x) => x.itemId === 'k2')).toBeUndefined();
    const avg = bomRequirements([split], items, [{ productId: 'p1', qty: 3 }], () => 2);
    expect(avg.find((x) => x.itemId === 'k2')!.required).toBe(6);
  });
  it('lists products lacking a bom', () => {
    expect(productsWithoutBom([bom('p1', [{ itemId: 'k1', qtyPerDoor: 1, wastePct: 0 }])], [{ productId: 'p1', qty: 1 }, { productId: 'p2', qty: 1 }, { productId: 'p2', qty: 3 }])).toEqual(['p2']);
  });
});
