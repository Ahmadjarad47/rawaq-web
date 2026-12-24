import { IsoDate, addDays, today } from '../shared/dates';
import { csvCell } from '../../shared/util/csv';

export type OrderStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type OrderStatusKey = OrderStatus | 'overdue';
export type PaymentState = 'unpaid' | 'partial' | 'paid';
export const ORDER_STATUSES: OrderStatus[] = ['pending', 'in_progress', 'completed', 'cancelled'];
/** Stage index 0..5 — see STAGES */
export const STAGES = ['measure', 'production', 'quality', 'ready', 'delivered', 'installed'] as const;
export type Stage = (typeof STAGES)[number];

export interface OrderItem { /** http: the server line id (kept on edit; lines missing from a PUT are removed) */ id?: string; productId: string; qty: number; unitPrice: number; color?: string; width?: number; height?: number; }
export interface Payment { /** http: the server payment id (removal is by id) */ id?: string; amount: number; date: IsoDate; method?: 'cash' | 'knet' | 'transfer' | 'cheque'; note?: string; /** receipt number `RCT-2026-00031`, assigned with the payment (absent on older payments) */ receiptNo?: string; }
/** totals the server computed (list rows carry no lines, so they come from here); mock orders derive them from items/payments */
export interface OrderServerTotals { total: number; paid: number; due: number; doorCount: number; paymentState: PaymentState; lateDays: number; }
export interface Order {
  id: string;
  /** human number `ORD-2026-00001` (the server's `no`; the mock uses the id): show this, never the uuid */
  no?: string;
  /** http: opaque concurrency token (ETag) for If-Match */
  version?: string;
  /** official invoice number `INV-2026-00012`, fixed by "issue invoice"; absent = not issued yet (the PDF is a proforma) */
  invoiceNo?: string;
  /** when the invoice was issued (ISO timestamp) */
  invoicedAt?: string;
  /** http: denormalised by the server (the customers store may not hold the customer yet) */
  customerName?: string;
  customerPhone?: string;
  /** http: the quote this order was converted from */
  quote?: { id: string; no: string };
  /** the contract project this order is a phase of (docs/modules/20-projects.md) and the phase / floor it delivers; http only */
  projectId?: string;
  project?: { id: string; no: string; name: string };
  phase?: string;
  server?: OrderServerTotals;
  customerId: string;
  site: string;
  items: OrderItem[];
  payments: Payment[];
  status: OrderStatus;
  stage: number;
  createdAt: IsoDate;
  dueDate: IsoDate;
  notes?: string;
}

/** what to display for an order: the server number, or the id (mock) */
export const orderNo = (o: Pick<Order, 'id' | 'no'>): string => o.no ?? o.id;
export const orderTotal = (o: Order): number => o.server?.total ?? o.items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
export const orderPaid = (o: Order): number => o.server?.paid ?? o.payments.reduce((s, p) => s + p.amount, 0);
/** what is still to collect; a cancelled order asks for nothing */
export const orderDue = (o: Order): number => o.status === 'cancelled' ? 0 : o.server?.due ?? orderTotal(o) - orderPaid(o);
export const doorCount = (o: Order): number => o.server?.doorCount ?? o.items.reduce((s, i) => s + i.qty, 0);
export const paymentState = (o: Order): PaymentState =>
  o.server?.paymentState ?? (orderPaid(o) <= 0 ? 'unpaid' : orderPaid(o) >= orderTotal(o) ? 'paid' : 'partial');
export const isActive = (o: Order): boolean => o.status === 'pending' || o.status === 'in_progress';
export const isLate = (o: Order, now: IsoDate = today()): boolean => isActive(o) && o.dueDate < now;
export const statusKey = (o: Order, now?: IsoDate): OrderStatusKey => (isLate(o, now) ? 'overdue' : o.status);
export const nextOrderId = (existing: Order[], year = new Date().getFullYear()): string => {
  const pre = `ORD-${year}-`;
  const max = Math.max(0, ...existing.filter((o) => o.id.startsWith(pre)).map((o) => +o.id.slice(-5) || 0));
  return pre + String(max + 1).padStart(5, '0');
};
/** Moving to the last stage completes the order; moving back reopens it. */
export const withStage = (o: Order, stage: number): Order => ({
  ...o,
  stage,
  status: o.status === 'cancelled' ? 'cancelled' : stage >= STAGES.length - 1 ? 'completed' : stage === 0 && o.status === 'completed' ? 'pending' : stage > 0 ? 'in_progress' : o.status,
});

/* ---------- list / filter / sort ---------- */
export type OrderSort = 'newest' | 'due' | 'amount';
export interface OrderFilter { status?: OrderStatusKey | 'all'; pay?: PaymentState | 'all'; q?: string; }
export const ORDER_FILTER_KEYS: (OrderStatusKey | 'all')[] = ['all', 'pending', 'in_progress', 'completed', 'cancelled', 'overdue'];
export const isStatusKey = (v: unknown): v is OrderStatusKey | 'all' => ORDER_FILTER_KEYS.includes(v as never);

/** Free-text match on order id, customer name (via `nameOf`) and site. */
export const matchesQuery = (o: Order, q: string, nameOf: (o: Order) => string): boolean => {
  const s = q.trim().toLowerCase();
  return !s || [o.id, o.no ?? '', nameOf(o), o.site].some((x) => (x ?? '').toLowerCase().includes(s));
};
export const filterOrders = (orders: Order[], f: OrderFilter, nameOf: (o: Order) => string, now?: IsoDate): Order[] =>
  orders.filter(
    (o) =>
      (!f.status || f.status === 'all' || statusKey(o, now) === f.status) &&
      (!f.pay || f.pay === 'all' || paymentState(o) === f.pay) &&
      matchesQuery(o, f.q ?? '', nameOf),
  );
export const sortOrders = (orders: Order[], by: OrderSort): Order[] => {
  const l = [...orders];
  switch (by) {
    case 'due': return l.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || orderNo(a).localeCompare(orderNo(b)));
    case 'amount': return l.sort((a, b) => orderTotal(b) - orderTotal(a));
    default: return l.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || orderNo(b).localeCompare(orderNo(a)));
  }
};
/** Counts by mutually exclusive status key (overdue wins over pending/in_progress) plus `all`. */
export const statusCounts = (orders: Order[], now?: IsoDate): Record<OrderStatusKey | 'all', number> => {
  const c: Record<OrderStatusKey | 'all', number> = { all: orders.length, pending: 0, in_progress: 0, completed: 0, cancelled: 0, overdue: 0 };
  for (const o of orders) c[statusKey(o, now)]++;
  return c;
};
/** Number of ACTIVE orders sitting in each of the 6 stages. */
export const stageCounts = (orders: Order[]): number[] => {
  const c = STAGES.map(() => 0);
  for (const o of orders.filter(isActive)) c[Math.min(Math.max(o.stage, 0), STAGES.length - 1)]++;
  return c;
};
/** Active orders due from `now` through `now + days` (inclusive), soonest first. */
export const dueWithin = (orders: Order[], days: number, now: IsoDate = today()): Order[] => {
  const end = addDays(now, days);
  return orders.filter((o) => isActive(o) && o.dueDate >= now && o.dueDate <= end).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
};
export const overdueOrders = (orders: Order[], now?: IsoDate): Order[] =>
  orders.filter((o) => isLate(o, now)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
/** Sum of non-cancelled line totals grouped by `keyOf(item)`. */
export const salesBy = (orders: Order[], keyOf: (i: OrderItem) => string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    for (const i of o.items) { const k = keyOf(i); out[k] = (out[k] ?? 0) + i.qty * i.unitPrice; }
  }
  return out;
};

/* ---------- payments ---------- */
const EPS = 0.0005;
export type PaymentCheck = 'ok' | 'invalid' | 'exceeds' | 'cancelled';
export const checkPayment = (o: Order, amount: number): PaymentCheck =>
  o.status === 'cancelled' ? 'cancelled' : !Number.isFinite(amount) || amount <= 0 ? 'invalid' : amount > orderDue(o) + EPS ? 'exceeds' : 'ok';
export const addPayment = (o: Order, p: Payment): Order => ({ ...o, payments: [...o.payments, { ...p, amount: Math.round(p.amount * 1000) / 1000 }] });
export const removePayment = (o: Order, index: number): Order => ({ ...o, payments: o.payments.filter((_, i) => i !== index) });
/** by server id when the payment has one, else by identity (mock payments carry no id) */
export const removePaymentOf = (o: Order, p: Payment): Order => ({ ...o, payments: o.payments.filter((x) => (p.id ? x.id !== p.id : x !== p)) });

/* ---------- drafts (new / edit order) ---------- */
export interface OrderDraft { customerId: string; site: string; dueDate: IsoDate; items: OrderItem[]; notes?: string; /** the contract project (same customer) and the phase of it; no phase without a project */ projectId?: string; phase?: string; }
export type DraftError = 'customer' | 'site' | 'due' | 'items' | 'qty';
export const draftTotal = (items: OrderItem[]): number => items.reduce((s, i) => s + (i.qty || 0) * (i.unitPrice || 0), 0);
export const validateDraft = (d: OrderDraft): DraftError[] => {
  const e: DraftError[] = [];
  if (!d.customerId) e.push('customer');
  if (!d.site.trim()) e.push('site');
  if (!d.dueDate) e.push('due');
  const lines = d.items.filter((i) => i.productId);
  if (!lines.length) e.push('items');
  else if (lines.some((i) => !(i.qty > 0) || !Number.isInteger(i.qty))) e.push('qty');
  return e;
};
export const buildOrder = (d: OrderDraft, existing: Order[], now: IsoDate = today()): Order => ({
  id: nextOrderId(existing),
  customerId: d.customerId,
  site: d.site.trim(),
  items: d.items.filter((i) => i.productId),
  payments: [],
  status: 'pending',
  stage: 0,
  createdAt: now,
  dueDate: d.dueDate,
  notes: d.notes?.trim() || undefined,
});
/** Edit keeps id, payments, stage and status. */
export const applyDraft = (o: Order, d: OrderDraft): Order => ({
  ...o, customerId: d.customerId, site: d.site.trim(), dueDate: d.dueDate, items: d.items.filter((i) => i.productId), notes: d.notes?.trim() || undefined,
});

/* ---------- customer roll-up ---------- */
export interface CustomerStats { orders: number; total: number; paid: number; outstanding: number; }
export const customerStats = (orders: Order[], customerId: string): CustomerStats => {
  const mine = orders.filter((o) => o.customerId === customerId);
  const live = mine.filter((o) => o.status !== 'cancelled');
  const total = live.reduce((s, o) => s + orderTotal(o), 0);
  const paid = live.reduce((s, o) => s + orderPaid(o), 0);
  return { orders: mine.length, total, paid, outstanding: total - paid };
};

/* ---------- export ---------- */
export const ordersCsv = (orders: Order[], nameOf: (o: Order) => string): string => {
  const esc = csvCell;
  const head = ['id', 'customer', 'site', 'status', 'stage', 'created', 'due', 'doors', 'total', 'paid', 'remaining'];
  const rows = orders.map((o) => [orderNo(o), nameOf(o), o.site, statusKey(o), STAGES[o.stage] ?? '', o.createdAt, o.dueDate, doorCount(o), orderTotal(o).toFixed(3), orderPaid(o).toFixed(3), orderDue(o).toFixed(3)]);
  return [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
};

/** Cancel keeps data; reopen restores status from the stage. */
export const cancelOrder = (o: Order): Order => ({ ...o, status: 'cancelled' });
export const reopenOrder = (o: Order): Order => (o.status === 'cancelled' ? withStage({ ...o, status: 'pending' }, o.stage) : o);

/** A customer who has any order (even cancelled) must not be deleted. */
export const customerHasOrders = (orders: Order[], customerId: string): boolean => orders.some((o) => o.customerId === customerId);
