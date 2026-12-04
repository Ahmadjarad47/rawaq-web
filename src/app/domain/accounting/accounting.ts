import { Order, OrderItem, orderDue, orderTotal } from '../orders/order';
import { Product } from '../catalog/product';
import { IsoDate, addDays, diffDays, today } from '../shared/dates';
export interface CostProfile { id: string; productId: string; materialCost: number; laborCost: number; overheadPct: number; }
export const unitCost = (c: CostProfile): number => (c.materialCost + c.laborCost) * (1 + c.overheadPct / 100);
export interface ProfitStats { revenue: number; cost: number; profit: number; marginPct: number; ordersCosted: number; ordersMissingCost: number; }
export const profitStats = (orders: Order[], costs: CostProfile[]): ProfitStats => {
  const byProduct = new Map(costs.map((c) => [c.productId, unitCost(c)]));
  let revenue = 0, cost = 0, n = 0, miss = 0;
  for (const o of orders.filter((x) => x.status !== 'cancelled')) {
    const lines = o.items.map((i) => (byProduct.has(i.productId) ? i.qty * byProduct.get(i.productId)! : null));
    if (lines.some((l) => l === null)) { miss++; continue; }
    revenue += orderTotal(o); cost += lines.reduce<number>((s, l) => s + (l ?? 0), 0); n++;
  }
  const profit = revenue - cost;
  return { revenue, cost, profit, marginPct: revenue ? (profit / revenue) * 100 : 0, ordersCosted: n, ordersMissingCost: miss };
};

/* ---------- P&L by period / group ---------- */
export type Period = 'month' | 'd30' | 'year' | 'all';
export const PERIODS: Period[] = ['month', 'd30', 'year', 'all'];
/** first included day (inclusive), or null for "all" */
export const periodStart = (p: Period, now: IsoDate = today()): IsoDate | null =>
  p === 'month' ? now.slice(0, 8) + '01' : p === 'd30' ? addDays(now, -30) : p === 'year' ? now.slice(0, 5) + '01-01' : null;
export const filterByPeriod = (orders: Order[], p: Period, now: IsoDate = today()): Order[] => {
  const s = periodStart(p, now);
  return s ? orders.filter((o) => o.createdAt >= s) : orders;
};

export interface ProfitRow { key: string; qty: number; revenue: number; cost: number; profit: number; marginPct: number; }
const groupProfit = (orders: Order[], costs: CostProfile[], keyOf: (o: Order, i: OrderItem) => string | undefined): ProfitRow[] => {
  const uc = new Map(costs.map((c) => [c.productId, unitCost(c)]));
  const m = new Map<string, ProfitRow>();
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    for (const i of o.items) {
      const c = uc.get(i.productId), key = keyOf(o, i);
      if (c === undefined || !key) continue;
      const r = m.get(key) ?? { key, qty: 0, revenue: 0, cost: 0, profit: 0, marginPct: 0 };
      r.qty += i.qty; r.revenue += i.qty * i.unitPrice; r.cost += i.qty * c;
      m.set(key, r);
    }
  }
  return [...m.values()]
    .map((r) => ({ ...r, profit: r.revenue - r.cost, marginPct: r.revenue ? ((r.revenue - r.cost) / r.revenue) * 100 : 0 }))
    .sort((a, b) => b.revenue - a.revenue);
};
/** only lines whose product has a cost profile are counted */
export const profitByDoorType = (orders: Order[], costs: CostProfile[], products: Pick<Product, 'id' | 'type'>[]): ProfitRow[] => {
  const type = new Map(products.map((p) => [p.id, p.type as string]));
  return groupProfit(orders, costs, (_, i) => type.get(i.productId));
};
export const profitByCustomer = (orders: Order[], costs: CostProfile[], limit = 8): ProfitRow[] =>
  groupProfit(orders, costs, (o) => o.customerId).slice(0, limit);

/* ---------- cost profiles ---------- */
export const LOW_MARGIN_PCT = 25;
export interface CostBreakdown { unit: number; profit: number; marginPct: number; }
export const costBreakdown = (c: CostProfile, price: number): CostBreakdown => {
  const unit = unitCost(c);
  return { unit, profit: price - unit, marginPct: price > 0 ? ((price - unit) / price) * 100 : 0 };
};
export const isLowMargin = (marginPct: number, threshold = LOW_MARGIN_PCT): boolean => marginPct < threshold;

/* ---------- receivables aging ---------- */
export type AgeBucket = 'b30' | 'b60' | 'b90';
export const ageBucket = (days: number): AgeBucket => (days <= 30 ? 'b30' : days <= 60 ? 'b60' : 'b90');
export interface AgingRow { customerId: string; b30: number; b60: number; b90: number; total: number; }
export const receivablesAging = (orders: Order[], now: IsoDate = today()): AgingRow[] => {
  const m = new Map<string, AgingRow>();
  for (const o of orders) {
    const due = orderDue(o);
    if (o.status === 'cancelled' || due < 0.0005) continue;
    const r = m.get(o.customerId) ?? { customerId: o.customerId, b30: 0, b60: 0, b90: 0, total: 0 };
    r[ageBucket(Math.max(0, diffDays(now, o.createdAt)))] += due;
    r.total += due;
    m.set(o.customerId, r);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
};
export const agingTotals = (rows: AgingRow[]): Omit<AgingRow, 'customerId'> =>
  rows.reduce((s, r) => ({ b30: s.b30 + r.b30, b60: s.b60 + r.b60, b90: s.b90 + r.b90, total: s.total + r.total }), { b30: 0, b60: 0, b90: 0, total: 0 });

/* ---------- price calculator ---------- */
export interface QuoteInput { unitPrice: number; qty: number; discountPct: number; vatPct: number; unitCost?: number; }
export interface Quote { gross: number; discount: number; net: number; vat: number; total: number; cost: number; profit: number; marginPct: number; }
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : 0));
/** margin is measured on the discounted net (before VAT) */
export const quote = (q: QuoteInput): Quote => {
  const qty = Math.max(0, q.qty || 0);
  const gross = qty * Math.max(0, q.unitPrice || 0);
  const discount = gross * (clamp(q.discountPct, 0, 100) / 100);
  const net = gross - discount;
  const vat = net * (clamp(q.vatPct, 0, 100) / 100);
  const cost = qty * (q.unitCost ?? 0);
  const profit = net - cost;
  return { gross, discount, net, vat, total: net + vat, cost, profit, marginPct: net > 0 ? (profit / net) * 100 : 0 };
};
