import { describe, expect, it } from 'vitest';
import { StockItem } from './stock';
import { needsReorder, stockValue, suggestedReorderQty } from './stock-rules';

const item = (o: Partial<StockItem>): StockItem => ({ id: 'k', name: 'x', category: 'board', unit: 'u', qty: 10, min: 5, cost: 2, active: true, ...o });

describe('stock rules', () => {
  it('suggests min*2 - qty, never negative', () => {
    expect(suggestedReorderQty({ qty: 95, min: 120 })).toBe(145);
    expect(suggestedReorderQty({ qty: 0, min: 150 })).toBe(300);
    expect(suggestedReorderQty({ qty: 500, min: 100 })).toBe(0);
  });
  it('flags active items at/below minimum', () => {
    expect(needsReorder(item({ qty: 5 }))).toBe(true);
    expect(needsReorder(item({ qty: 6 }))).toBe(false);
    expect(needsReorder(item({ qty: 0, active: false }))).toBe(false);
  });
  it('sums stock value', () => {
    expect(stockValue([item({ qty: 10, cost: 2 }), item({ qty: 3, cost: 1.5 })])).toBeCloseTo(24.5);
  });
});
