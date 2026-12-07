import { Injectable, inject } from '@angular/core';
import { Order, OrderDraft, OrderSort, OrderStatusKey, PaymentState } from '../../domain/orders/order';
import { ApiClient, QueryParams } from './api-client';
import { PagedList } from './http-repository';
import {
  OrderCounts, OrderCountsDto, OrderDto, OrderListDto, orderCountsFromDto, orderFromDto, orderStatusToApi, orderToBody, paymentBody,
} from './orders.mapper';

/** the list filters the endpoint (and the CSV export) understands; `status` uses the SPA keys (`in_progress`), mapped to `in-progress` on the wire */
export interface OrderQuery { status?: OrderStatusKey | 'all'; pay?: PaymentState | 'all'; q?: string; sort?: OrderSort; customerId?: string; stage?: number }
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

  /** every order, newest first, in ONE paged list call (`include=items,payments`: lines and payments ride in the rows, no per-order read); the notes, phone and quote link come with `detail()` */
  async listAll(): Promise<Order[]> {
    const out: Order[] = [];
    for (let page = 1; page < 1000; page++) {
      const r = await this.api.get<PagedList<OrderListDto>>('/orders', { status: 'all', sort: 'newest', include: 'items,payments', page, pageSize: 200 });
      out.push(...r.items.map((d) => orderFromDto(d)));
      if (!r.items.length || out.length >= r.total) break;
    }
    return out;
  }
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
