import { ACCESSORIES, accessoriesFor, lineTotal, resolveAccessories, roundHalf, scaledUnitPrice, sizeFactor, validateSize } from './pricing';
import { nextQuoteId, quoteTotal, QuoteLine } from './quote';

describe('pricing', () => {
  it('rounds to 0.5', () => {
    expect(roundHalf(10.2)).toBe(10);
    expect(roundHalf(10.3)).toBe(10.5);
    expect(roundHalf(10.8)).toBe(11);
  });
  it('keeps base price for default or smaller size', () => {
    expect(scaledUnitPrice(64, 90, 210, 90, 210)).toBe(64);
    expect(scaledUnitPrice(64, 70, 190, 90, 210)).toBe(64);
    expect(sizeFactor(60, 180, 90, 210)).toBe(1);
  });
  it('scales with area^0.8', () => {
    const f = Math.pow((120 * 240) / (90 * 210), 0.8);
    expect(sizeFactor(120, 240, 90, 210)).toBeCloseTo(f, 10);
    expect(scaledUnitPrice(100, 120, 240, 90, 210)).toBe(roundHalf(100 * f));
    expect(scaledUnitPrice(100, 120, 240, 90, 210)).toBeGreaterThan(100);
  });
  it('validates size limits', () => {
    expect(validateSize(90, 210)).toEqual([]);
    expect(validateSize(50, 210)).toEqual(['minW']);
    expect(validateSize(130, 270)).toEqual(['maxW', 'maxH']);
    expect(validateSize(90, 100)).toEqual(['minH']);
    expect(validateSize(NaN, 210)).toEqual(['invalid']);
  });
  it('glass panel only for glass family', () => {
    expect(accessoriesFor('plain').some((a) => a.id === 'glass')).toBe(false);
    expect(accessoriesFor('glass').some((a) => a.id === 'glass')).toBe(true);
    expect(resolveAccessories(['handle', 'glass'], 'plain')).toEqual([{ id: 'handle', price: ACCESSORIES[0].price }]);
  });
  it('line total includes accessories and quantity', () => {
    expect(lineTotal(64, [{ id: 'a', price: 6 }, { id: 'b', price: 4 }], 3)).toBe(222);
    expect(lineTotal(10, [], 0)).toBe(10);
  });
});

describe('quote ids', () => {
  const line = (t: number) => ({ lineTotal: t }) as QuoteLine;
  it('generates sequential ids', () => {
    expect(nextQuoteId([])).toBe('Q-0001');
    expect(nextQuoteId([{ id: 'Q-0007' }, { id: 'Q-0003' }, { id: 'x' }])).toBe('Q-0008');
  });
  it('sums lines', () => { expect(quoteTotal([line(10), line(5.5)])).toBe(15.5); });
});
