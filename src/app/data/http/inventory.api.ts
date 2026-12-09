import { Injectable, inject } from '@angular/core';
import { PoStatus, PoSuggestion, PoSummary, PurchaseOrder } from '../../domain/purchasing/purchase-order';
import { StockItem, StockLevel, StockMove } from '../../domain/stock/stock';
import { Voucher, VoucherStatus } from '../../domain/vouchers/voucher';
import { ApiClient, QueryParams } from './api-client';
import { DocumentService } from './document.service';
import { CursorPage, PagedList } from './http-repository';
import {
  PoDto, PoListDto, PoSummaryDto, PostMoveDto, PostMoveResult, StockItemDto, StockMoveDto, StockSummary, VoucherDto, VoucherListDto, VoucherBodyOptions,
  moveFromDto, moveToBody, poFromDto, poSummaryFromDto, poToBody, postMoveFromDto, stockFromDto, stockToCreateBody, stockToUpdateBody,
  suggestionsFromDto, voucherFromDto, voucherToBody,
} from './inventory.mapper';

/** stock list filters (`level` ok|low|out; `sort` name|qty|value, `-` for descending) */
export interface StockQuery { q?: string; category?: string; level?: StockLevel | 'all'; active?: boolean; supplier?: string; sort?: string }
export interface MoveQuery { itemId?: string; ref?: string; source?: string; from?: string; to?: string; limit?: number }
export interface VoucherQuery { status?: VoucherStatus | 'all'; orderId?: string; q?: string; from?: string; to?: string }
export interface PoQuery { status?: PoStatus | 'all'; supplier?: string; q?: string }

const MAX_PAGES = 1000;
const stockParams = (f: StockQuery): QueryParams => ({
  q: f.q?.trim() || undefined, category: f.category || undefined, level: f.level && f.level !== 'all' ? f.level : undefined,
  active: f.active, supplier: f.supplier || undefined, sort: f.sort,
});

/** inventory endpoints (docs/modules/07-inventory.md): stock, the move ledger, vouchers, purchase orders; every write answers the full entity + ETag */
@Injectable({ providedIn: 'root' })
export class InventoryApi {
  private readonly api = inject(ApiClient);
  private readonly docs = inject(DocumentService);

  /** every page of a PagedList endpoint, mapped */
  private async all<D, T>(path: string, params: QueryParams, map: (d: D) => T): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; page < MAX_PAGES; page++) {
      const r = await this.api.get<PagedList<D>>(path, { ...params, page, pageSize: 200 });
      out.push(...r.items.map(map));
      if (!r.items.length || out.length >= r.total) break;
    }
    return out;
  }

  // ---- stock ----
  listStock(f: StockQuery = {}): Promise<StockItem[]> { return this.all<StockItemDto, StockItem>('/stock', { ...stockParams(f), sort: f.sort ?? 'name' }, (d) => stockFromDto(d)); }
  stockSummary(): Promise<StockSummary> { return this.api.get<StockSummary>('/stock/summary'); }
  /** active items at or under the minimum, the emptiest first (out of stock included) */
  async lowStock(limit = 50): Promise<StockItem[]> { return (await this.api.get<StockItemDto[]>('/stock/low', { limit })).map((d) => stockFromDto(d)); }
  suppliers(): Promise<string[]> { return this.api.get<string[]>('/stock/suppliers'); }
  stockCsv(f: StockQuery = {}): Promise<string> { return this.api.getText('/stock/export', stockParams(f)); }
  /** the styled Excel (`format=xlsx`) with the same filters; resolves the saved file name */
  stockXlsx(f: StockQuery = {}): Promise<string> { return this.docs.download('/stock/export', { ...stockParams(f), format: 'xlsx' }, 'stock.xlsx'); }
  async getStock(id: string): Promise<StockItem> { const r = await this.api.request<StockItemDto>('GET', `/stock/${encodeURIComponent(id)}`); return stockFromDto(r.body, r.etag); }
  async createStock(k: StockItem, openingQty = 0): Promise<StockItem> {
    const r = await this.api.request<StockItemDto>('POST', '/stock', { body: stockToCreateBody(k, openingQty) });
    return stockFromDto(r.body, r.etag);
  }
  async updateStock(k: StockItem): Promise<StockItem> {
    const r = await this.api.request<StockItemDto>('PUT', `/stock/${k.id}`, { body: stockToUpdateBody(k), ifMatch: k.version });
    return stockFromDto(r.body, r.etag);
  }
  removeStock(k: StockItem): Promise<void> { return this.api.delete(`/stock/${k.id}`, { ifMatch: k.version }); }

  // ---- ledger ----
  /** ONE page of the ledger, newest first (keyset cursor: pass the previous `nextCursor` as `after`); `limit` 50 by default, 200 max. Never loops. */
  async movesPage(f: MoveQuery = {}, after?: string | null): Promise<CursorPage<StockMove>> {
    const r = await this.api.get<CursorPage<StockMoveDto>>('/stock-moves', { ...f, limit: Math.min(f.limit ?? 50, 200), after: after ?? undefined });
    return { items: r.items.map(moveFromDto), nextCursor: r.hasMore ? r.nextCursor : null, hasMore: r.hasMore };
  }
  /** ONE command: the server owns the balance and writes the ledger row in the same transaction; no client-side two-step write */
  async postMove(m: Pick<StockMove, 'itemId' | 'kind' | 'qty' | 'date' | 'ref' | 'note'>): Promise<PostMoveResult> {
    return postMoveFromDto(await this.api.post<PostMoveDto>('/stock-moves', moveToBody(m)));
  }

  // ---- vouchers ----
  listVouchers(f: VoucherQuery = {}): Promise<Voucher[]> {
    return this.all<VoucherListDto, Voucher>('/vouchers', { status: f.status && f.status !== 'all' ? f.status : undefined, orderId: f.orderId, q: f.q?.trim() || undefined, from: f.from, to: f.to }, (d) => voucherFromDto(d));
  }
  getVoucher(id: string): Promise<Voucher> { return this.voucherRead('GET', `/vouchers/${encodeURIComponent(id)}`); }
  createVoucher(v: Voucher, o: VoucherBodyOptions = {}): Promise<Voucher> { return this.voucherRead('POST', '/vouchers', { body: voucherToBody(v, o) }); }
  updateVoucher(v: Voucher): Promise<Voucher> { return this.voucherRead('PUT', `/vouchers/${v.id}`, { body: voucherToBody(v), ifMatch: v.version }); }
  /** draft -> issued: the server posts an `out` move per line in one transaction or answers 422 `Voucher.Shortage` (nothing posted) */
  issueVoucher(v: Voucher, issuedBy?: string): Promise<Voucher> { return this.voucherRead('POST', `/vouchers/${v.id}/issue`, { body: issuedBy ? { issuedBy } : {}, ifMatch: v.version }); }
  /** draft -> cancelled (no moves); issued -> cancelled returns the quantities with `in` moves (needs vouchers.approve) */
  cancelVoucher(v: Voucher): Promise<Voucher> { return this.voucherRead('POST', `/vouchers/${v.id}/cancel`, { ifMatch: v.version }); }
  removeVoucher(v: Voucher): Promise<void> { return this.api.delete(`/vouchers/${v.id}`, { ifMatch: v.version }); }
  private async voucherRead(method: string, path: string, o: { body?: unknown; ifMatch?: string } = {}): Promise<Voucher> {
    const r = await this.api.request<VoucherDto>(method, path, o);
    return voucherFromDto(r.body, r.etag);
  }

  // ---- purchase orders ----
  listPos(f: PoQuery = {}): Promise<PurchaseOrder[]> {
    return this.all<PoListDto, PurchaseOrder>('/purchase-orders', { status: f.status && f.status !== 'all' ? f.status : undefined, supplier: f.supplier, q: f.q?.trim() || undefined }, (d) => poFromDto(d));
  }
  async poSummary(): Promise<PoSummary> { return poSummaryFromDto(await this.api.get<PoSummaryDto>('/purchase-orders/summary')); }
  getPo(id: string): Promise<PurchaseOrder> { return this.poRead('GET', `/purchase-orders/${encodeURIComponent(id)}`); }
  createPo(p: PurchaseOrder): Promise<PurchaseOrder> { return this.poRead('POST', '/purchase-orders', { body: poToBody(p) }); }
  updatePo(p: PurchaseOrder): Promise<PurchaseOrder> { return this.poRead('PUT', `/purchase-orders/${p.id}`, { body: poToBody(p), ifMatch: p.version }); }
  /** draft -> sent (purchasing.approve) */
  sendPo(p: PurchaseOrder): Promise<PurchaseOrder> { return this.poRead('POST', `/purchase-orders/${p.id}/send`, { ifMatch: p.version }); }
  /** sent -> received: the server posts an `in` move per line in the same transaction */
  receivePo(p: PurchaseOrder): Promise<PurchaseOrder> { return this.poRead('POST', `/purchase-orders/${p.id}/receive`, { ifMatch: p.version }); }
  cancelPo(p: PurchaseOrder): Promise<PurchaseOrder> { return this.poRead('POST', `/purchase-orders/${p.id}/cancel`, { ifMatch: p.version }); }
  removePo(p: PurchaseOrder): Promise<void> { return this.api.delete(`/purchase-orders/${p.id}`, { ifMatch: p.version }); }
  /** what to reorder, grouped by supplier (`includeBom` adds the open orders' BOM shortfall) */
  async suggestions(includeBom = false): Promise<PoSuggestion[]> { return suggestionsFromDto(await this.api.get<PoSuggestion[]>('/purchase-orders/suggestions', { includeBom })); }
  /** ONE command: the server recomputes the suggestions and creates a draft per supplier (422 `PurchaseOrder.NothingToSuggest`) */
  async applySuggestions(includeBom = false): Promise<PurchaseOrder[]> {
    return (await this.api.post<PoDto[]>('/purchase-orders/suggestions/apply', { includeBom })).map((d) => poFromDto(d));
  }
  private async poRead(method: string, path: string, o: { body?: unknown; ifMatch?: string } = {}): Promise<PurchaseOrder> {
    const r = await this.api.request<PoDto>(method, path, o);
    return poFromDto(r.body, r.etag);
  }
}
