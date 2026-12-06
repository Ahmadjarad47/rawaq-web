import { Order, orderTotal } from '../../../domain/orders/order';

export interface MonthPoint { month: string; sales: number; collected: number; }

/** `YYYY-MM` of the `n` months ending with `end`'s month, oldest first */
export function lastMonths(end: string, n: number): string[] {
  let y = Number(end.slice(0, 4)), m = Number(end.slice(5, 7));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    out.unshift(`${y}-${String(m).padStart(2, '0')}`);
    if (--m === 0) { m = 12; y--; }
  }
  return out;
}

/** sales booked (by order date, cancelled excluded) and cash collected (by payment date) per month */
export function monthlyRevenue(orders: Order[], end: string, n = 12): MonthPoint[] {
  const months = lastMonths(end, n);
  const idx = new Map(months.map((m, i) => [m, i]));
  const out = months.map((month) => ({ month, sales: 0, collected: 0 }));
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    const i = idx.get(o.createdAt.slice(0, 7));
    if (i !== undefined) out[i].sales += orderTotal(o);
    for (const p of o.payments) {
      const j = idx.get(p.date.slice(0, 7));
      if (j !== undefined) out[j].collected += p.amount;
    }
  }
  for (const p of out) { p.sales = Math.round(p.sales * 1000) / 1000; p.collected = Math.round(p.collected * 1000) / 1000; }
  return out;
}

/** 2:05 */
export const mmss = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
