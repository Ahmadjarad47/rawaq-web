import { Injector, Injectable, computed, inject, runInInjectionContext, signal } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { DATA_MODE } from '../../data/data.config';
import { QUOTES } from '../../data/ports/quotes.tokens';
import { EntityStore } from '../../data/entity-store';
import { ApiError } from '../../data/http/api-client';
import { CRM_ERR_MESSAGES, isStaleError } from '../../data/http/crm.errors';
import { Converted, QuoteCounts, QuotesApi } from '../../data/http/quotes.api';
import { accessoriesFor } from '../../domain/quotes/pricing';
import { Quote, QuoteStatus, nextQuoteId } from '../../domain/quotes/quote';
import { today } from '../../domain/shared/dates';
import { SiteTracker } from '../../data/analytics/site-tracker';
import { refreshMasterData } from '../admin/setup/setup.facade';

export type NewQuote = Omit<Quote, 'id' | 'no' | 'status' | 'createdAt'>;

const HTTP = DATA_MODE === 'http';

/**
 * Quote requests: the public site creates them (configurator + contact form) and the admin Quotes page manages them.
 * http: `create` is the anonymous POST /public/quotes (the server prices everything and numbers the quote Q-NNNN; the store is never loaded),
 * the admin side reads the list + counts and sends commands (status, convert, delete) with If-Match.
 */
@Injectable({ providedIn: 'root' })
export class QuotesFacade extends EntityStore<Quote> {
  private readonly api = HTTP ? inject(QuotesApi) : null;
  private readonly injector = inject(Injector);
  private readonly tracker = HTTP ? inject(SiteTracker) : null;
  /** http: GET /quotes/counts (KPIs and tab counters stay right while the list is only the loaded rows) */
  readonly counts = signal<QuoteCounts | null>(null);

  constructor() { super(inject(QUOTES)); inject(I18n).add(CRM_ERR_MESSAGES); }

  readonly open = computed(() => this.items().filter((q) => q.status === 'new' || q.status === 'contacted'));
  readonly newCount = computed(() => this.items().filter((q) => q.status === 'new').length);
  /** tab counters + KPIs: the server's counts (http) or derived from the list (mock) */
  readonly summary = computed<QuoteCounts>(() => {
    const c = this.counts();
    if (c) return c;
    const l = this.items();
    const n = (s: QuoteStatus): number => l.filter((q) => q.status === s).length;
    return { all: l.length, new: n('new'), contacted: n('contacted'), converted: n('converted'), lost: n('lost'), openValue: this.open().reduce((s, q) => s + q.total, 0) };
  });

  /** http: the admin screen re-reads the list and counts every time it opens (new quotes arrive from the public site) */
  override load(): Promise<void> {
    if (!this.api) return super.load();
    return Promise.all([this.refresh(), this.refreshCounts()]).then(() => undefined, () => { this.loaded.set(true); });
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

  async setStatus(id: string, status: QuoteStatus): Promise<void> {
    const q = this.byId(id);
    if (!q) return;
    if (!this.api) { await this.save({ ...q, status }); return; }
    try { this.upsertLocal(await this.api.setStatus(q, status)); } catch (e) { await this.recover(e); throw e; }
    await this.refreshCounts().catch(() => undefined);
  }

  /** http: DELETE (409 `Quote.CannotDelete` unless new/lost and not converted) */
  override async remove(id: string): Promise<void> {
    const q = this.byId(id);
    if (!this.api || !q) return super.remove(id);
    try { await this.api.remove(q); } catch (e) { await this.recover(e); throw e; }
    this.removeLocal(id);
    await this.refreshCounts().catch(() => undefined);
  }

  /** http: POST /quotes/{id}/convert (backend part 06): the server creates the order (and the customer when the phone is new) and marks the quote converted */
  async convert(id: string): Promise<Converted> {
    const q = this.byId(id);
    if (!this.api || !q) throw new Error('convert is an http command');
    let r: Converted;
    try { r = await this.api.convert(q); } catch (e) { await this.recover(e); throw e; }
    try { this.upsertLocal(await this.api.detail(id)); } catch { this.upsertLocal({ ...q, status: 'converted', orderId: r.orderId, orderNo: r.orderNo, version: r.quoteVersion ?? q.version }); }
    await this.refreshCounts().catch(() => undefined);
    return r;
  }

  /** a 412 (or a 409 after somebody else changed it) means our rows are stale: re-read them */
  private async recover(e: unknown): Promise<void> {
    if (isStaleError(e) || (e instanceof ApiError && e.status === 409)) await this.load();
  }
}
