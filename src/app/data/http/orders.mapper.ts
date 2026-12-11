import { Order, OrderDraft, OrderItem, OrderStatus, Payment, PaymentState } from '../../domain/orders/order';
import { dateOf } from './crm.mapper';
import { enumFromApi, enumToApi } from './enum-map';

/** wire shapes of the orders module (docs/modules/06-orders.md); camelCase JSON, statuses kebab-case (`in-progress`) */
export interface OrderListDto {
  id: string; no: string; customerId: string; customerName: string; site: string;
  status: string; statusKey: string; stage: number; stageKey: string;
  orderDate: string; dueDate: string; lateDays: number; doorCount: number; total: number; paid: number; due: number;
  paymentState: PaymentState; version: number | string;
  /** part 13: fixed by `POST /orders/{id}/invoice`; null until then */
  invoiceNo?: string | null; invoicedAt?: string | null;
  /** part 20: the contract project and the phase of it; null when none */
  projectId?: string | null; phase?: string | null;
  /** only with `include=items` / `include=payments` on the list (same shapes as the detail), null/absent otherwise */
  items?: OrderItemDto[] | null; payments?: OrderPaymentDto[] | null;
}
export interface OrderItemDto {
  id: string; lineNo: number; productId: string; productName?: string; productNameEn?: string;
  color?: string | null; width?: number | null; height?: number | null; qty: number; unitPrice: number; lineTotal: number;
}
export interface OrderPaymentDto { id: string; amount: number; paidOn: string; method: 'cash' | 'knet' | 'transfer' | 'cheque'; note?: string | null; createdAt?: string; receiptNo?: string | null }
/** `POST /orders/{id}/invoice` (idempotent: an order that already has a number answers the same one) */
export interface InvoiceDto { invoiceNo: string; invoicedAt: string }
export interface OrderDto extends OrderListDto {
  customerPhone?: string | null; notes?: string | null; items: OrderItemDto[]; payments: OrderPaymentDto[];
  quote?: { id: string; no: string } | null;
  project?: { id: string; no: string; name: string } | null;
  stageChangedAt?: string; completedAt?: string | null; cancelledAt?: string | null; createdAt?: string;
}
/** GET /orders/counts: the mutually exclusive status counts + the active orders per stage */
export interface OrderCountsDto { all: number; pending: number; inProgress: number; completed: number; cancelled: number; overdue: number; stages: number[] }
/** same, keyed like the SPA's status keys (`in_progress`) */
export interface OrderCounts { all: number; pending: number; in_progress: number; completed: number; cancelled: number; overdue: number; stages: number[] }

export const orderCountsFromDto = (d: OrderCountsDto): OrderCounts => ({
  all: d.all, pending: d.pending, in_progress: d.inProgress, completed: d.completed, cancelled: d.cancelled, overdue: d.overdue, stages: [...d.stages],
});

/** SPA `in_progress` <-> API `in-progress` */
export const orderStatusToApi = (s: OrderStatus | 'overdue' | 'all'): string => enumToApi(s);
export const orderStatusFromApi = (s: string): OrderStatus => enumFromApi<OrderStatus>(s);

export function orderItemFromDto(d: OrderItemDto): OrderItem {
  const i: OrderItem = { id: d.id, productId: d.productId, qty: d.qty, unitPrice: d.unitPrice };
  if (d.color) i.color = d.color;
  if (d.width != null) i.width = d.width;
  if (d.height != null) i.height = d.height;
  return i;
}
export const paymentFromDto = (d: OrderPaymentDto): Payment => {
  const p: Payment = { id: d.id, amount: d.amount, date: dateOf(d.paidOn), method: d.method };
  if (d.note) p.note = d.note;
  if (d.receiptNo) p.receiptNo = d.receiptNo;
  return p;
};

/** list row (with `include=items,payments` its lines/payments; without, none) or detail -> Order. Totals are the server's (`server`), `no` is what the UI shows. `etag` (the header) wins over the body `version`. */
export function orderFromDto(d: OrderListDto | OrderDto, etag?: string | null): Order {
  const full = d as OrderDto;
  const o: Order = {
    id: d.id, no: d.no, customerId: d.customerId, customerName: d.customerName, site: d.site,
    items: (full.items ?? []).map(orderItemFromDto), payments: (full.payments ?? []).map(paymentFromDto),
    status: orderStatusFromApi(d.status), stage: d.stage, createdAt: dateOf(d.orderDate), dueDate: dateOf(d.dueDate),
    version: etag ?? String(d.version),
    server: { total: d.total, paid: d.paid, due: d.due, doorCount: d.doorCount, paymentState: d.paymentState, lateDays: d.lateDays },
  };
  if (full.notes) o.notes = full.notes;
  if (full.customerPhone) o.customerPhone = full.customerPhone;
  if (full.quote) o.quote = { id: full.quote.id, no: full.quote.no };
  if (d.projectId) o.projectId = d.projectId;
  if (full.project) o.project = { id: full.project.id, no: full.project.no, name: full.project.name };
  if (d.phase) o.phase = d.phase;
  if (d.invoiceNo) { o.invoiceNo = d.invoiceNo; if (d.invoicedAt) o.invoicedAt = d.invoicedAt; }
  return o;
}

/** POST / PUT body: the draft's lines (an `id` keeps the server line on PUT; lines missing from a PUT are deleted by the server) */
export function orderToBody(d: OrderDraft): unknown {
  return {
    customerId: d.customerId, site: d.site.trim(), dueDate: d.dueDate, notes: d.notes?.trim() || null,
    ...(d.projectId ? { projectId: d.projectId, phase: d.phase?.trim() || null } : {}),
    items: d.items.filter((i) => i.productId).map((i) => ({
      ...(i.id ? { id: i.id } : {}), productId: i.productId, qty: i.qty, unitPrice: i.unitPrice,
      color: i.color || null, width: i.width ?? null, height: i.height ?? null,
    })),
  };
}

export function paymentBody(p: { amount: number; date: string; method?: string; note?: string }): unknown {
  return { amount: p.amount, paidOn: p.date, method: p.method ?? 'cash', note: p.note?.trim() || null };
}
