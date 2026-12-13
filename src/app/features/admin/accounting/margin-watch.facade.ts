import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { DATA_MODE } from '../../../data/data.config';
import { MarginApi } from '../../../data/http/margin.api';
import { MarginSummary, MarginWatchRow } from '../../../domain/accounting/margin-watch';

/** the most lines the pages that only need to know "is this document under the limit" read in one go */
const LOOKUP_LIMIT = 200;

/**
 * The margin watch as the rest of the app sees it (part 23): the summary card of the dashboard and the "low margin" badge beside a quote or an order.
 * One read of the summary and of the list (worst first), only over the API and only for who holds accounting.view; a live `cost-changes` event re-reads both
 * (`refresh()`), and `tick` tells the margin tab to reload its own page. Nothing is fetched until a screen asks (`ensure()`).
 */
@Injectable({ providedIn: 'root' })
export class MarginWatchFacade {
  private readonly api = DATA_MODE === 'http' ? inject(MarginApi) : null;
  private readonly auth = inject(AuthService);
  private started: Promise<void> | null = null;
  readonly summary = signal<MarginSummary | null>(null);
  readonly rows = signal<MarginWatchRow[]>([]);
  readonly loaded = signal(false);
  /** bumped on every refresh, so a screen with its own filters can reload */
  readonly tick = signal(0);
  readonly failed = signal(false);
  readonly available = computed(() => !!this.api && this.auth.can('accounting.view'));
  /** the documents (quote or order ids) that have a line under the limit */
  readonly lowDocs = computed(() => new Set(this.rows().map((r) => r.docId)));

  /** the lowest margin among a document's lines under the limit, or null when it has none */
  lowest(docId: string): MarginWatchRow | null {
    let best: MarginWatchRow | null = null;
    for (const r of this.rows()) if (r.docId === docId && (!best || r.margin < best.margin)) best = r;
    return best;
  }

  /** the first read (later calls wait for it) */
  ensure(): Promise<void> {
    if (!this.available()) return Promise.resolve();
    return (this.started ??= this.read());
  }
  async refresh(): Promise<void> {
    if (!this.available()) return;
    this.started = this.read();
    await this.started;
  }
  private async read(): Promise<void> {
    const api = this.api;
    if (!api) return;
    try {
      const [summary, list] = await Promise.all([api.summary(), api.watch({ pageSize: LOOKUP_LIMIT })]);
      this.summary.set(summary);
      this.rows.set(list.items);
      this.failed.set(false);
      this.loaded.set(true);
    } catch {
      this.failed.set(!this.loaded());
    } finally {
      this.tick.update((n) => n + 1);
    }
  }
}
