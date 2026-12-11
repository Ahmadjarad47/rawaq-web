import { Injector, Injectable, computed, inject, runInInjectionContext, signal } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { DATA_MODE } from '../../data/data.config';
import { QUOTES } from '../../data/ports/quotes.tokens';
import { EntityStore } from '../../data/entity-store';
import { ApiError } from '../../data/http/api-client';
import { CRM_ERR_MESSAGES, isStaleError } from '../../data/http/crm.errors';
import { Converted, QuoteCounts, QuotesApi, Reminded } from '../../data/http/quotes.api';
import { Paged, ServerPager } from '../../data/server-pager';
import { accessoriesFor } from '../../domain/quotes/pricing';
import { Quote, QuoteStatus, nextQuoteId } from '../../domain/quotes/quote';
import { QuoteFollowUpFilter } from '../../domain/quotes/followup';
import { today } from '../../domain/shared/dates';
import { SiteTracker } from '../../data/analytics/site-tracker';
import { refreshMasterData } from '../admin/setup/setup.facade';

export type NewQuote = Omit<Quote, 'id' | 'no' | 'status' | 'createdAt' | 'source' | 'survey'> & { source: 'configurator' | 'contact' };
/** what the admin list sends: the status tab, the search text and the API sort (`newest|total|eta`) */
export interface QuotePageQuery { status: QuoteStatus | 'all'; q: string; sort: 'newest' | 'total' | 'eta'; source: Quote['source'] | ''; /** spec 22 R13: open quotes by follow-up (http only) */ followUp: QuoteFollowUpFilter | '' }

const HTTP = DATA_MODE === 'http';

/**
 * Quote requests: the public site creates them (configurator + contact form) and the admin Quotes page manages them.
 * http: `create` is the anonymous POST /public/quotes (the server prices everything and numbers the quote Q-NNNN; the store is never loaded),
 * the admin list is SERVER paged (`pager`: GET /quotes with status/q/sort, `total` drives the paginator; counters are GET /quotes/counts) and `items()` is a cache of the rows seen;
 * commands (status, convert, delete) go with If-Match. mock: the pager filters/sorts/slices the stored quotes in memory.
 */
@Injectable({ providedIn: 'root' })
export class QuotesFacade extends EntityStore<Quote> {
  private readonly api = HTTP ? inject(QuotesApi) : null;
  private readonly injector = inject(Injector);
  private readonly tracker = HTTP ? inject(SiteTracker) : null;
  /** http: GET /quotes/counts (KPIs and tab counters stay right while the list is only the loaded rows) */
  readonly counts = signal<QuoteCounts | null>(null);

  readonly pager = new ServerPager<Quote, QuotePageQuery>(
    (q, page, size) => this.fetchPage(q, page, size),
    { status: 'all', q: '', sort: 'newest', source: '', followUp: '' },
    { pageSize: 10, onRows: (rows) => { if (this.api) this.mergeLocal(rows); } },
  );

  constructor() { super(inject(QUOTES)); inject(I18n).add(CRM_ERR_MESSAGES); }

  private async fetchPage(q: QuotePageQuery, page: number, size: number): Promise<Paged<Quote>> {
    if (this.api) return this.api.list({ status: q.status, q: q.q, sort: q.sort, source: q.source || undefined, followUp: q.followUp || undefined }, page, size);
    await super.load();
    const s = q.q.trim().toLowerCase();
    const list = this.items().filter((x) => (q.status === 'all' || x.status === q.status) && (!q.source || x.source === q.source) && (!s || [x.no, x.customerName, x.phone].some((v) => v.toLowerCase().includes(s))));
    list.sort(q.sort === 'total' ? (a, b) => b.total - a.total : q.sort === 'eta' ? (a, b) => (a.eta ? 0 : 1) - (b.eta ? 0 : 1) || (a.eta ?? '').localeCompare(b.eta ?? '') : (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
    return { items: list.slice((page - 1) * size, page * size), total: list.length };
  }
  private mergeLocal(rows: Quote[]): void {
    const old = new Map(this._items().map((o) => [o.id, o]));
    const ids = new Set(rows.map((r) => r.id));
    // a row of the same version keeps the detail-only fields already read (lines, e-mail, notes)
    const merged = rows.map((n) => { const o = old.get(n.id); return o && o.version === n.version && o.lines.length ? { ...o, ...n, lines: o.lines, email: o.email, notes: o.notes } : n; });
    this.setLocal([...merged, ...this._items().filter((q) => !ids.has(q.id))]);
  }
  private pageChanged(): void { if (this.pager.loadedOnce()) void this.pager.reload(); }
  /** the admin screen opens: first page + counters, re-read every time it opens (new quotes arrive from the public site) */
  async openList(): Promise<void> {
    await Promise.all([this.pager.reload(), this.refreshCounts().catch(() => undefined)]);
    this.loaded.set(true);
  }

  readonly open = computed(() => this.items().filter((q) => q.status === 'new' || q.status === 'contacted'));
  readonly newCount = computed(() => this.items().filter((q) => q.status === 'new').length);
  /** tab counters + KPIs: the server's counts (http) or derived from the list (mock) */
  readonly summary = computed<QuoteCounts>(() => {
    const c = this.counts();
    if (c) return c;
    const l = this.items();
    const n = (s: QuoteStatus): number => l.filter((q) => q.status === s).length;
    return { all: l.length, new: n('new'), contacted: n('contacted'), converted: n('converted'), lost: n('lost'), openValue: this.open().reduce((s, q) => s + q.total, 0), followUpDue: 0, expiring: 0, expired: 0 };
  });

  /** http: re-reads what is on screen (the CURRENT page when the screen is open) and the counters, never the whole table; mock: the stored quotes */
  override load(): Promise<void> {
    if (!this.api) return super.load();
    return this.refresh().then(() => undefined, () => { this.loaded.set(true); });
  }
  override async refresh(): Promise<void> {
    if (!this.api) await super.refresh();
    await Promise.all([this.api ? this.refreshCounts().catch(() => undefined) : undefined, this.pager.loadedOnce() ? this.pager.reload() : undefined]);
    this.loaded.set(true);
  }
  async refreshCounts(): Promise<void> { if (this.api) this.counts.set(await this.api.counts()); }

  /**
   * mock: creates a quote with the next 'Q-0001' style id, status 'new'.
   * http: anonymous submit; returns the server's quote (number, total, prices). A `Quote.AccessoryNotAllowed` (the visitor's master data is stale)
   * reloads the master data once and retries with the accessories that are still allowed.
   */
  async create(q: NewQuote): Promise<Quote> {
    const api = this.api;
    if (!api) {
      await this.load();
      const id = nextQuoteId(this.items());
      const quote: Quote = { ...q, id, no: id, status: 'new', createdAt: today() };
      await this.save(quote);
      this.pageChanged();
      return quote;
    }
    let r: Quote | null;
    try { r = await api.createPublic(q); } catch (e) {
      if (!(e instanceof ApiError && e.code === 'Quote.AccessoryNotAllowed')) throw e;
      await runInInjectionContext(this.injector, () => refreshMasterData());
      r = await api.createPublic(q, (i) => {
        const allowed = new Set(accessoriesFor(q.lines[i].family).map((a) => a.id));
        return q.lines[i].accessories.map((a) => a.id).filter((id) => allowed.has(id));
      });
    }
    // 204 = the honeypot swallowed it (a bot); a real visitor never sees that
    if (!r) throw new ApiError(500, 'Client.Unknown', 'empty response', '');
    this.tracker?.track('quote'); // funnel: a quote request was submitted
    return r;
  }

  /** http: the detail (lines, accessories, linked order) of one list row */
  async openDetail(id: string): Promise<void> {
    if (this.api) this.upsertLocal(await this.api.detail(id));
  }

  /** `lost` needs the reason (http): an active `lost-reason` code and an optional note */
  async setStatus(id: string, status: QuoteStatus, lost?: { reason: string; note?: string }): Promise<void> {
    const q = this.byId(id);
    if (!q) return;
    if (!this.api) { await this.save({ ...q, status, ...(lost ? { lostReason: lost.reason, lostNote: lost.note } : {}) }); this.pageChanged(); return; }
    try { this.upsertLocal({ ...q, ...(await this.api.setStatus(q, status, lost)) }); } catch (e) { await this.recover(e); throw e; }
    await this.refreshCounts().catch(() => undefined);
    this.pageChanged();
  }

  /** http: the shared tail of a quote command: keep the answer, refresh the counters and the visible page, and recover a stale row */
  private async command(id: string, run: (q: Quote, api: QuotesApi) => Promise<Quote>): Promise<Quote> {
    const q = this.byId(id);
    if (!this.api || !q) throw new Error('this is an http command');
    let out: Quote;
    try { out = await run(q, this.api); } catch (e) { await this.recover(e); throw e; }
    // the answer has no lines and no messages when it comes from a command: keep the ones the detail already read
    this.upsertLocal({ ...out, lines: out.lines.length ? out.lines : q.lines, messages: out.messages ?? q.messages });
    await this.refreshCounts().catch(() => undefined);
    this.pageChanged();
    return out;
  }
  /** spec 22 R2: a contact with the customer (note + next follow-up day; both optional) */
  logContact(id: string, note: string, nextFollowUp: string): Promise<Quote> { return this.command(id, (q, api) => api.logContact(q, note, nextFollowUp)); }
  /** spec 22 R4: moves the follow-up day (null clears it) and/or the validity of an open quote */
  updateFollowUp(id: string, change: { followUpAt?: string | null; validUntil?: string }): Promise<Quote> { return this.command(id, (q, api) => api.updateFollowUp(q, change)); }
  /** spec 22 R9: queues the WhatsApp reminder; answers the message to open (the quote is re-read for its counter and message list) */
  async remind(id: string, lang?: 'ar' | 'en'): Promise<Reminded> {
    const q = this.byId(id);
    if (!this.api || !q) throw new Error('this is an http command');
    let r: Reminded;
    try { r = await this.api.remind(q, lang); } catch (e) { await this.recover(e); throw e; }
    try { this.upsertLocal(await this.api.detail(id)); } catch { this.upsertLocal({ ...q, remindersSent: r.remindersSent, version: r.version }); }
    await this.refreshCounts().catch(() => undefined);
    this.pageChanged();
    return r;
  }

  /** http: DELETE (409 `Quote.CannotDelete` unless new/lost and not converted) */
  override async remove(id: string): Promise<void> {
    const q = this.byId(id);
    if (!this.api || !q) { await super.remove(id); this.pageChanged(); return; }
    try { await this.api.remove(q); } catch (e) { await this.recover(e); throw e; }
    this.removeLocal(id);
    await this.refreshCounts().catch(() => undefined);
    this.pageChanged();
  }

  /** http: POST /quotes/{id}/convert (backend part 06): the server creates the order (and the customer when the phone is new) and marks the quote converted */
  async convert(id: string): Promise<Converted> {
    const q = this.byId(id);
    if (!this.api || !q) throw new Error('convert is an http command');
    let r: Converted;
    try { r = await this.api.convert(q); } catch (e) { await this.recover(e); throw e; }
    try { this.upsertLocal(await this.api.detail(id)); } catch { this.upsertLocal({ ...q, status: 'converted', orderId: r.orderId, orderNo: r.orderNo, version: r.quoteVersion ?? q.version }); }
    await this.refreshCounts().catch(() => undefined);
    this.pageChanged();
    return r;
  }

  /** a 412 (or a 409 after somebody else changed it) means our rows are stale: re-read them */
  private async recover(e: unknown): Promise<void> {
    if (isStaleError(e) || (e instanceof ApiError && e.status === 409)) await this.refresh().catch(() => undefined);
  }
}
