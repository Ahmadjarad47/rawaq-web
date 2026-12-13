import { Injectable, inject } from '@angular/core';
import { CostHistoryRow, MarginSort, MarginSummary, MarginWatchRow } from '../../domain/accounting/margin-watch';
import { ApiClient } from './api-client';
import { DocumentService } from './document.service';
import { PagedList } from './http-repository';

/** a global price-history row: the item and the same fields as one item's history */
export interface CostChangeRow extends CostHistoryRow { stockItemId: string; itemName: string; unit: string }

/** a decimal may arrive as a numeric string; a missing list is empty */
const rowFromDto = (d: MarginWatchRow): MarginWatchRow => ({ ...d, drivers: d.drivers ?? [], stage: d.stage ?? null, color: d.color ?? null });

/** Part 23 (docs/modules/23-margin-watch.md): the margin watch list and summary, and the price history of the materials. Read only (accounting.view). */
@Injectable({ providedIn: 'root' })
export class MarginApi {
  private readonly api = inject(ApiClient);
  private readonly docs = inject(DocumentService);

  /** the lines under the limit, worst first by default; revalidated with its ETag (the server also caches it 10 minutes) */
  async watch(o: { kind?: 'quote' | 'order'; maxMargin?: number; sort?: MarginSort; page?: number; pageSize?: number } = {}): Promise<{ items: MarginWatchRow[]; total: number }> {
    const r = await this.api.getRevalidated<PagedList<MarginWatchRow>>('/insights/margin-watch', { kind: o.kind, maxMargin: o.maxMargin, sort: o.sort, page: o.page ?? 1, pageSize: o.pageSize ?? 50 });
    return { items: r.items.map(rowFromDto), total: r.total };
  }
  summary(): Promise<MarginSummary> { return this.api.getRevalidated<MarginSummary>('/insights/margin-watch/summary'); }
  /** one item's price history, newest first (404 `StockItem.NotFound`) */
  async costHistory(stockItemId: string, page = 1, pageSize = 50): Promise<{ items: CostHistoryRow[]; total: number }> {
    const r = await this.api.get<PagedList<CostHistoryRow>>(`/stock/${stockItemId}/cost-history`, { page, pageSize });
    return { items: r.items, total: r.total };
  }
  /** the latest price changes of every material (`from`/`to` are `YYYY-MM-DD`, inclusive) */
  async costChanges(o: { from?: string; to?: string; page?: number; pageSize?: number } = {}): Promise<{ items: CostChangeRow[]; total: number }> {
    const r = await this.api.get<PagedList<CostChangeRow>>('/insights/cost-changes', { from: o.from, to: o.to, page: o.page ?? 1, pageSize: o.pageSize ?? 50 });
    return { items: r.items, total: r.total };
  }
  /** the server file (Excel or CSV) with the list's filters (accounting.view, at most 10,000 rows); resolves the saved file name */
  export(o: { kind?: 'quote' | 'order'; maxMargin?: number; sort?: MarginSort }, format: 'csv' | 'xlsx'): Promise<string> {
    return this.docs.download('/insights/margin-watch/export', { kind: o.kind, maxMargin: o.maxMargin, sort: o.sort, format }, `margin-watch.${format}`);
  }
}
