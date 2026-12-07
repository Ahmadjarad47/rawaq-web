import { IsoDate, addDays } from '../shared/dates';
import { StockItem } from '../stock/stock';

export type PoStatus = 'draft' | 'sent' | 'received' | 'cancelled';
export const PO_STATUSES: PoStatus[] = ['draft', 'sent', 'received', 'cancelled'];
export interface PoLine { itemId: string; qty: number; unitCost: number; itemName?: string; unit?: string; }
export interface PurchaseOrder {
  /** mock: 'PO-0001'; http: the server uuid (show `poNo(po)`) */
  id: string;
  /** http: the human number 'PO-0001' */
  no?: string;
  /** http: ETag (If-Match) */
  version?: string;
  /** http list rows carry no lines: the server's totals */
  server?: { total: number; lineCount: number };
  supplier: string;
  date: IsoDate;
  expectedDate: IsoDate;
  lines: PoLine[];
  status: PoStatus;
  notes?: string;
}
export interface Shortage { itemId: string; qty: number; }

export const poNo = (p: Pick<PurchaseOrder, 'id' | 'no'>): string => p.no ?? p.id;
type PoTotals = Pick<PurchaseOrder, 'lines'> & { server?: PurchaseOrder['server'] };
/** total of the lines, or the server's total for a list row that has none yet */
export const poTotal = (p: PoTotals): number => (!p.lines.length && p.server ? p.server.total : p.lines.reduce((s, l) => s + l.qty * l.unitCost, 0));
export const poLineCount = (p: PoTotals): number => (!p.lines.length && p.server ? p.server.lineCount : p.lines.length);
/** one supplier's suggested lines (GET /purchase-orders/suggestions); `reason` low = under the minimum, bom = open orders need more than is on hand */
export interface PoSuggestionLine { itemId: string; itemName: string; unit: string; qty: number; unitCost: number; reason: 'low' | 'bom'; }
export interface PoSuggestion { supplier: string; lines: PoSuggestionLine[]; total: number; }
export interface PoSummary { openCount: number; openValue: number; byStatus: Record<PoStatus, number>; }
export const isOpen = (p: PurchaseOrder): boolean => p.status === 'draft' || p.status === 'sent';
export const nextPoId = (existing: Pick<PurchaseOrder, 'id' | 'no'>[], offset = 0): string =>
  'PO-' + String(Math.max(0, ...existing.map((p) => +poNo(p).replace(/\D/g, '') || 0)) + 1 + offset).padStart(4, '0');
export const suppliersOf = (items: Pick<StockItem, 'supplier'>[]): string[] =>
  [...new Set(items.map((k) => k.supplier?.trim()).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b));
/** low-stock reorder quantity: top up to twice the minimum */
export const reorderQty = (k: Pick<StockItem, 'qty' | 'min'>): number => Math.max(k.min * 2 - k.qty, 0);
/** qty already on order (draft + sent POs) per item */
export const onOrderQty = (pos: PurchaseOrder[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const p of pos.filter(isOpen)) for (const l of p.lines) m.set(l.itemId, (m.get(l.itemId) ?? 0) + l.qty);
  return m;
};
/** merges several shortage lists, keeping the largest qty per item */
export const mergeShortages = (...lists: Shortage[][]): Shortage[] => {
  const m = new Map<string, number>();
  for (const s of lists.flat()) m.set(s.itemId, Math.max(m.get(s.itemId) ?? 0, s.qty));
  return [...m.entries()].map(([itemId, qty]) => ({ itemId, qty }));
};
/**
 * Draft POs grouped by supplier. Quantity already on open POs is subtracted,
 * items with nothing left to order are skipped. Items without a supplier go to supplier ''.
 */
export const suggestPurchaseOrders = (shortages: Shortage[], items: StockItem[], existing: PurchaseOrder[], now: IsoDate, leadDays = 7): PurchaseOrder[] => {
  const onOrder = onOrderQty(existing);
  const bySupplier = new Map<string, PoLine[]>();
  for (const s of shortages) {
    const it = items.find((k) => k.id === s.itemId);
    const qty = Math.ceil(s.qty - (onOrder.get(s.itemId) ?? 0));
    if (!it || qty <= 0) continue;
    const key = it.supplier?.trim() ?? '';
    bySupplier.set(key, [...(bySupplier.get(key) ?? []), { itemId: it.id, qty, unitCost: it.cost }]);
  }
  return [...bySupplier.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([supplier, lines], i) => ({
    id: nextPoId(existing, i), supplier, date: now, expectedDate: addDays(now, leadDays), lines, status: 'draft' as const,
  }));
};
