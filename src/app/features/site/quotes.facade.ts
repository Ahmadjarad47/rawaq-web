import { Injectable, computed, inject } from '@angular/core';
import { QUOTES } from '../../data/ports/quotes.tokens';
import { EntityStore } from '../../data/entity-store';
import { Quote, QuoteStatus, nextQuoteId } from '../../domain/quotes/quote';
import { today } from '../../domain/shared/dates';

export type NewQuote = Omit<Quote, 'id' | 'status' | 'createdAt'>;

/** Quote requests coming from the public site (configurator + contact form). The Orders page can surface these later. */
@Injectable({ providedIn: 'root' })
export class QuotesFacade extends EntityStore<Quote> {
  constructor() { super(inject(QUOTES)); }
  readonly open = computed(() => this.items().filter((q) => q.status === 'new' || q.status === 'contacted'));
  readonly newCount = computed(() => this.items().filter((q) => q.status === 'new').length);

  /** creates a quote with the next 'Q-0001' style id, status 'new' */
  async create(q: NewQuote): Promise<Quote> {
    await this.load();
    const quote: Quote = { ...q, id: nextQuoteId(this.items()), status: 'new', createdAt: today() };
    await this.save(quote);
    return quote;
  }
  async setStatus(id: string, status: QuoteStatus): Promise<void> {
    const q = this.byId(id);
    if (q) await this.save({ ...q, status });
  }
}
