import { StockItem } from '../stock/stock';
import { Voucher, VoucherLine } from './voucher';

/** Next voucher number in `ISS-0010` style (4 digits, max existing + 1). */
export const nextVoucherNo = (existing: Pick<Voucher, 'no'>[]): string => {
  const max = Math.max(0, ...existing.map((v) => +(/^ISS-(\d+)$/.exec(v.no)?.[1] ?? 0)));
  return 'ISS-' + String(max + 1).padStart(4, '0');
};

/** Merges duplicate item lines and drops empty/invalid ones. */
export const normalizeLines = (lines: VoucherLine[]): VoucherLine[] => {
  const map = new Map<string, number>();
  for (const l of lines) if (l.itemId && l.qty > 0) map.set(l.itemId, (map.get(l.itemId) ?? 0) + l.qty);
  return [...map].map(([itemId, qty]) => ({ itemId, qty }));
};

export interface Shortage { itemId: string; need: number; have: number; short: number; }

/** Lines whose total requested quantity exceeds available stock (unknown items count as 0 available). */
export const voucherShortages = (lines: VoucherLine[], items: Pick<StockItem, 'id' | 'qty'>[]): Shortage[] =>
  normalizeLines(lines)
    .map((l) => {
      const have = items.find((k) => k.id === l.itemId)?.qty ?? 0;
      return { itemId: l.itemId, need: l.qty, have, short: Math.max(l.qty - have, 0) };
    })
    .filter((s) => s.short > 0);

/** total quantity: from the lines, or the server's total for a list row that has none yet */
export const voucherQty = (v: Voucher): number => (!v.lines.length && v.server ? v.server.qty : v.lines.reduce((s, l) => s + l.qty, 0));
export const voucherLineCount = (v: Voucher): number => (!v.lines.length && v.server ? v.server.lineCount : v.lines.length);
export const voucherValue = (v: Voucher, items: Pick<StockItem, 'id' | 'cost'>[]): number =>
  v.lines.reduce((s, l) => s + l.qty * (items.find((k) => k.id === l.itemId)?.cost ?? 0), 0);
