import { Injectable, inject } from '@angular/core';
import { CUSTOMERS } from '../../../data/ports/tokens';
import { DATA_MODE } from '../../../data/data.config';
import { EntityStore } from '../../../data/entity-store';
import { CrmApi } from '../../../data/http/crm.api';
import { isStaleError } from '../../../data/http/crm.errors';
import { isPagedRepo } from '../../../data/ports/repository';
import { Paged, ServerPager } from '../../../data/server-pager';
import { Customer, CustomerTotals, CustomerType } from '../../../domain/customers/customer';

const HTTP = DATA_MODE === 'http';

/** what the customers screen sends: the search text, the type filter and the API sort (`name|orders|total|outstanding|created`, `-` = descending) */
export interface CustomerPageQuery { q: string; type: CustomerType | 'all'; sort: string }
/** a picker row (`GET /customers/options`) */
export interface CustomerOption { id: string; name: string; phone: string; status: 'active' | 'inactive' }

const PICKER_LIMIT = 20;

/**
 * Customers. http: the list screen is SERVER paged (`pager`: GET /customers with q/type/sort, `total` drives the paginator); `items()` is only a cache of the customers seen
 * (page rows, saved ones) and `load()` never reads the table. Pickers search with `options()` (GET /customers/options?q=). mock: the repository holds everything and `pager`
 * filters/sorts/slices it in memory (same contract).
 */
@Injectable({ providedIn: 'root' })
export class CustomersFacade extends EntityStore<Customer> {
  private readonly crm = HTTP ? inject(CrmApi) : null;
  /** mock only: the order totals of a customer (the page derives them from the stored orders) so the in-memory sort by orders/total/outstanding works */
  statsOf?: (c: Customer) => CustomerTotals;

  readonly pager = new ServerPager<Customer, CustomerPageQuery>(
    (q, page, size) => this.fetchPage(q, page, size),
    { q: '', type: 'all', sort: 'name' },
    { pageSize: 10, onRows: (rows) => { if (HTTP) this.mergeLocal(rows); } },
  );

  constructor() { super(inject(CUSTOMERS)); }

  /** http: the server's CSV / styled Excel of the customers that match the list's search + type filter (customers.export) */
  exportCsv(f: { q?: string; type?: CustomerType | 'all' }): Promise<string> {
    if (!this.crm) throw new Error('exportCsv is an http command');
    return this.crm.customersCsv({ q: f.q?.trim() || undefined, type: f.type && f.type !== 'all' ? f.type : undefined });
  }
  exportXlsx(f: { q?: string; type?: CustomerType | 'all' }): Promise<string> {
    if (!this.crm) throw new Error('exportXlsx is an http command');
    return this.crm.customersXlsx({ q: f.q?.trim() || undefined, type: f.type && f.type !== 'all' ? f.type : undefined });
  }

  private async fetchPage(q: CustomerPageQuery, page: number, size: number): Promise<Paged<Customer>> {
    const repo = this.repo;
    if (isPagedRepo(repo)) return repo.page({ q: q.q.trim() || undefined, type: q.type === 'all' ? undefined : q.type, status: 'all', sort: q.sort }, page, size);
    await super.load();
    const s = q.q.trim().toLowerCase();
    const list = this.items().filter((c) => (q.type === 'all' || c.type === q.type) && (!s || [c.name, c.phone, c.city ?? '', c.email ?? ''].some((x) => x.toLowerCase().includes(s))));
    const desc = q.sort.startsWith('-');
    const key = q.sort.replace(/^-/, '');
    const val = (c: Customer): number | string => {
      const t = c.stats ?? this.statsOf?.(c);
      return key === 'orders' ? (t?.orders ?? 0) : key === 'total' ? (t?.total ?? 0) : key === 'outstanding' ? (t?.outstanding ?? 0) : key === 'created' ? c.createdAt : c.name;
    };
    list.sort((a, b) => {
      const x = val(a), y = val(b);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), ['ar', 'en'], { numeric: true })) * (desc ? -1 : 1);
    });
    return { items: list.slice((page - 1) * size, page * size), total: list.length };
  }
  private mergeLocal(rows: Customer[]): void {
    const ids = new Set(rows.map((r) => r.id));
    this.setLocal([...rows, ...this._items().filter((c) => !ids.has(c.id))]);
  }
  /** the customers screen opens: first page (idempotent; later changes go through `pager`) */
  async openList(): Promise<void> {
    if (!this.pager.loadedOnce()) await this.pager.reload();
    this.loaded.set(true);
  }
  private pageChanged(): void { if (this.pager.loadedOnce()) void this.pager.reload(); }

  /** http: nothing to load (names come with the rows that show them, pickers search); mock: the stored customers */
  override load(): Promise<void> {
    if (!HTTP) return super.load();
    this.loaded.set(true);
    return Promise.resolve();
  }
  /** http: re-reads the CURRENT page when the screen is open (live events); mock: everything + the page */
  override async refresh(): Promise<void> {
    if (!HTTP) await super.refresh();
    if (this.pager.loadedOnce()) await this.pager.reload();
    this.loaded.set(true);
  }

  /** picker search: http = GET /customers/options?q=&limit=&includeId= (active customers + the one already chosen), mock = the stored active customers */
  async options(q = '', includeId?: string): Promise<CustomerOption[]> {
    if (this.crm) return this.crm.customerOptions(q.trim(), PICKER_LIMIT, includeId);
    await super.load();
    const s = q.trim().toLowerCase();
    return this.items()
      .filter((c) => (c.status === 'active' || c.id === includeId) && (!s || c.name.toLowerCase().includes(s) || c.phone.includes(s)))
      .slice(0, PICKER_LIMIT).map((c) => ({ id: c.id, name: c.name, phone: c.phone, status: c.status }));
  }

  /** http: the store keeps what the server returned (id, createdAt); the save response carries no order totals, so the list's totals are kept. A 412 reloads the page (fresh versions) */
  override async save(c: Customer): Promise<Customer> {
    if (!HTTP) { const r = await super.save(c); this.pageChanged(); return r; }
    try {
      const saved = await super.save(c);
      const out = !saved.stats && c.stats ? { ...saved, stats: c.stats } : saved;
      if (out !== saved) this.upsertLocal(out);
      this.pageChanged();
      return out;
    } catch (e) {
      if (isStaleError(e)) await this.refresh().catch(() => undefined);
      throw e;
    }
  }
  /** http: 409 `Customer.InUse` (ApiError.body.usage) when the customer has orders; 412 reloads */
  override async remove(id: string): Promise<void> {
    if (!HTTP) { await super.remove(id); this.pageChanged(); return; }
    try { await super.remove(id); this.pageChanged(); } catch (e) {
      if (isStaleError(e)) await this.refresh().catch(() => undefined);
      throw e;
    }
  }
}
