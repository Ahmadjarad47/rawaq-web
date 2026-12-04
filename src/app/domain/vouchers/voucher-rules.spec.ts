import { describe, expect, it } from 'vitest';
import { nextVoucherNo, normalizeLines, voucherShortages } from './voucher-rules';

describe('voucher rules', () => {
  it('numbers vouchers incrementally', () => {
    expect(nextVoucherNo([])).toBe('ISS-0001');
    expect(nextVoucherNo([{ no: 'ISS-0007' }, { no: 'ISS-0009' }, { no: 'ISS-0008' }])).toBe('ISS-0010');
    expect(nextVoucherNo([{ no: 'weird' }])).toBe('ISS-0001');
  });
  it('merges duplicate lines and drops empty ones', () => {
    expect(normalizeLines([{ itemId: 'a', qty: 2 }, { itemId: 'a', qty: 3 }, { itemId: '', qty: 4 }, { itemId: 'b', qty: 0 }])).toEqual([{ itemId: 'a', qty: 5 }]);
  });
  it('reports shortages incl. combined duplicates and unknown items', () => {
    const items = [{ id: 'a', qty: 10 }, { id: 'b', qty: 2 }];
    expect(voucherShortages([{ itemId: 'a', qty: 6 }, { itemId: 'a', qty: 6 }, { itemId: 'b', qty: 2 }, { itemId: 'z', qty: 1 }], items)).toEqual([
      { itemId: 'a', need: 12, have: 10, short: 2 },
      { itemId: 'z', need: 1, have: 0, short: 1 },
    ]);
    expect(voucherShortages([{ itemId: 'b', qty: 2 }], items)).toEqual([]);
  });
});
