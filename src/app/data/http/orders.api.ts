import { Injectable, inject } from '@angular/core';
import { Order, OrderDraft, OrderSort, OrderStatusKey, PaymentState } from '../../domain/orders/order';
import { ApiClient, QueryParams } from './api-client';
import { PagedList } from './http-repository';
import { Paged } from '../server-pager';
import {
  OrderCounts, OrderCountsDto, OrderDto, OrderListDto, orderCountsFromDto, orderFromDto, orderStatusToApi, orderToBody, paymentBody,
} from './orders.mapper';

/** the list filters the endpoint (and the CSV export) understands; `status` uses the SPA keys (`in_progress`), mapped to `in-progress` on the wire */
export interface OrderQuery { status?: OrderStatusKey | 'all'; pay?: PaymentState | 'all'; q?: string; sort?: OrderSort; customerId?: string; stage?: number }
/** `OrderQuery` + the list-only filters (`active` = pending/in-progress, `from`/`to` = order date) */
export interface OrderListQuery extends OrderQuery { active?: boolean; from?: string; to?: string }
export type OrderInclude = 'items' | 'payments';
/** the API's page size ceiling */
export const MAX_PAGE_SIZE = 200;
export interface NewPayment { amount: number; date: string; method?: 'cash' | 'knet' | 'transfer' | 'cheque'; note?: string }

const params = (f: OrderQuery): QueryParams => ({
  status: f.status && f.status !== 'all' ? orderStatusToApi(f.status) : undefined,
  pay: f.pay && f.pay !== 'all' ? f.pay : undefined,
  q: f.q?.trim() || undefined, sort: f.sort, customerId: f.customerId, stage: f.stage,
});

/** order endpoints (docs/modules/06-orders.md): list (rows without lines), counts, detail and the commands; every write answers the full order + ETag */
@Injectable({ providedIn: 'root' })
export class OrdersApi {
  private readonly api = inject(ApiClient);

  /**
   * ONE server page of orders (`GET /orders`): filters, sort and paging are the server's. The list rows carry the server's totals; `include` (items/payments) only when the
   * caller really needs the lines (the list screen does not). `total` is the number of orders that match the filters (drives the paginator).
   */
  async list(f: OrderListQuery, page: number, pageSize: number, include: OrderInclude[] = []): Promise<Paged<Order>> {
    const r = await this.api.get<PagedList<OrderListDto>>('/orders', {
      ...params(f), status: params(f)['status'] ?? 'all', sort: f.sort ?? 'newest', active: f.active, from: f.from, to: f.to,
      include: include.length ? include.join(',') : undefined, page, pageSize: Math.min(pageSize, MAX_PAGE_SIZE),
    });
    return { items: r.items.map((d) => orderFromDto(d)), total: r.total };
  }
  /** the working set the pickers/BOM/vouchers need: the active orders (nearest due date first) with their lines and payments, ONE bounded page, never the whole table */
  active(limit = MAX_PAGE_SIZE): Promise<Paged<Order>> { return this.list({ active: true, sort: 'due' }, 1, limit, ['items', 'payments']); }
  async counts(): Promise<OrderCounts> { return orderCountsFromDto(await this.api.get<OrderCountsDto>('/orders/counts')); }
  detail(id: string): Promise<Order> { return this.read('GET', `/orders/${encodeURIComponent(id)}`); }

  create(d: OrderDraft): Promise<Order> { return this.read('POST', '/orders', { body: orderToBody(d) }); }
  update(o: Order, d: OrderDraft): Promise<Order> { return this.read('PUT', `/orders/${o.id}`, { body: orderToBody(d), ifMatch: o.version }); }
  setStage(o: Order, stage: number): Promise<Order> { return this.read('PATCH', `/orders/${o.id}/stage`, { body: { stage }, ifMatch: o.version }); }
  cancel(o: Order): Promise<Order> { return this.read('POST', `/orders/${o.id}/cancel`, { ifMatch: o.version }); }
  reopen(o: Order): Promise<Order> { return this.read('POST', `/orders/${o.id}/reopen`, { ifMatch: o.version }); }
  addPayment(o: Order, p: NewPayment): Promise<Order> { return this.read('POST', `/orders/${o.id}/payments`, { body: paymentBody(p), ifMatch: o.version }); }
  /** the API answers with the order; a 204 would carry no body, so read the order again */
  async removePayment(o: Order, paymentId: string): Promise<Order> {
    const r = await this.api.request<OrderDto | null>('DELETE', `/orders/${o.id}/payments/${paymentId}`, { ifMatch: o.version });
    return r.body ? orderFromDto(r.body, r.etag) : this.detail(o.id);
  }
  async remove(o: Order): Promise<void> { await this.api.delete(`/orders/${o.id}`, { ifMatch: o.version }); }

  /** CSV text (UTF-8 with BOM, the server's column set) of the orders that match the same filters/sort as the list */
  exportCsv(f: OrderQuery = {}): Promise<string> { return this.api.getText('/orders/export', params(f)); }

  private async read(method: string, path: string, o: { body?: unknown; ifMatch?: string } = {}): Promise<Order> {
    const r = await this.api.request<OrderDto>(method, path, o);
    return orderFromDto(r.body, r.etag);
  }
}
